import { GitHubClient } from '../src/github/client';
import { AppConfig } from '../src/types';

function mockConfig(token = ''): AppConfig {
  return {
    service: { name: 'test', port: 3000, host: 'localhost' },
    github: { baseUrl: 'https://api.github.com', token, contextWindowLines: 50 },
    agents: { timeoutMs: 20000, maxRetries: 1, copilotCliPath: 'gh', copilotCliArgs: ['copilot', 'suggest'] },
    rateLimit: { windowMs: 60000, maxRequests: 10 },
    logging: { level: 'error', format: 'json' },
  };
}

function mockLogger() {
  return { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() };
}

describe('GitHubClient', () => {
  describe('parsePrUrl', () => {
    const client = new GitHubClient(mockConfig(), mockLogger());

    it('parses standard PR URL', () => {
      const result = client.parsePrUrl('https://github.com/nodejs/node/pull/52574');
      expect(result).toEqual({ owner: 'nodejs', repo: 'node', pullNumber: 52574 });
    });

    it('parses PR URL with trailing slash', () => {
      const result = client.parsePrUrl('https://github.com/expressjs/express/pull/5505/files');
      expect(result.owner).toBe('expressjs');
      expect(result.repo).toBe('express');
      expect(result.pullNumber).toBe(5505);
    });

    it('parses PR URL with .git suffix', () => {
      const result = client.parsePrUrl('https://github.com/org/repo.git/pull/42');
      expect(result.repo).toBe('repo');
    });

    it('throws on invalid URL', () => {
      expect(() => client.parsePrUrl('https://google.com/something')).toThrow('Invalid GitHub PR URL');
    });

    it('throws on non-PR URL', () => {
      expect(() => client.parsePrUrl('https://github.com/nodejs/node')).toThrow('Invalid GitHub PR URL');
    });
  });
});
