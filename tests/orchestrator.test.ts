import { Orchestrator } from '../src/orchestrator/pipeline';
import { Finding, AgentResult, AgentName, ReviewRequest, AgentStatus } from '../src/types';
import { BaseReviewerAgent } from '../src/agents/base';
import { AppConfig } from '../src/types';

function mockLogger() {
  return {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
  };
}

function mockMetrics() {
  return {
    recordRequest: jest.fn(),
    recordError: jest.fn(),
    recordLatency: jest.fn(),
    recordAgentSuccess: jest.fn(),
    recordAgentFailure: jest.fn(),
    recordAgentTimeout: jest.fn(),
    getMetrics: jest.fn(),
    getAverageLatency: jest.fn(),
    getPrometheusFormat: jest.fn(),
  };
}

class MockAgent extends BaseReviewerAgent {
  name: AgentName;
  private mockPrompt: string;
  private response: AgentResult;

  constructor(name: AgentName, response: AgentResult) {
    const config: AppConfig = {
      service: { name: 'test', port: 3000, host: 'localhost' },
      github: { baseUrl: '', token: '', contextWindowLines: 50 },
      agents: { timeoutMs: 20000, maxRetries: 1, copilotCliPath: 'echo', copilotCliArgs: [] },
      rateLimit: { windowMs: 60000, maxRequests: 10 },
      logging: { level: 'error', format: 'text' },
    };
    super(config, mockLogger());
    this.name = name;
    this.mockPrompt = 'test';
    this.response = response;
  }

  buildSystemPrompt(_lang?: any): string {
    return this.mockPrompt;
  }

  async review(_diff: string, _context?: string, _lang?: any): Promise<AgentResult> {
    return this.response;
  }
}

function makeFinding(overrides: Partial<Finding> = {}): Finding {
  return {
    file: 'src/test.ts',
    line: 1,
    severity: 'medium',
    issue: 'Test issue',
    suggestion: 'Test suggestion',
    agent: 'security',
    ...overrides,
  };
}

describe('Orchestrator', () => {
  describe('synthesis — deduplication', () => {
    it('merges duplicate file+line findings from different agents', async () => {
      const agent1 = new MockAgent('security', {
        agent: 'security',
        status: 'ok',
        findings: [makeFinding({ file: 'src/app.ts', line: 10, agent: 'security', issue: 'Security bug' })],
        latencyMs: 100,
      });
      const agent2 = new MockAgent('style', {
        agent: 'style',
        status: 'ok',
        findings: [makeFinding({ file: 'src/app.ts', line: 10, agent: 'style', issue: 'Bad naming' })],
        latencyMs: 100,
      });

      const orchestrator = new Orchestrator([agent1, agent2], mockLogger(), mockMetrics() as any);
      const report = await orchestrator.review({ pr_url: 'test', diff: '', dry_run: true });

      expect(report.findings).toHaveLength(1);
      expect(report.findings[0].issue).toContain('Security bug');
      expect(report.findings[0].issue).toContain('Bad naming');
    });

    it('does not merge different file+line findings', async () => {
      const agent1 = new MockAgent('security', {
        agent: 'security',
        status: 'ok',
        findings: [
          makeFinding({ file: 'src/a.ts', line: 1, agent: 'security', issue: 'Issue A' }),
          makeFinding({ file: 'src/a.ts', line: 2, agent: 'security', issue: 'Issue B' }),
        ],
        latencyMs: 100,
      });

      const orchestrator = new Orchestrator([agent1], mockLogger(), mockMetrics() as any);
      const report = await orchestrator.review({ pr_url: 'test', diff: '', dry_run: true });

      expect(report.findings).toHaveLength(2);
    });
  });

  describe('synthesis — severity ranking', () => {
    it('ranks by severity (critical first)', async () => {
      const agent = new MockAgent('security', {
        agent: 'security',
        status: 'ok',
        findings: [
          makeFinding({ file: 'src/b.ts', line: 1, severity: 'low' }),
          makeFinding({ file: 'src/a.ts', line: 1, severity: 'critical' }),
          makeFinding({ file: 'src/a.ts', line: 2, severity: 'medium' }),
        ],
        latencyMs: 100,
      });

      const orchestrator = new Orchestrator([agent], mockLogger(), mockMetrics() as any);
      const report = await orchestrator.review({ pr_url: 'test', diff: '', dry_run: true });

      expect(report.findings[0].severity).toBe('critical');
      expect(report.findings[1].severity).toBe('medium');
      expect(report.findings[2].severity).toBe('low');
    });
  });

  describe('agent status', () => {
    it('reports ok for successful agents', async () => {
      const agent = new MockAgent('security', {
        agent: 'security',
        status: 'ok',
        findings: [],
        latencyMs: 50,
      });

      const orchestrator = new Orchestrator([agent], mockLogger(), mockMetrics() as any);
      const report = await orchestrator.review({ pr_url: 'test', diff: '', dry_run: true });

      expect(report.agent_status.security).toBe('ok');
    });

    it('reports error for failed agents', async () => {
      const agent = new MockAgent('security', {
        agent: 'security',
        status: 'error',
        findings: [],
        error: 'Subprocess crashed',
        latencyMs: 50,
      });

      const orchestrator = new Orchestrator([agent], mockLogger(), mockMetrics() as any);
      const report = await orchestrator.review({ pr_url: 'test', diff: '', dry_run: true });

      expect(report.agent_status.security).toBe('error');
    });

    it('continues synthesis when one agent fails', async () => {
      const security = new MockAgent('security', {
        agent: 'security',
        status: 'error',
        findings: [],
        error: 'crash',
        latencyMs: 10,
      });
      const style = new MockAgent('style', {
        agent: 'style',
        status: 'ok',
        findings: [makeFinding({ agent: 'style', issue: 'Style issue' })],
        latencyMs: 50,
      });

      const orchestrator = new Orchestrator([security, style], mockLogger(), mockMetrics() as any);
      const report = await orchestrator.review({ pr_url: 'test', diff: '', dry_run: true });

      expect(report.findings).toHaveLength(1);
      expect(report.agent_status.security).toBe('error');
      expect(report.agent_status.style).toBe('ok');
    });
  });

  describe('summary', () => {
    it('includes severity counts and agent status', async () => {
      const agent = new MockAgent('security', {
        agent: 'security',
        status: 'ok',
        findings: [
          makeFinding({ severity: 'critical' }),
          makeFinding({ file: 'src/b.ts', line: 2, severity: 'high' }),
          makeFinding({ file: 'src/c.ts', line: 3, severity: 'low' }),
        ],
        latencyMs: 100,
      });

      const orchestrator = new Orchestrator([agent], mockLogger(), mockMetrics() as any);
      const report = await orchestrator.review({ pr_url: 'test', diff: '', dry_run: true });

      expect(report.summary).toContain('3 issue(s)');
      expect(report.summary).toContain('1 critical');
      expect(report.summary).toContain('1 high');
      expect(report.summary).toContain('1 low');
    });
  });
});
