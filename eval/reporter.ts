import fs from 'fs';
import path from 'path';
import { EvalEntry, EvalResult, EvalSummary, AgentScores } from './types';
import { FinalReport, AgentName } from '../src/types';
import { scoreOverall } from './scorer';

const RESULTS_DIR = path.resolve(__dirname, '../.eval-results');

export function loadDataset(): EvalEntry[] {
  const datasetPath = path.resolve(__dirname, 'dataset.json');
  return JSON.parse(fs.readFileSync(datasetPath, 'utf-8'));
}

export function evaluateEntry(entry: EvalEntry, report: FinalReport): EvalResult {
  const agentScores = scoreOverall(report.findings, entry.ground_truth);

  const totalTP = agentScores.reduce((sum, s) => sum + s.truePositives, 0);
  const totalFP = agentScores.reduce((sum, s) => sum + s.falsePositives, 0);
  const totalFN = agentScores.reduce((sum, s) => sum + s.falseNegatives, 0);

  const overallPrecision = totalTP + totalFP > 0 ? totalTP / (totalTP + totalFP) : 0;
  const overallRecall = totalTP + totalFN > 0 ? totalTP / (totalTP + totalFN) : 0;
  const overallF1 =
    overallPrecision + overallRecall > 0
      ? (2 * overallPrecision * overallRecall) / (overallPrecision + overallRecall)
      : 0;

  return {
    entry_id: entry.id,
    pr_url: entry.pr_url,
    totalFindings: report.findings.length,
    agentScores,
    overallPrecision: Math.round(overallPrecision * 1000) / 1000,
    overallRecall: Math.round(overallRecall * 1000) / 1000,
    overallF1: Math.round(overallF1 * 1000) / 1000,
    latencyMs: report.latency_ms,
    timestamp: new Date().toISOString(),
  };
}

export function summarizeResults(results: EvalResult[]): EvalSummary {
  const n = results.length;

  const avgPrecision =
    results.reduce((sum, r) => sum + r.overallPrecision, 0) / n;
  const avgRecall =
    results.reduce((sum, r) => sum + r.overallRecall, 0) / n;
  const avgF1 =
    results.reduce((sum, r) => sum + r.overallF1, 0) / n;

  const agents: AgentName[] = ['security', 'performance', 'style'];
  const byAgent = agents.map((agent) => {
    const agentScores = results.flatMap((r) =>
      r.agentScores.filter((s) => s.agent === agent)
    );
    const totalTP = agentScores.reduce((s, a) => s + a.truePositives, 0);
    const totalFP = agentScores.reduce((s, a) => s + a.falsePositives, 0);
    const totalFN = agentScores.reduce((s, a) => s + a.falseNegatives, 0);

    const precision = totalTP + totalFP > 0 ? totalTP / (totalTP + totalFP) : 0;
    const recall = totalTP + totalFN > 0 ? totalTP / (totalTP + totalFN) : 0;
    const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;

    return {
      agent,
      precision: Math.round(precision * 1000) / 1000,
      recall: Math.round(recall * 1000) / 1000,
      f1: Math.round(f1 * 1000) / 1000,
      truePositives: totalTP,
      falsePositives: totalFP,
      falseNegatives: totalFN,
    } as AgentScores;
  });

  return {
    runTimestamp: new Date().toISOString(),
    entriesTested: n,
    averagePrecision: Math.round(avgPrecision * 1000) / 1000,
    averageRecall: Math.round(avgRecall * 1000) / 1000,
    averageF1: Math.round(avgF1 * 1000) / 1000,
    byAgent,
    results,
  };
}

export function saveSummary(summary: EvalSummary): string {
  if (!fs.existsSync(RESULTS_DIR)) {
    fs.mkdirSync(RESULTS_DIR, { recursive: true });
  }

  const filename = `eval-${summary.runTimestamp.replace(/[:.]/g, '-')}.json`;
  const filepath = path.join(RESULTS_DIR, filename);
  fs.writeFileSync(filepath, JSON.stringify(summary, null, 2));
  return filepath;
}

export function printSummary(summary: EvalSummary): void {
  console.log('\n' + '='.repeat(60));
  console.log('  CodeJury Eval Summary');
  console.log('='.repeat(60));
  console.log(`  Entries tested: ${summary.entriesTested}`);
  console.log(`  Timestamp:      ${summary.runTimestamp}`);
  console.log('');
  console.log('  Overall:');
  console.log(`    Precision:  ${(summary.averagePrecision * 100).toFixed(1)}%`);
  console.log(`    Recall:     ${(summary.averageRecall * 100).toFixed(1)}%`);
  console.log(`    F1 Score:   ${(summary.averageF1 * 100).toFixed(1)}%`);
  console.log('');
  console.log('  By Agent:');
  for (const agent of summary.byAgent) {
    console.log(`    ${agent.agent.padEnd(13)} P:${(agent.precision * 100).toFixed(0).padStart(3)}%  R:${(agent.recall * 100).toFixed(0).padStart(3)}%  F1:${(agent.f1 * 100).toFixed(0).padStart(3)}%  TP:${agent.truePositives}  FP:${agent.falsePositives}  FN:${agent.falseNegatives}`);
  }
  console.log('='.repeat(60));
}
