import { BaseReviewerAgent } from '../agents/base';
import { CredentialAgent } from '../agents/credentialAgent';
import { AgentResult, FinalReport, Finding, AgentName, AgentStatus, ReviewRequest } from '../types';
import { Logger } from '../utils/logger';
import { MetricsCollector } from '../utils/metrics';
import { elapsed } from '../utils/helpers';
import { runPreScan, PreScanReport } from '../scanner/preScan';
import { analyzeLanguageContext, LanguageContext } from '../scanner/languageDetector';

export class Orchestrator {
  private agents: BaseReviewerAgent[];
  private logger: Logger;
  private metrics: MetricsCollector;
  private contextWindowLines: number;

  constructor(agents: BaseReviewerAgent[], logger: Logger, metrics: MetricsCollector) {
    this.agents = agents;
    this.logger = logger;
    this.metrics = metrics;
    this.contextWindowLines = 100;
  }

  async review(
    request: ReviewRequest,
    fileContext?: Map<string, string>
  ): Promise<FinalReport> {
    const start = process.hrtime();
    this.logger.info('Starting review pipeline', { pr_url: request.pr_url });

    this.metrics.recordRequest();

    const diff = request.diff || '';
    const prUrl = request.pr_url || 'local-diff';

    // ── PHASE 0: Pre-scan — security-weighted file prioritization ──
    let preScanReport: PreScanReport | null = null;
    let langContext: LanguageContext | undefined;

    if (fileContext && fileContext.size > 0) {
      // Detect the programming language from changed files
      langContext = analyzeLanguageContext([...fileContext.keys()]);
      this.logger.info(`Language detected: ${langContext.language}`, {
        extensions: langContext.extensions,
        asyncModel: langContext.features.asyncModel,
      });

      preScanReport = runPreScan(fileContext);
      this.logger.info('Pre-scan complete', {
        flaggedFiles: preScanReport.prioritizedFiles.length,
        autoFindings: preScanReport.autoFindings.length,
        summary: preScanReport.summary,
      });
    }

    // Feed pre-scan results to the CredentialAgent
    for (const agent of this.agents) {
      if (agent instanceof CredentialAgent) {
        agent.setPreScanReport(preScanReport);
      }
    }

    const contextStr = fileContext ? this.formatContext(fileContext) : undefined;

    const results = await Promise.all(
      this.agents.map((agent) => this.runAgentWithTimeout(agent, diff, contextStr, langContext))
    );

    for (const result of results) {
      this.logger.info(`Agent [${result.agent}] status: ${result.status}`, {
        findings: result.findings.length,
        latencyMs: result.latencyMs,
      });

      if (result.status === 'ok') this.metrics.recordAgentSuccess();
      else if (result.status === 'timeout') this.metrics.recordAgentTimeout();
      else this.metrics.recordAgentFailure();
    }

    const findings = this.synthesize(results);
    const agentStatus = this.buildAgentStatus(results);
    const totalLatencyMs = elapsed(start);

    this.metrics.recordLatency(totalLatencyMs);
    this.logger.info('Review pipeline complete', {
      totalFindings: findings.length,
      latencyMs: totalLatencyMs,
    });

    return {
      pr_url: prUrl,
      summary: this.buildSummary(findings, agentStatus),
      findings,
      agent_status: agentStatus,
      latency_ms: totalLatencyMs,
    };
  }

