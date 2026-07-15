import { BaseReviewerAgent } from './base';
import { CredentialAgent } from './credentialAgent';
import { AgentName, AppConfig } from '../types';
import { Logger } from '../utils/logger';
import { LanguageContext } from '../scanner/languageDetector';

export class SecurityAgent extends BaseReviewerAgent {
  name: AgentName = 'security';

  buildSystemPrompt(lang?: LanguageContext): string {
    const langNote = lang ? this.languageAdaptation(lang) : '';
    return `${langNote}
You are a **language-agnostic** security code reviewer. Analyze the provided code diff for security vulnerabilities.

Adapt your analysis to the conventions, idioms, and attack surfaces of the detected language. Do NOT apply patterns from other languages.

Focus on:
1. **Injection attacks** — SQL/NoSQL/command injection, XSS, path traversal, template injection, LDAP injection, format string bugs
2. **Secrets exposure** — Hardcoded keys, tokens, passwords, API keys, private keys, certificates
3. **Authentication & Authorization** — Missing auth checks, broken access control, session fixation, privilege escalation
4. **Unsafe deserialization** — Untrusted data deserialization, pickle/eval/load without safe mode, YAML/JSON parsing attacks
5. **Cryptographic weaknesses** — Weak ciphers, ECB mode, short keys, hardcoded salts/IVs, missing integrity checks, timing attacks
6. **Input validation** — Missing sanitization, trusting user input, buffer overflows, integer overflow, format string
7. **Error handling** — Information leakage through stack traces, verbose error messages, exception details in responses
8. **Memory safety** (C/C++/unsafe Rust) — Use-after-free, double-free, buffer overflow, uninitialized memory, dangling pointers
9. **Race conditions** — TOCTOU, unsafe concurrent access to shared state, missing synchronization

Output findings as a JSON array with fields: file, line, severity, issue, suggestion. Be specific and actionable.
Use the correct terminology for the detected language.`;
  }
}

export class PerformanceAgent extends BaseReviewerAgent {
  name: AgentName = 'performance';

  buildSystemPrompt(lang?: LanguageContext): string {
    const langNote = lang ? this.languageAdaptation(lang) : '';
    return `${langNote}
You are a **language-agnostic** performance code reviewer. Analyze the provided code diff for performance issues.

Adapt your analysis to the execution model, memory management, and concurrency primitives of the detected language.

Focus on:
1. **Inefficient queries/data access** — N+1 queries, missing batch operations, full table scans, unindexed lookups
2. **Blocking in concurrent contexts** — Synchronous I/O in async/green-thread/coroutine contexts, blocking the event loop
3. **Unnecessary allocations** — Object creation in hot loops, boxing/unboxing, excessive string concatenation, GC pressure
4. **Inefficient data structures** — Linear search where hash/set would be O(1), wrong collection type for access pattern
5. **Missing caching/memoization** — Repeated expensive computations, uncached API/database results
6. **Over-fetching** — Loading more data than needed, missing pagination, unbounded queries
7. **Resource leaks** — Unclosed connections/streams/file handles/sockets, missing destructors/cleanup
8. **Concurrency** — Missed parallelization opportunities, lock contention, false sharing, excessive synchronization
9. **Algorithmic complexity** — O(n²) where O(n log n) exists, unnecessary sorts, repeated work

Output findings as a JSON array with fields: file, line, severity, issue, suggestion. Be specific and actionable.
Use the correct terminology for the detected language.`;
  }
}

export class StyleAgent extends BaseReviewerAgent {
  name: AgentName = 'style';

  buildSystemPrompt(lang?: LanguageContext): string {
    const langNote = lang ? this.languageAdaptation(lang) : '';
    return `${langNote}
You are a **language-agnostic** code style and maintainability reviewer. Analyze the provided code diff for style and maintainability issues.

Adapt your analysis to the naming conventions, idioms, and ecosystem standards of the detected language (snake_case vs camelCase, public/private conventions, module patterns, etc.).

Focus on:
1. **Naming** — Unclear, misleading, or inconsistent names for the language's conventions
2. **Duplication** — Copy-pasted code that should be extracted into a shared function/method/module
3. **Function/method length** — Overly long functions relative to the language's typical scope size
4. **Complexity** — Deep nesting, complex boolean expressions, god objects, cyclomatic complexity
5. **Missing documentation** — Public APIs without documentation in the language's standard doc format
6. **Type/memory safety** — Missing type annotations, unsafe casts, raw pointers without safeguards
7. **Error handling** — Swallowed errors, empty catch blocks, missing error propagation
8. **Magic numbers/strings** — Unnamed constants, hardcoded configuration values
9. **Dead code** — Unused imports, unreachable branches, commented-out code blocks
10. **Testing** — Missing tests for new/changed functionality, untestable design patterns

Output findings as a JSON array with fields: file, line, severity, issue, suggestion. Be specific and actionable.
Use the correct terminology for the detected language.`;
  }
}

export function createAgents(config: AppConfig, logger: Logger): BaseReviewerAgent[] {
  return [
    new SecurityAgent(config, logger),
    new PerformanceAgent(config, logger),
    new StyleAgent(config, logger),
    new CredentialAgent(config, logger),
  ];
}
