import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "./server.js";

test("GET /health returns 200 ok", async () => {
  const server = createApp();
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();

  try {
    const res = await fetch(`http://127.0.0.1:${port}/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, "ok");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("GET /api/v1/orders and /metrics return 200", async () => {
  const server = createApp();
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();

  try {
    const ordersRes = await fetch(`http://127.0.0.1:${port}/api/v1/orders`);
    assert.equal(ordersRes.status, 200);

    const metricsRes = await fetch(`http://127.0.0.1:${port}/metrics`);
    assert.equal(metricsRes.status, 200);
    const metricsText = await metricsRes.text();
    assert.match(metricsText, /http_requests_total/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
