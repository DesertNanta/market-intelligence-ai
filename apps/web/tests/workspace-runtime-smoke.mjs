import assert from "node:assert/strict";
import { spawn } from "node:child_process";

const port = 39731;
const url = `http://127.0.0.1:${port}`;
const environment = {
  ...process.env,
  NODE_ENV: "production",
  NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_TEST_ONLY_NONFUNCTIONAL",
  NEXT_PUBLIC_SITE_URL: url,
};

const server = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(port)],
  { env: environment, stdio: ["ignore", "pipe", "pipe"] },
);

let output = "";
server.stdout?.on("data", (chunk) => { output += chunk.toString(); });
server.stderr?.on("data", (chunk) => { output += chunk.toString(); });

async function request(path) {
  return fetch(url + path, { redirect: "manual", signal: AbortSignal.timeout(3000) });
}

async function waitForServer() {
  for (let i = 0; i < 50; i += 1) {
    if (server.exitCode !== null) throw new Error("Next.js exited before readiness.");
    try {
      const response = await request("/");
      if (response.status === 200) return;
    } catch { /* server may still be starting */ }
    await new Promise((resolve) => setTimeout(resolve, 180));
  }
  throw new Error("Next.js did not become reachable: " + output.slice(-600));
}

async function smoke() {
  await waitForServer();

  const home = await request("/");
  assert.equal(home.status, 200, "Landing page must load without a session");
  const html = await home.text();
  assert.match(html, /Decisions start/);
  assert.match(html, /real data/);

  const health = await request("/api/health");
  assert.equal(health.status, 200, "Process health must respond without a session");
  const check = await health.json();
  assert.equal(check.ok, true);
  assert.equal(check.status, "PROCESS_RESPONDING");
  assert.equal(check.marketFeedsChecked, false);
  assert.equal(check.automaticOrders, false);

  const login = await request("/login");
  assert.equal(login.status, 200, "Login page must load without a session");
  assert.match(await login.text(), /Masuk ke workspace/);

  for (const page of [
    "/workspace",
    "/workspace/stock",
    "/workspace/gold",
    "/workspace/gold/news",
    "/workspace/desk",
    "/workspace/mobile",
    "/workspace/watchlist",
    "/workspace/scanner",
    "/workspace/history",
    "/workspace/settings",
  ]) {
    const response = await request(page);
    assert.ok([302, 303, 307, 308].includes(response.status), page + " must redirect");
    const redirectTo = response.headers.get("location") ?? "";
    assert.match(redirectTo, /\/login/, page + " must require login");
  }

  const marketAnalysis = await request("/api/market/analyze?q=BBCA");
  assert.equal(marketAnalysis.status, 401, "Market data API must deny anonymous users before provider lookup");
  const marketJson = await marketAnalysis.json();
  assert.equal(marketJson.ok, false);
  assert.equal(marketJson.code, "AUTH_REQUIRED");

  console.log("PASS: homepage, health, login, 10 private workspace routes, and market API authorization.");
}

let success = false;
try {
  await smoke();
  success = true;
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err));
  console.error("Next.js output:", output.slice(-800));
} finally {
  server.kill("SIGTERM");
}
if (!success) process.exitCode = 1;
