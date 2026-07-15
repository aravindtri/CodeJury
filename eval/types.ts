import { AgentName, Severity } from '../src/types';

export interface GroundTruthItem {
  file: string;
  line: number | null;
  severity: Severity;
  agent: AgentName;
  issue: string;
}

export interface EvalEntry {
  id: string;
  pr_url: string;
  description: string;
  /** Manually annotated expected findings */
  ground_truth: GroundTruthItem[];
  /** Minimum expected number of findings per agent */
  min_findings_per_agent: Partial<Record<AgentName, number>>;
}

export interface AgentScores {
  agent: AgentName;
  precision: number;
  recall: number;
  f1: number;
  truePositives: number;
  falsePositives: number;
  falseNegatives: number;
}

export interface EvalResult {
  entry_id: string;
  pr_url: string;
  totalFindings: number;
  agentScores: AgentScores[];
  overallPrecision: number;
  overallRecall: number;
  overallF1: number;
  latencyMs: number;
  timestamp: string;
}

export interface EvalSummary {
  runTimestamp: string;
  entriesTested: number;
  averagePrecision: number;
  averageRecall: number;
  averageF1: number;
  byAgent: AgentScores[];
  results: EvalResult[];
}
