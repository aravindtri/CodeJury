export interface Metrics {
  requestCount: number;
  errorCount: number;
  totalLatencyMs: number;
  agentSuccesses: number;
  agentFailures: number;
  agentTimeouts: number;
}

export class MetricsCollector {
  private metrics: Metrics = {
    requestCount: 0,
    errorCount: 0,
    totalLatencyMs: 0,
    agentSuccesses: 0,
    agentFailures: 0,
    agentTimeouts: 0,
  };

  recordRequest(): void {
    this.metrics.requestCount++;
  }

  recordError(): void {
    this.metrics.errorCount++;
  }

  recordLatency(ms: number): void {
    this.metrics.totalLatencyMs += ms;
  }

  recordAgentSuccess(): void {
    this.metrics.agentSuccesses++;
  }

  recordAgentFailure(): void {
    this.metrics.agentFailures++;
  }

  recordAgentTimeout(): void {
    this.metrics.agentTimeouts++;
  }

  getMetrics(): Metrics {
    return { ...this.metrics };
  }

  getAverageLatency(): number {
    if (this.metrics.requestCount === 0) return 0;
    return Math.round(this.metrics.totalLatencyMs / this.metrics.requestCount);
  }

  getPrometheusFormat(): string {
    const m = this.metrics;
    return [
      `# HELP codejury_requests_total Total number of review requests`,
      `# TYPE codejury_requests_total counter`,
      `codejury_requests_total ${m.requestCount}`,
      `# HELP codejury_errors_total Total number of errors`,
      `# TYPE codejury_errors_total counter`,
      `codejury_errors_total ${m.errorCount}`,
      `# HELP codejury_latency_ms_sum Total latency in milliseconds`,
      `# TYPE codejury_latency_ms_sum counter`,
      `codejury_latency_ms_sum ${m.totalLatencyMs}`,
      `# HELP codejury_agent_successes_total Total agent successes`,
      `# TYPE codejury_agent_successes_total counter`,
      `codejury_agent_successes_total ${m.agentSuccesses}`,
      `# HELP codejury_agent_failures_total Total agent failures`,
      `# TYPE codejury_agent_failures_total counter`,
      `codejury_agent_failures_total ${m.agentFailures}`,
      `# HELP codejury_agent_timeouts_total Total agent timeouts`,
      `# TYPE codejury_agent_timeouts_total counter`,
      `codejury_agent_timeouts_total ${m.agentTimeouts}`,
    ].join('\n');
  }
}
