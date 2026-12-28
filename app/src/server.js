import http from "node:http";

const PORT = Number(process.env.PORT || 3000);
const ERROR_RATE = Number(process.env.ERROR_RATE || 0); // 0.0 to 1.0 for canary rollback drills
const VERSION = process.env.APP_VERSION || "1.0.0";

const LATENCY_BUCKETS_SECONDS = [0.05, 0.1, 0.25, 0.5, 1, 2.5];

const metrics = {
  totalRequests: 0,
  totalErrors: 0,
  latencyBuckets: LATENCY_BUCKETS_SECONDS.map(() => 0),
  latencySum: 0,
  latencyCount: 0,
};

function observeLatency(seconds) {
  metrics.latencySum += seconds;
  metrics.latencyCount += 1;
  LATENCY_BUCKETS_SECONDS.forEach((upperBound, index) => {
    if (seconds <= upperBound) {
      metrics.latencyBuckets[index] += 1;
    }
  });
}

function renderMetrics() {
  const labels = `app="sample-api",version="${VERSION}"`;
  const histogram = [
    "# HELP http_request_duration_seconds HTTP request latency in seconds",
    "# TYPE http_request_duration_seconds histogram",
    ...LATENCY_BUCKETS_SECONDS.map(
      (upperBound, index) =>
        `http_request_duration_seconds_bucket{${labels},le="${upperBound}"} ${metrics.latencyBuckets[index]}`,
    ),
    `http_request_duration_seconds_bucket{${labels},le="+Inf"} ${metrics.latencyCount}`,
    `http_request_duration_seconds_sum{${labels}} ${metrics.latencySum}`,
    `http_request_duration_seconds_count{${labels}} ${metrics.latencyCount}`,
  ];

  return [
    "# HELP http_requests_total Total HTTP requests processed",
    "# TYPE http_requests_total counter",
    `http_requests_total{${labels}} ${metrics.totalRequests}`,
    "# HELP http_requests_errors_total Total HTTP 5xx responses",
    "# TYPE http_requests_errors_total counter",
    `http_requests_errors_total{${labels}} ${metrics.totalErrors}`,
    ...histogram,
    "# HELP process_uptime_seconds Process uptime in seconds",
    "# TYPE process_uptime_seconds gauge",
    `process_uptime_seconds ${process.uptime().toFixed(2)}`,
    "",
  ].join("\n");
}

export function createApp() {
  return http.createServer((req, res) => {
    const startedAt = process.hrtime.bigint();
    if (req.url === "/api/v1/orders") {
      res.on("finish", () => {
        observeLatency(Number(process.hrtime.bigint() - startedAt) / 1e9);
      });
    }

    if (req.url === "/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ status: "ok", version: VERSION }));
      return;
    }

    if (req.url === "/metrics") {
      res.writeHead(200, { "Content-Type": "text/plain; version=0.0.4" });
      res.end(renderMetrics());
      return;
    }

    metrics.totalRequests += 1;

    if (req.url === "/api/v1/orders") {
      if (ERROR_RATE > 0 && Math.random() < ERROR_RATE) {
        metrics.totalErrors += 1;
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Simulated upstream failure", version: VERSION }));
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ orders: [{ id: 101, status: "shipped" }], version: VERSION }));
      return;
    }

    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Not Found" }));
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const server = createApp();
  server.listen(PORT, () => {
    console.log(`sample-api v${VERSION} listening on :${PORT}`);
  });

  const shutdown = () => server.close(() => process.exit(0));
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}
