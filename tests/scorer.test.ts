import { scoreAgent, scoreOverall } from '../eval/scorer';
import { Finding, AgentName } from '../src/types';

describe('Scorer', () => {
  const groundTruth = [
    {
      file: 'src/app.ts',
      line: 42,
      severity: 'medium' as const,
      agent: 'security' as AgentName,
      issue: 'Missing input validation',
    },
    {
      file: 'src/app.ts',
      line: 50,
      severity: 'high' as const,
      agent: 'performance' as AgentName,
      issue: 'N+1 query in loop',
    },
    {
      file: 'src/utils.ts',
      line: null,
      severity: 'low' as const,
      agent: 'style' as AgentName,
      issue: 'Missing docs',
    },
  ];

  it('scores perfect match (100% precision/recall)', () => {
    const findings: Finding[] = [
      {
        file: 'src/app.ts',
        line: 42,
        severity: 'medium',
        issue: 'Missing input validation',
        suggestion: 'Add validation',
        agent: 'security',
      },
    ];
    const scores = scoreAgent(findings, groundTruth, 'security');
    expect(scores.precision).toBe(1);
    expect(scores.recall).toBe(1);
    expect(scores.f1).toBe(1);
    expect(scores.truePositives).toBe(1);
    expect(scores.falsePositives).toBe(0);
    expect(scores.falseNegatives).toBe(0);
  });

  it('deduplicates multiple findings matching same ground truth', () => {
    const findings: Finding[] = [
      {
        file: 'src/app.ts',
        line: 42,
        severity: 'medium',
        issue: 'A',
        suggestion: 'Fix A',
        agent: 'security',
      },
      {
        file: 'src/app.ts',
        line: 44,
        severity: 'medium',
        issue: 'B',
        suggestion: 'Fix B',
        agent: 'security',
      },
    ];
    const scores = scoreAgent(findings, groundTruth, 'security');
    expect(scores.truePositives).toBe(1);
    expect(scores.falsePositives).toBe(1);
    expect(scores.falseNegatives).toBe(0);
  });

  it('returns zero precision when no findings for agent', () => {
    const scores = scoreAgent([], groundTruth, 'security');
    expect(scores.precision).toBe(0);
    expect(scores.recall).toBe(0);
    expect(scores.falseNegatives).toBe(1);
  });

  it('returns 1.0 recall when ground truth has no items for agent', () => {
    const findings: Finding[] = [
      {
        file: 'src/d.ts',
        line: 1,
        severity: 'low',
        issue: 'test',
        suggestion: 'fix',
        agent: 'security',
      },
    ];
    const emptyGt = groundTruth.filter((g) => g.agent !== 'security');
    const scores = scoreAgent(findings, emptyGt, 'security');
    expect(scores.recall).toBe(1);
  });

  it('returns scores for all three agents', () => {
    const findings: Finding[] = [
      {
        file: 'src/app.ts',
        line: 42,
        severity: 'medium',
        issue: 'test',
        suggestion: 'fix',
        agent: 'security',
      },
      {
        file: 'src/app.ts',
        line: 50,
        severity: 'high',
        issue: 'test',
        suggestion: 'fix',
        agent: 'performance',
      },
    ];
    const allScores = scoreOverall(findings, groundTruth);
    expect(allScores).toHaveLength(3);
    expect(allScores.map((s) => s.agent)).toEqual(['security', 'performance', 'style']);
  });
});
