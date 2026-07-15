import { BaseReviewerAgent } from './base';
import { AgentName, AppConfig, Finding, AgentResult } from '../types';
import { Logger } from '../utils/logger';
import { PreScanReport } from '../scanner/preScan';
import { LanguageContext } from '../scanner/languageDetector';

/**
 * Credential-tracing agent: follows sensitive data end-to-end.
 * Unlike the security/perf/style agents that review code quality, this agent
 * traces the lifecycle of credentials: entry → storage → usage → logging.
 *
 * It works DIFFERENTLY from other agents:
 * 1. It receives a PreScanReport identifying suspicious files
 * 2. It reviews ONLY the flagged files (not the entire diff)
 * 3. It produces findings about cross-cutting credential hygiene
 */
export class CredentialAgent extends BaseReviewerAgent {
  name: AgentName = 'security';

  buildSystemPrompt(lang?: LanguageContext): string {
    const langNote = lang ? this.languageAdaptation(lang) : '';
    return `${langNote}
You are a **language-agnostic** credential-tracing security reviewer. Your ONLY job is to follow sensitive data
through the codebase and verify it is handled safely at every step, regardless of programming language.

Adapt your analysis to the credential storage patterns, logging frameworks, and crypto APIs of the detected language.

For each piece of sensitive data (password, token, PIN, API key, secret, private key, certificate):
1. **Entry point** — Is it validated? Typed securely? (char[] vs String, &[u8] vs Vec<u8>, etc.)
2. **Storage** — Is it hashed before storage? Encrypted? In a secure enclave/keychain? Plaintext in config?
3. **Transmission** — Is it sent over TLS? In headers vs query strings vs body?
4. **Logging** — Is it EVER logged? Even in error messages? Stack traces? Debug output?
5. **Cleanup** — Is it wiped from memory after use? (char[].clear, zeroize, drop, memset_s, SecureString)

Output findings ONLY for actual problems found. If credential handling is correct, say so.
Use the correct terminology and APIs for the detected language.`;}

  private preScanReport: PreScanReport | null = null;

  setPreScanReport(report: PreScanReport | null): void {
    this.preScanReport = report;
  }

  /**
   * Override: credential agent only reviews flagged files, not the entire diff.
   */
  async review(diff: string, context?: string, langContext?: LanguageContext): Promise<AgentResult> {
    const start = process.hrtime();

    // If no pre-scan, run as normal on the diff
    if (!this.preScanReport || this.preScanReport.prioritizedFiles.length === 0) {
      this.logger.info(`CredentialAgent: no pre-scan data, reviewing full diff`);
      return super.review(diff, context, langContext);
    }

    try {
      const flaggedFiles = this.preScanReport.prioritizedFiles;
      this.logger.info(`CredentialAgent: reviewing ${flaggedFiles.length} flagged file(s)`);

      // Build a focused review prompt from the pre-scan results
      let focusedPrompt = this.buildSystemPrompt() + '\n\n---\n\n';
      focusedPrompt += `## Pre-Scan Report\n`;
      focusedPrompt += this.preScanReport.summary + '\n\n';

      focusedPrompt += `## Flagged Files (review these specifically for credential handling)\n\n`;
      for (const result of flaggedFiles.slice(0, 10)) {
        focusedPrompt += `### ${result.file} (score: ${result.score})\n`;
        for (const match of result.matches.slice(0, 5)) {
          focusedPrompt += `- Line ${match.line}: [${match.pattern.name}] ${match.pattern.issue}\n`;
          focusedPrompt += `  \`${match.snippet}\`\n`;
        }
        focusedPrompt += '\n';
      }

      // Also include the relevant diff content if available
      if (context) {
        focusedPrompt += `\n## Context from flagged files\n\`\`\`\n${context}\n\`\`\`\n`;
      }

      focusedPrompt += `\n## Instructions\n`;
      focusedPrompt += `Return ONLY a valid JSON array of findings. Trace credential lifecycles. `;
      focusedPrompt += `Include: file, line (number or null), severity, issue, suggestion.`;

      const output = await this.spawnSubprocess(focusedPrompt);

      let findings: Finding[];
      try {
        findings = this.parseOutput(output);
      } catch {
        const retryPrompt = focusedPrompt + '\n\n---\nYour output was not valid JSON. Return ONLY a JSON array.';
        const retryOutput = await this.spawnSubprocess(retryPrompt);
        findings = this.parseOutput(retryOutput);
      }

      // Merge auto-findings from pre-scan
      const allFindings = [...this.preScanReport.autoFindings, ...findings];

      const end = process.hrtime(start);
      const latencyMs = Math.round(end[0] * 1000 + end[1] / 1e6);

      this.logger.info(`CredentialAgent completed`, { findings: allFindings.length, latencyMs });

      return {
        agent: this.name,
        status: 'ok',
        findings: allFindings,
        latencyMs,
      };
    } catch (err) {
      const end = process.hrtime(start);
      const latencyMs = Math.round(end[0] * 1000 + end[1] / 1e6);
      return {
        agent: this.name,
        status: 'error',
        findings: [],
        error: String(err),
        latencyMs,
      };
    }
  }
}
