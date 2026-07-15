import { FindingSchema, FinalReportSchema, Severity, AgentName } from '../src/types';

describe('FindingSchema', () => {
  it('validates a correct finding', () => {
    const finding = {
      file: 'src/app.ts',
      line: 42,
      severity: 'medium',
      issue: 'Missing input validation',
      suggestion: 'Add zod schema validation',
      agent: 'security',
    };
    expect(FindingSchema.safeParse(finding).success).toBe(true);
  });

  it('validates finding with null line', () => {
    const finding = {
      file: 'src/global.ts',
      line: null,
      severity: 'low',
      issue: 'Poor naming',
      suggestion: 'Rename to something clearer',
      agent: 'style',
    };
    expect(FindingSchema.safeParse(finding).success).toBe(true);
  });

  it('rejects invalid severity', () => {
    const finding = {
      file: 'src/app.ts',
      line: 1,
      severity: 'extreme',
      issue: 'Something',
      suggestion: 'Fix it',
      agent: 'security',
    };
    expect(FindingSchema.safeParse(finding).success).toBe(false);
  });

  it('rejects invalid agent name', () => {
    const finding = {
      file: 'src/app.ts',
      line: 1,
      severity: 'medium',
      issue: 'Something',
      suggestion: 'Fix it',
      agent: 'nonexistent',
    };
    expect(FindingSchema.safeParse(finding).success).toBe(false);
  });

  it('rejects empty issue', () => {
    const finding = {
      file: 'src/app.ts',
      line: 1,
      severity: 'medium',
      issue: '',
      suggestion: 'Fix it',
      agent: 'security',
    };
    expect(FindingSchema.safeParse(finding).success).toBe(false);
  });
});

describe('FinalReportSchema', () => {
  it('validates a complete report', () => {
    const report = {
      pr_url: 'https://github.com/test/repo/pull/1',
      summary: 'Found 2 issues',
      findings: [
        {
          file: 'src/a.ts',
          line: 1,
          severity: 'high',
          issue: 'Bug',
          suggestion: 'Fix',
          agent: 'security',
        },
        {
          file: 'src/b.ts',
          line: 10,
          severity: 'low',
          issue: 'Naming',
          suggestion: 'Rename',
          agent: 'style',
        },
      ],
      agent_status: {
        security: 'ok',
        performance: 'timeout',
        style: 'ok',
      },
      latency_ms: 1500,
    };
    expect(FinalReportSchema.safeParse(report).success).toBe(true);
  });

  it('accepts partial agent status (some agents absent)', () => {
    const report = {
      pr_url: 'url',
      summary: 'ok',
      findings: [],
      agent_status: { security: 'ok' },
      latency_ms: 100,
    };
    // z.record validates keys present but doesn't require all agent names
    const result = FinalReportSchema.safeParse(report);
    expect(result.success).toBe(true);
  });
});
