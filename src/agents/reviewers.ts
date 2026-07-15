import { BaseReviewerAgent } from './base';
import { CredentialAgent } from './credentialAgent';
import { AgentName, AppConfig } from '../types';
import { Logger } from '../utils/logger';

export class SecurityAgent extends BaseReviewerAgent {
  name: AgentName = 'security';

  systemPrompt = `You are a security code reviewer. Analyze the provided code diff for security vulnerabilities.

Focus on:
1. **Injection attacks** — SQL injection, command injection, XSS, path traversal
2. **Secrets exposure** — Hardcoded keys, tokens, passwords, API keys
3. **Authentication & Authorization** — Missing auth checks, broken access control, session issues
4. **Unsafe deserialization** — eval(), unserialize(), yaml.load() without safe mode
5. **Cryptographic weaknesses** — Weak ciphers, hardcoded salts, missing encryption for sensitive data
6. **Input validation** — Missing sanitization, trusting user input without validation
7. **Error handling** — Information leakage through stack traces, verbose error messages

Output findings as a JSON array with fields: file, line, severity, issue, suggestion. Be specific and actionable.`;
}

export class PerformanceAgent extends BaseReviewerAgent {
  name: AgentName = 'performance';

  systemPrompt = `You are a performance code reviewer. Analyze the provided code diff for performance issues.

Focus on:
1. **N+1 queries** — Loops that trigger database calls per iteration; missing batch operations
2. **Blocking I/O in async code** — Synchronous file/network calls in async contexts
3. **Unnecessary allocations** — Creating objects/arrays in hot loops, boxing/unboxing
4. **Inefficient data structures** — Using linear search where a map/set would be O(1)
5. **Missing caching** — Expensive computed values or API calls not memoized/cached
6. **Large payloads** — Loading more data than needed, missing pagination
7. **Resource leaks** — Unclosed connections, streams, or file handles
8. **Async patterns** — Promise.all() opportunities, missing debounce/throttle

Output findings as a JSON array with fields: file, line, severity, issue, suggestion. Be specific and actionable.`;
}

export class StyleAgent extends BaseReviewerAgent {
  name: AgentName = 'style';

  systemPrompt = `You are a code style and maintainability reviewer. Analyze the provided code diff for style and maintainability issues.

Focus on:
1. **Naming** — Unclear, misleading, or inconsistent variable/function names
2. **Duplication** — Copy-pasted code that should be extracted into a shared function
3. **Function length** — Functions exceeding ~30 lines that should be split
4. **Complexity** — Deeply nested conditionals (>3 levels), complex boolean expressions
5. **Missing documentation** — Public functions/classes without JSDoc or docstrings
6. **Type safety** — Use of 'any' type, missing interfaces, implicit type conversions
7. **Error handling** — Swallowed errors, empty catch blocks, missing fallback values
8. **Magic numbers/strings** — Hardcoded values that should be named constants

Output findings as a JSON array with fields: file, line, severity, issue, suggestion. Be specific and actionable.`;
}

export function createAgents(config: AppConfig, logger: Logger): BaseReviewerAgent[] {
  return [
    new SecurityAgent(config, logger),
    new PerformanceAgent(config, logger),
    new StyleAgent(config, logger),
    new CredentialAgent(config, logger),
  ];
}
