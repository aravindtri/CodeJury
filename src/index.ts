import { loadConfig } from './config';
import { createLogger } from './utils/logger';
import { MetricsCollector } from './utils/metrics';
import { GitHubClient } from './github/client';
import { createAgents } from './agents/reviewers';
import { Orchestrator } from './orchestrator/pipeline';
import { CodeJuryMcpServer } from './mcp/server';

async function main(): Promise<void> {
  const config = loadConfig();
  const logger = createLogger(config.logging.level, config.logging.format);
  const metrics = new MetricsCollector();

  logger.info('Starting CodeJury', {
    agents: ['security', 'performance', 'style'],
    timeout: config.agents.timeoutMs,
  });

  const github = new GitHubClient(config, logger);
  const agents = createAgents(config, logger);
  const orchestrator = new Orchestrator(agents, logger, metrics);

  const mcpServer = new CodeJuryMcpServer(orchestrator, github, logger);
  await mcpServer.start();
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
