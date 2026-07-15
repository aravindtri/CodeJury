import { Octokit } from 'octokit';
import { AppConfig } from '../types';
import { Logger } from '../utils/logger';
import { sanitizeForLog } from '../utils/helpers';

export interface PrInfo {
  owner: string;
  repo: string;
  pullNumber: number;
  title: string;
  baseBranch: string;
  headBranch: string;
  diff: string;
}

export class GitHubClient {
  private octokit: Octokit;
  private logger: Logger;
  private contextWindowLines: number;

  constructor(config: AppConfig, logger: Logger) {
    this.octokit = new Octokit({ auth: config.github.token });
    this.logger = logger;
    this.contextWindowLines = config.github.contextWindowLines;
  }

  parsePrUrl(url: string): { owner: string; repo: string; pullNumber: number } {
    const match = url.match(/github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+)/);
    if (!match) {
      throw new Error(`Invalid GitHub PR URL: ${url}`);
    }
    return { owner: match[1], repo: match[2].replace(/\.git$/, ''), pullNumber: parseInt(match[3], 10) };
  }

  async fetchPrDiff(prUrl: string): Promise<PrInfo> {
    const { owner, repo, pullNumber } = this.parsePrUrl(prUrl);
    this.logger.info('Fetching PR diff', { owner, repo, pullNumber });

    const { data: pr } = await this.octokit.rest.pulls.get({ owner, repo, pull_number: pullNumber });

    const { data: files } = await this.octokit.rest.pulls.listFiles({
      owner,
      repo,
      pull_number: pullNumber,
      per_page: 100,
    });

    const diffParts: string[] = [];
    for (const file of files) {
      if (file.patch) {
        diffParts.push(`diff --git a/${file.filename} b/${file.filename}`);
        diffParts.push(file.patch);
      }
    }

    const diff = diffParts.join('\n');

    this.logger.info('Fetched PR diff', {
      files: files.length,
      diffLength: diff.length,
      diffPreview: sanitizeForLog(diff, 200),
    });

    return {
      owner,
      repo,
      pullNumber,
      title: pr.title,
      baseBranch: pr.base.ref,
      headBranch: pr.head.ref,
      diff,
    };
  }

  /**
   * Fetch surrounding file context for each changed file in the PR.
   * For each file, we fetch NUM_LINES lines before and after each hunk's line range
   * to give reviewers full context.
   */
  async fetchFileContext(
    owner: string,
    repo: string,
    pullNumber: number,
    contextLines: number = this.contextWindowLines
  ): Promise<Map<string, string>> {
    const context = new Map<string, string>();

    const { data: files } = await this.octokit.rest.pulls.listFiles({
      owner,
      repo,
      pull_number: pullNumber,
      per_page: 100,
    });

    // Get the head SHA from the PR
    const { data: pr } = await this.octokit.rest.pulls.get({
      owner,
      repo,
      pull_number: pullNumber,
    });
    const ref = pr.head.sha;

    for (const file of files) {
      if (file.status === 'removed') continue;

      try {
        // Fetch raw file content from the PR head
        const { data } = await this.octokit.rest.repos.getContent({
          owner,
          repo,
          path: file.filename,
          ref,
        });

        if ('content' in data && data.content) {
          const content = Buffer.from(data.content, 'base64').toString('utf-8');
          context.set(file.filename, content);
        }
      } catch {
        this.logger.debug(`Could not fetch context for ${file.filename}`, {
          status: file.status,
        });
      }
    }

    this.logger.info('Fetched file context', { files: context.size });
    return context;
  }

  async postComment(
    owner: string,
    repo: string,
    pullNumber: number,
    body: string
  ): Promise<void> {
    this.logger.info('Posting PR comment', { owner, repo, pullNumber });
    await this.octokit.rest.issues.createComment({
      owner,
      repo,
      issue_number: pullNumber,
      body,
    });
    this.logger.info('PR comment posted successfully');
  }
}
