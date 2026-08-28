import { createServer } from "node:http";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { AnalyticsInputError, createAnalyticsStore } from "./app.mjs";

const MAX_BODY_BYTES = 16 * 1024;
const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT = 120;

function sendJson(response, statusCode, body, extraHeaders = {}) {
  const payload = JSON.stringify(body);
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(payload),
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    ...extraHeaders,
  });
  response.end(payload);
}

function readJson(request) {
  return new Promise((resolveBody, reject) => {
    const chunks = [];
    let size = 0;
    let tooLarge = false;
    request.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        tooLarge = true;
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => {
      if (tooLarge) {
        reject(new AnalyticsInputError("请求内容过大", 413));
        return;
      }
      try {
        resolveBody(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(new AnalyticsInputError("JSON 格式无效"));
      }
    });
    request.on("error", reject);
  });
}

function parseDays(searchParams) {
  const days = Number(searchParams.get("days") ?? 30);
  return [7, 30, 90].includes(days) ? days : 30;
}

function requestAddress(request) {
  const forwarded = request.headers["x-forwarded-for"];
  if (typeof forwarded === "string") return forwarded.split(",")[0].trim();
  return request.socket.remoteAddress ?? "unknown";
}

function createRateLimiter() {
  const buckets = new Map();
  return (key) => {
    const now = Date.now();
    const current = buckets.get(key);
    if (!current || current.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
      return true;
    }
    current.count += 1;
    if (buckets.size > 5000) {
      for (const [address, bucket] of buckets) {
        if (bucket.resetAt <= now) buckets.delete(address);
      }
    }
    return current.count <= RATE_LIMIT;
  };
}

export function createAnalyticsHttpServer(store, options = {}) {
  const allowedOrigin =
    options.allowedOrigin ??
    process.env.ANALYTICS_ALLOWED_ORIGIN ??
    "https://www.cyclift.lydiaowo.com";
  const allowRequest = createRateLimiter();

  return createServer(async (request, response) => {
    const method = request.method ?? "GET";
    const url = new URL(request.url ?? "/", "http://analytics.local");

    try {
      if (method === "GET" && url.pathname === "/api/analytics/health") {
        sendJson(response, 200, { status: "ok", time: new Date().toISOString() });
        return;
      }

      if (method === "POST" && url.pathname === "/api/analytics/events") {
        const origin = request.headers.origin;
        if (origin && origin !== allowedOrigin) {
          sendJson(response, 403, { error: "来源不允许" });
          return;
        }
        if (!allowRequest(requestAddress(request))) {
          sendJson(response, 429, { error: "请求过于频繁" }, { "Retry-After": "60" });
          return;
        }
        const contentType = request.headers["content-type"] ?? "";
        if (!contentType.toLowerCase().startsWith("application/json")) {
          sendJson(response, 415, { error: "仅支持 application/json" });
          return;
        }
        const result = store.record(await readJson(request));
        sendJson(response, result.accepted ? 202 : 200, result);
        return;
      }

      if (method === "GET" && url.pathname === "/api/analytics/admin/summary") {
        sendJson(response, 200, store.adminSummary(parseDays(url.searchParams)));
        return;
      }

      if (method === "GET" && url.pathname === "/api/analytics/admin/export.csv") {
        const days = parseDays(url.searchParams);
        const csv = store.exportCsv(days);
        response.writeHead(200, {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="cyclift-analytics-${days}d.csv"`,
          "Content-Length": Buffer.byteLength(csv),
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        });
        response.end(csv);
        return;
      }

      sendJson(response, 404, { error: "接口不存在" });
    } catch (error) {
      if (error instanceof AnalyticsInputError) {
        sendJson(response, error.statusCode, { error: error.message });
        return;
      }
      console.error("[analytics] request failed", error);
      if (!response.headersSent) sendJson(response, 500, { error: "服务器内部错误" });
      else response.end();
    }
  });
}

function start() {
  const defaultDbPath = fileURLToPath(new URL("./data/analytics.sqlite", import.meta.url));
  const dbPath = process.env.ANALYTICS_DB_PATH || defaultDbPath;
  const host = process.env.ANALYTICS_HOST || "127.0.0.1";
  const port = Number(process.env.ANALYTICS_PORT || 8788);
  const store = createAnalyticsStore({ dbPath });
  const server = createAnalyticsHttpServer(store);

  server.listen(port, host, () => {
    console.log(`[analytics] listening on http://${host}:${port}`);
  });

  const shutdown = () => {
    server.close(() => {
      store.close();
      process.exit(0);
    });
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

const entryUrl = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : "";
if (entryUrl === import.meta.url) start();
