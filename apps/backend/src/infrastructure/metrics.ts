export interface RouteMetricKey {
  method: string;
  route: string;
  statusCode: number;
}

class MetricsRegistry {
  private totalRequests = 0;
  private totalErrors = 0;
  private totalDurationMs = 0;
  private readonly routeCounts = new Map<string, number>();
  private readonly durationBucketsMs = [5, 10, 25, 50, 100, 250, 500, 1000, 2500];
  private readonly bucketCounts = new Array<number>(this.durationBucketsMs.length + 1).fill(0);

  recordHttpRequest(method: string, route: string, statusCode: number, durationMs: number): void {
    this.totalRequests += 1;
    this.totalDurationMs += durationMs;
    if (statusCode >= 500) {
      this.totalErrors += 1;
    }

    const key = `${method} ${route} ${statusCode}`;
    this.routeCounts.set(key, (this.routeCounts.get(key) ?? 0) + 1);

    let placed = false;
    for (let i = 0; i < this.durationBucketsMs.length; i += 1) {
      if (durationMs <= this.durationBucketsMs[i]!) {
        this.bucketCounts[i] = (this.bucketCounts[i] ?? 0) + 1;
        placed = true;
        break;
      }
    }
    if (!placed) {
      const infIdx = this.durationBucketsMs.length;
      this.bucketCounts[infIdx] = (this.bucketCounts[infIdx] ?? 0) + 1;
    }
  }

  getSnapshot() {
    return {
      totalRequests: this.totalRequests,
      totalServerErrors: this.totalErrors,
      avgDurationMs:
        this.totalRequests > 0
          ? Math.round((this.totalDurationMs / this.totalRequests) * 100) / 100
          : 0,
      uptimeSeconds: Math.round(process.uptime()),
      memoryRssBytes: process.memoryUsage().rss,
      routes: Object.fromEntries(this.routeCounts.entries()),
    };
  }

  toPrometheusText(): string {
    const lines: string[] = [
      "# HELP studentconnect_http_requests_total Total HTTP requests handled",
      "# TYPE studentconnect_http_requests_total counter",
      `studentconnect_http_requests_total ${this.totalRequests}`,
      "# HELP studentconnect_http_server_errors_total Total HTTP 5xx responses",
      "# TYPE studentconnect_http_server_errors_total counter",
      `studentconnect_http_server_errors_total ${this.totalErrors}`,
      "# HELP studentconnect_http_request_duration_ms_sum Sum of HTTP request durations in milliseconds",
      "# TYPE studentconnect_http_request_duration_ms_sum counter",
      `studentconnect_http_request_duration_ms_sum ${Math.round(this.totalDurationMs * 100) / 100}`,
      "# HELP studentconnect_http_request_duration_ms_bucket HTTP request duration histogram",
      "# TYPE studentconnect_http_request_duration_ms_bucket histogram",
    ];

    let cumulative = 0;
    for (let i = 0; i < this.durationBucketsMs.length; i += 1) {
      cumulative += this.bucketCounts[i] ?? 0;
      lines.push(
        `studentconnect_http_request_duration_ms_bucket{le="${this.durationBucketsMs[i]}"} ${cumulative}`,
      );
    }
    cumulative += this.bucketCounts[this.durationBucketsMs.length] ?? 0;
    lines.push(`studentconnect_http_request_duration_ms_bucket{le="+Inf"} ${cumulative}`);
    lines.push(`studentconnect_http_request_duration_ms_count ${this.totalRequests}`);

    return `${lines.join("\n")}\n`;
  }
}

export const metricsRegistry = new MetricsRegistry();
