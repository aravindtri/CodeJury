import { loadConfig } from '../src/config';
import { createLogger } from '../src/utils/logger';
import { MetricsCollector } from '../src/utils/metrics';
import { GitHubClient } from '../src/github/client';
import { createAgents } from '../src/agents/reviewers';
import { Orchestrator } from '../src/orchestrator/pipeline';
import { loadDataset, evaluateEntry, summarizeResults, saveSummary, printSummary } from './reporter';

async function main(): Promise<void> {
  const config = loadConfig();
  const logger = createLogger(config.logging.level, config.logging.format);
  const metrics = new MetricsCollector();

  const dataset = loadDataset();
  logger.info(`Starting eval run against ${dataset.length} PRs`);

  const github = new GitHubClient(config, logger);
  const agents = createAgents(config, logger);
  const orchestrator = new Orchestrator(agents, logger, metrics);

  const results = [];

  for (const entry of dataset) {
    logger.info(`Evaluating: ${entry.id} — ${entry.pr_url}`);

    try {
      const prInfo = await github.fetchPrDiff(entry.pr_url);

      let fileContext: Map<string, string> | undefined;
      try {
        fileContext = await github.fetchFileContext(
          prInfo.owner,
          prInfo.repo,
          prInfo.pullNumber
        );
      } catch {
        logger.warn(`Could not fetch file context for ${entry.id}`);
      }

      const report = await orchestrator.review(
        {
          pr_url: entry.pr_url,
          diff: prInfo.diff,
          dry_run: true,
        },
        fileContext
      );

      const evalResult = evaluateEntry(entry, report);
      results.push(evalResult);

      logger.info(`  ${entry.id}: ${evalResult.totalFindings} findings, F1=${evalResult.overallF1}`);
    } catch (err) {
      logger.error(`Failed to evaluate ${entry.id}: ${String(err)}`);
    }
  }

  if (results.length === 0) {
    logger.error('All eval entries failed — cannot produce summary');
    process.exit(1);
  }

  const summary = summarizeResults(results);
  const savedPath = saveSummary(summary);

  printSummary(summary);
  console.log(`\nResults saved to: ${savedPath}`);
}

main().catch((err) => {
  console.error('Eval run failed:', err);
  process.exit(1);
});
