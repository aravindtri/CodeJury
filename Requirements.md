# Multi-Agent Code Review Pipeline — Requirements

## 1. Overview

A service that reviews a GitHub pull request (or raw diff) by running several
specialized AI reviewer agents in parallel — each powered by the GitHub
Copilot CLI — and synthesizing their findings into a single, prioritized
report. Exposed both as a REST API and as an MCP tool so it can be invoked by
Claude, Copilot, or any MCP-compatible client.

## 2. Goals

- Demonstrate practical, production-style use of an AI coding assistant
  (Copilot CLI) beyond simple chat prompting.
- Show multi-agent orchestration: parallel execution, structured output,
  synthesis/aggregation.
- Provide a measurable eval harness, not just a demo.
- Be usable as a real tool against real GitHub PRs.

## 3. Non-Goals (v1)

- Not a replacement for human review — output is advisory only.
- Not supporting private repos requiring complex auth flows (public repos /
  PATs with repo access only, initially).
- Not supporting languages beyond what Copilot CLI already handles well
  (no custom language-specific static analysis).

## 4. Functional Requirements

### 4.1 Input
- FR1: Accept a GitHub PR URL as input.
- FR2: Accept a raw unified diff as input (for local/non-GitHub use).
- FR3: Fetch the diff plus surrounding file context (not just the hunk) for
  each changed file, up to a configurable context window size.

### 4.2 Reviewer Agents
- FR4: Support at least these reviewer personas in v1:
  - Security reviewer (injection, secrets, auth gaps, unsafe deserialization)
  - Performance reviewer (N+1 queries, blocking calls in async code,
    unnecessary loops/allocations)
  - Style/maintainability reviewer (naming, duplication, function length,
    missing types/docs)
- FR5: Each agent runs as an independent Copilot CLI invocation with its own
  system prompt/persona.
- FR6: Agents run concurrently (not sequentially).
- FR7: Each agent must return findings in a fixed structured schema:
  ```json
  {
    "file": "string",
    "line": "number | null",
    "severity": "low | medium | high | critical",
    "issue": "string",
    "suggestion": "string",
    "agent": "security | performance | style"
  }
  ```
- FR8: If an agent's output fails schema validation, retry once with a
  corrective prompt before discarding that agent's contribution.

### 4.3 Synthesis
- FR9: A synthesizer agent (or deterministic logic) merges all findings.
- FR10: Duplicate/overlapping findings (same file+line region flagged by
  multiple agents) are deduplicated or merged with combined context.
- FR11: Findings are ranked by severity, then by file/line order.
- FR12: Output a final Markdown report and a machine-readable JSON report.

### 4.4 Output / Delivery
- FR13: Return the report via the REST API response.
- FR14: Optionally post the report as a comment on the GitHub PR (requires
  write-scoped token; must be explicitly enabled per request).
- FR15: Support a "dry run" mode that never posts to GitHub, only returns
  the report.

### 4.5 MCP Integration
- FR16: Expose a `review_pr(url: string, dry_run: bool)` tool via an MCP
  server that wraps the core service.
- FR17: MCP tool responses follow the same JSON schema as the REST API.

### 4.6 Eval Harness
- FR18: Maintain a fixed set of test PRs (5–10) with manually annotated
  "known issues" (ground truth).
- FR19: A scoring script computes precision/recall of the pipeline's
  findings against ground truth, per agent and overall.
- FR20: Eval results are reproducible and stored (e.g., committed JSON/CSV)
  so improvements over time can be tracked.

## 5. Non-Functional Requirements

### 5.1 Performance
- NFR1: Total pipeline latency for a PR with ≤20 changed files should stay
  under a defined budget (e.g., 60s) under normal conditions — agents run in
  parallel, not serially.
- NFR2: Per-agent timeout (e.g., 20s); a timed-out agent is excluded from
  synthesis rather than blocking the whole pipeline.

### 5.2 Reliability
- NFR3: Pipeline must degrade gracefully — if 1 of N agents fails, synthesis
  still proceeds with remaining agents' output and flags the omission.
- NFR4: All Copilot CLI subprocess calls are stateless and independently
  retryable.

### 5.3 Security
- NFR5: GitHub tokens/credentials are never logged or included in error
  output.
- NFR6: API requires an API key or equivalent auth; no anonymous access.
- NFR7: Rate limiting on the REST API to prevent runaway CLI subprocess
  spawning.

### 5.4 Observability
- NFR8: Structured logging per request: request ID, PR/diff identifier,
  per-agent timing, per-agent success/failure, total latency.
- NFR9: Basic metrics exposed (request count, error rate, average latency)
  suitable for scraping (e.g., Prometheus format) or at minimum a `/health`
  and `/metrics` endpoint.

### 5.5 Deployability
- NFR10: Runs via Docker Compose with a single command for local setup.
- NFR11: Configuration (API keys, agent list, timeouts, context window size)
  via environment variables / config file, not hardcoded.

### 5.6 Extensibility
- NFR12: Adding a new reviewer agent requires no changes to the orchestrator
  core — new agents register via a plugin-style interface (e.g., a common
  base class/interface with `name`, `system_prompt`, `parse_output`).

## 6. System Interfaces

### 6.1 REST API
| Method | Path | Description |
|---|---|---|
| POST | `/review` | Submit PR URL or diff, returns report |
| GET | `/health` | Liveness check |
| GET | `/metrics` | Basic metrics |

### 6.2 MCP Tool
| Tool | Description |
|---|---|
| `review_pr` | Runs the full pipeline against a PR URL, returns report |

## 7. Data Schema (Final Report)

```json
{
  "pr_url": "string",
  "summary": "string",
  "findings": [
    {
      "file": "string",
      "line": "number | null",
      "severity": "low | medium | high | critical",
      "issue": "string",
      "suggestion": "string",
      "agents": ["security", "performance"]
    }
  ],
  "agent_status": {
    "security": "ok | timeout | error",
    "performance": "ok | timeout | error",
    "style": "ok | timeout | error"
  },
  "latency_ms": "number"
}
```

## 8. Success Criteria (v1 "done")

- Runs end-to-end against a real public GitHub PR and returns a coherent
  report within the latency budget.
- At least 3 reviewer agents implemented and running in parallel.
- Eval harness shows measurable precision/recall against the test PR set,
  with numbers documented in the README.
- MCP tool works when invoked from a real MCP client (e.g., Claude Desktop).
- One-command local setup via Docker Compose.

## 9. Future / Stretch (explicitly out of scope for v1)

- Architecture/design reviewer agent.
- Auto-fix suggestions applied as a committed patch (not just comments).
- Support for private repos with fine-grained GitHub App auth.
- Web UI for browsing report history.
- Configurable severity thresholds that gate CI (e.g., fail build on
  "critical" findings).