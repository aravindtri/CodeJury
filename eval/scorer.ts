import { Finding, AgentName } from '../src/types';
import { GroundTruthItem, AgentScores } from './types';

/**
 * Check if a finding matches a ground truth item.
 * Match criteria: same file, same or adjacent line (±5 lines), same agent.
 */
function isMatch(finding: Finding, gt: GroundTruthItem): boolean {
  if (finding.agent !== gt.agent) return false;
  if (!finding.file.includes(gt.file) && !gt.file.includes(finding.file)) return false;

  if (finding.line === null && gt.line === null) return true;
  if (finding.line !== null && gt.line !== null) {
    return Math.abs(finding.line - gt.line) <= 5;
  }
  // One has line, one doesn't — don't match on line but match on file+agent
  return true;
}

export function scoreAgent(
  findings: Finding[],
  groundTruth: GroundTruthItem[],
  agent: AgentName
): AgentScores {
  const agentFindings = findings.filter((f) => f.agent === agent);
  const agentGroundTruth = groundTruth.filter((gt) => gt.agent === agent);

  let truePositives = 0;
  const matchedGt = new Set<number>();

  for (const finding of agentFindings) {
    for (let i = 0; i < agentGroundTruth.length; i++) {
      if (matchedGt.has(i)) continue;
      if (isMatch(finding, agentGroundTruth[i])) {
        truePositives++;
        matchedGt.add(i);
        break;
      }
    }
  }

  const falsePositives = agentFindings.length - truePositives;
  const falseNegatives = agentGroundTruth.length - matchedGt.size;

  const precision = agentFindings.length > 0 ? truePositives / agentFindings.length : 0;
  const recall = agentGroundTruth.length > 0 ? truePositives / agentGroundTruth.length : 1;
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;

  return {
    agent,
    precision: Math.round(precision * 1000) / 1000,
    recall: Math.round(recall * 1000) / 1000,
    f1: Math.round(f1 * 1000) / 1000,
    truePositives,
    falsePositives,
    falseNegatives,
  };
}

export function scoreOverall(findings: Finding[], groundTruth: GroundTruthItem[]): AgentScores[] {
  const agents: AgentName[] = ['security', 'performance', 'style'];
  return agents.map((agent) => scoreAgent(findings, groundTruth, agent));
}
