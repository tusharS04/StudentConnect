/**
 * Zero-dependency HTTP load benchmark runner for StudentConnect API endpoints.
 * Usage: node scripts/load-test.mjs --url http://localhost:4000/api/v1/health --requests 200 --concurrency 20
 */
function parseArgs(argv) {
  const args = {
    url: "http://localhost:4000/api/v1/health",
    requests: 200,
    concurrency: 20,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    const value = argv[i + 1];
    if (flag === "--url" && value) args.url = value;
    if (flag === "--requests" && value) args.requests = Number(value);
    if (flag === "--concurrency" && value) args.concurrency = Number(value);
  }
  return args;
}

export async function runLoadTest({ url, requests, concurrency }) {
  const latenciesMs = [];
  let completed = 0;
  let serverErrors = 0;
  let networkErrors = 0;
  const startAll = performance.now();

  async function worker() {
    while (true) {
      const idx = completed;
      if (idx >= requests) return;
      completed += 1;

      const t0 = performance.now();
      try {
        const res = await fetch(url);
        if (res.status >= 500) {
          serverErrors += 1;
        }
        await res.arrayBuffer();
      } catch {
        networkErrors += 1;
      } finally {
        latenciesMs.push(performance.now() - t0);
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, requests) }, () => worker()));
  const totalTimeMs = performance.now() - startAll;
  latenciesMs.sort((a, b) => a - b);

  const percentile = (p) => {
    if (latenciesMs.length === 0) return 0;
    const idx = Math.min(latenciesMs.length - 1, Math.floor((p / 100) * latenciesMs.length));
    return Math.round(latenciesMs[idx] * 100) / 100;
  };

  return {
    url,
    totalRequests: requests,
    concurrency,
    serverErrors,
    networkErrors,
    totalTimeMs: Math.round(totalTimeMs * 100) / 100,
    rps: Math.round((requests / (totalTimeMs / 1000)) * 100) / 100,
    p50Ms: percentile(50),
    p95Ms: percentile(95),
    p99Ms: percentile(99),
  };
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("load-test.mjs")) {
  const opts = parseArgs(process.argv.slice(2));
  const result = await runLoadTest(opts);
  console.log(JSON.stringify(result, null, 2));
  if (result.serverErrors > 0 || result.networkErrors > 0) {
    process.exit(1);
  }
}