  private runAgentWithTimeout(
    agent: BaseReviewerAgent,
    diff: string,
    context?: string,
    langContext?: LanguageContext,
    timeoutMs: number = 20000
  ): Promise<AgentResult> {
    return new Promise<AgentResult>((resolve) => {
      const start = process.hrtime();

      const timeout = setTimeout(() => {
        const latencyMs = Math.round(
          (process.hrtime(start)[0] * 1000 + process.hrtime(start)[1] / 1e6)
        );
        this.logger.warn(`Agent [${agent.name}] timed out after ${latencyMs}ms`);
        resolve({
          agent: agent.name,
          status: 'timeout',
          findings: [],
          error: `Timed out after ${timeoutMs}ms`,
          latencyMs,
        });
      }, timeoutMs);

      agent
        .review(diff, context, langContext)
        .then((result) => {
          clearTimeout(timeout);
          resolve(result);
        })
        .catch((err) => {
          clearTimeout(timeout);
          const latencyMs = Math.round(
            (process.hrtime(start)[0] * 1000 + process.hrtime(start)[1] / 1e6)
          );
          this.logger.error(`Agent [${agent.name}] exception`, { error: String(err) });
          resolve({
            agent: agent.name,
            status: 'error',
            findings: [],
            error: String(err),
            latencyMs,
          });
        });
    });
  }

  /**
   * Formats file context Map into a string to pass to agents.
   */
  private formatContext(fileContext: Map<string, string>): string {
    const parts: string[] = [];
    for (const [filename, content] of fileContext) {
      const lines = content.split('\n');
      if (lines.length > this.contextWindowLines) {
        parts.push(
          `### ${filename} (first ${this.contextWindowLines} lines shown)\n\`\`\`\n` +
            lines.slice(0, this.contextWindowLines).join('\n') +
            `\n\`\`\``
        );
      } else {
        parts.push(`### ${filename}\n\`\`\`\n${content}\n\`\`\``);
      }
    }
    return parts.join('\n\n');
  }

  private synthesize(results: AgentResult[]): Finding[] {
    const allFindings: Finding[] = [];
    const seen = new Map<string, Finding>();

    for (const result of results) {
      for (const finding of result.findings) {
        const key = `${finding.file}:${finding.line ?? 'global'}`;

        const existing = seen.get(key);
        if (existing) {
          existing.issue = `${existing.issue}; ${finding.issue}`;
          existing.suggestion = `${existing.suggestion} | ${finding.suggestion}`;
          existing.severity = this.maxSeverity(existing.severity, finding.severity);
        } else {
          const merged = { ...finding };
          seen.set(key, merged);
          allFindings.push(merged);
        }
      }
    }

    return allFindings.sort((a, b) => {
      const severityOrder: Record<string, number> = {
        critical: 0,
        high: 1,
        medium: 2,
        low: 3,
      };
      const sevDiff = severityOrder[a.severity] - severityOrder[b.severity];
      if (sevDiff !== 0) return sevDiff;
      if (a.file !== b.file) return a.file.localeCompare(b.file);
      return (a.line ?? 0) - (b.line ?? 0);
    });
  }

  private maxSeverity(a: string, b: string): 'low' | 'medium' | 'high' | 'critical' {
    const order = ['low', 'medium', 'high', 'critical'] as const;
    const ai = order.indexOf(a as typeof order[number]);
    const bi = order.indexOf(b as typeof order[number]);
    return order[Math.max(ai, bi)];
  }

  private buildAgentStatus(results: AgentResult[]): Record<AgentName, AgentStatus> {
    const status: Record<string, AgentStatus> = {
      security: 'error',
      performance: 'error',
      style: 'error',
    };
    for (const result of results) {
      status[result.agent] = result.status;
    }
    return status as Record<AgentName, AgentStatus>;
  }

  private buildSummary(
    findings: Finding[],
    agentStatus: Record<AgentName, AgentStatus>
  ): string {
    const bySeverity = { critical: 0, high: 0, medium: 0, low: 0 };
    for (const f of findings) {
      bySeverity[f.severity]++;
    }

    const agentOk = Object.values(agentStatus).filter((s) => s === 'ok').length;
    const agentTotal = Object.keys(agentStatus).length;

    return (
      `CodeJury review found **${findings.length} issue(s)**: ` +
      `${bySeverity.critical} critical, ${bySeverity.high} high, ` +
      `${bySeverity.medium} medium, ${bySeverity.low} low. ` +
      `${agentOk}/${agentTotal} reviewers completed successfully.`
    );
  }
}
