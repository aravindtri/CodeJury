import { spawn } from 'child_process';
import { FindingSchema, AgentName, AgentStatus, AgentResult, AgentDefinition, Finding } from '../types';
import { AppConfig } from '../types';
import { Logger } from '../utils/logger';
import { LanguageContext, languageNote } from '../scanner/languageDetector';

export abstract class BaseReviewerAgent implements AgentDefinition {
  abstract name: AgentName;

  protected logger: Logger;
  protected config: AppConfig;

  constructor(config: AppConfig, logger: Logger) {
    this.config = config;
    this.logger = logger;
  }

  /** Override to provide agent-specific system prompt. Receives language context for adaptation. */
  abstract buildSystemPrompt(lang?: LanguageContext): string;

  get command(): string {
    return this.config.agents.copilotCliPath;
  }

  /** Generate language adaptation guidance. */
  protected languageAdaptation(lang: LanguageContext): string {
    return `## Language Context\n\n${languageNote(lang)}\n\n---\n\n`;
  }

  async review(diff: string, context?: string, langContext?: LanguageContext): Promise<AgentResult> {
    const start = process.hrtime();
    this.logger.info(`Agent [${this.name}] starting review`);

    try {
      const prompt = this.buildPrompt(diff, context, langContext);
      const output = await this.spawnSubprocess(prompt);

      let findings: Finding[];
      try {
        findings = this.parseOutput(output);
      } catch (parseErr) {
        this.logger.warn(`Agent [${this.name}] output failed schema validation, retrying`, {
          error: String(parseErr),
        });
        // FR8: Retry once with a corrective prompt
        const retryPrompt = prompt + '\n\n---\n\n' +
          'Your previous output was not valid JSON or did not match the required schema. ' +
          'Please respond with ONLY a valid JSON array of findings. Each object must have ' +
          'fields: file (string), line (number or null), severity, issue (string), suggestion (string). ' +
          'Example: [{"file":"src/app.ts","line":42,"severity":"medium","issue":"...","suggestion":"..."}]';
        const retryOutput = await this.spawnSubprocess(retryPrompt);
        findings = this.parseOutput(retryOutput);
      }

      const end = process.hrtime(start);
      const latencyMs = Math.round(end[0] * 1000 + end[1] / 1e6);

      this.logger.info(`Agent [${this.name}] completed`, {
        findings: findings.length,
        latencyMs,
      });

      return {
        agent: this.name,
        status: 'ok',
        findings,
        latencyMs,
      };
    } catch (err) {
      const end = process.hrtime(start);
      const latencyMs = Math.round(end[0] * 1000 + end[1] / 1e6);
      const errorMsg = err instanceof Error ? err.message : String(err);

      this.logger.error(`Agent [${this.name}] failed`, { error: errorMsg, latencyMs });

      return {
        agent: this.name,
        status: 'error',
        findings: [],
        error: errorMsg,
        latencyMs,
      };
    }
  }

  buildPrompt(diff: string, context?: string, langContext?: LanguageContext): string {
    let prompt = this.buildSystemPrompt(langContext);
    prompt += `\n\n---\n\n## Diff to Review\n\n`;
    if (context) {
      prompt += `### Surrounding Context\n\`\`\`\n${context}\n\`\`\`\n\n`;
    }
    prompt += `### Changes\n\`\`\`diff\n${diff}\n\`\`\``;
    prompt += `\n\n## Instructions\n`;
    prompt += `Return ONLY a valid JSON array of findings. Each finding must have: file, line (number or null), severity ("low"|"medium"|"high"|"critical"), issue (string), suggestion (string). Do NOT include any other text outside the JSON array.`;
    return prompt;
  }

  protected spawnSubprocess(prompt: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const args = [...this.config.agents.copilotCliArgs];
      const proc = spawn(this.config.agents.copilotCliPath, args, {
        stdio: ['pipe', 'pipe', 'pipe'],
        timeout: this.config.agents.timeoutMs,
      });

      let stdout = '';
      let stderr = '';

      proc.stdout?.on('data', (data: Buffer) => {
        stdout += data.toString();
      });

      proc.stderr?.on('data', (data: Buffer) => {
        stderr += data.toString();
      });

      proc.on('close', (code) => {
        if (code === 0) {
          resolve(stdout.trim());
        } else {
          reject(new Error(`Subprocess exited with code ${code}: ${stderr.trim() || stdout.trim()}`));
        }
      });

      proc.on('error', (err) => {
        reject(new Error(`Failed to spawn subprocess: ${err.message}`));
      });

      proc.stdin?.write(prompt);
      proc.stdin?.end();
    });
  }

  protected parseOutput(output: string): Finding[] {
    const trimmed = output.trim();
    let parsed: unknown;

    try {
      parsed = JSON.parse(trimmed);
    } catch {
      const match = trimmed.match(/\[[\s\S]*\]/);
      if (match) {
        parsed = JSON.parse(match[0]);
      } else {
        throw new Error(`Could not parse agent output as JSON`);
      }
    }

    if (!Array.isArray(parsed)) {
      throw new Error(`Expected JSON array, got ${typeof parsed}`);
    }

    const findings: Finding[] = [];
    for (const item of parsed) {
      const result = FindingSchema.safeParse({ ...item, agent: this.name });
      if (result.success) {
        findings.push(result.data);
      } else {
        this.logger.warn(`Agent [${this.name}] invalid finding skipped`, {
          errors: result.error.issues,
        });
      }
    }

    return findings;
  }
}
