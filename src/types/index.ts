import { z } from 'zod';

export const Severity = z.enum(['low', 'medium', 'high', 'critical']);
export type Severity = z.infer<typeof Severity>;

export const AgentStatus = z.enum(['ok', 'timeout', 'error']);
export type AgentStatus = z.infer<typeof AgentStatus>;

export const AgentName = z.enum(['security', 'performance', 'style']);
export type AgentName = z.infer<typeof AgentName>;

export const FindingSchema = z.object({
  file: z.string(),
  line: z.number().nullable(),
  severity: Severity,
  issue: z.string().min(1),
  suggestion: z.string().min(1),
  agent: AgentName,
});
export type Finding = z.infer<typeof FindingSchema>;

export const FinalReportSchema = z.object({
  pr_url: z.string(),
  summary: z.string(),
  findings: z.array(FindingSchema),
  agent_status: z.record(AgentName, AgentStatus),
  latency_ms: z.number(),
});
export type FinalReport = z.infer<typeof FinalReportSchema>;

export interface ReviewRequest {
  pr_url?: string;
  diff?: string;
  dry_run: boolean;
}

export interface AgentResult {
  agent: AgentName;
  status: AgentStatus;
  findings: Finding[];
  error?: string;
  latencyMs: number;
}

export interface AgentDefinition {
  name: AgentName;
  buildSystemPrompt(lang?: unknown): string;
  command: string;
}

export interface AppConfig {
  service: {
    name: string;
    port: number;
    host: string;
  };
  github: {
    baseUrl: string;
    token: string;
    contextWindowLines: number;
  };
  agents: {
    timeoutMs: number;
    maxRetries: number;
    copilotCliPath: string;
    copilotCliArgs: string[];
  };
  rateLimit: {
    windowMs: number;
    maxRequests: number;
  };
  logging: {
    level: string;
    format: string;
  };
}
