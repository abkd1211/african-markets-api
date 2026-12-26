import "dotenv/config";
import express from "express";
import cors from "cors";
import cron from "node-cron";
import marketsRouter from "./routes/markets.router";
import ngxRouter from "./routes/ngx.router";
import jseRouter from "./routes/jse.router";
import nseRouter from "./routes/nse.router";
import historyRouter from "./routes/history.router";
import analyticsRouter from "./routes/analytics.router";
import { fetchGseSnapshot, isGseOpen } from "./adapters/gse.adapter";
import { fetchNgxSnapshot, isNgxOpen } from "./adapters/ngx.scraper";
import { fetchJseSnapshot, isJseOpen } from "./adapters/jse.scraper";
import { fetchNseSnapshot, isNseOpen } from "./adapters/nse.scraper";
import { getRateLimitStatus } from "./adapters/scraper.client";
import { cache } from "./cache/market.cache";
import { hashVisitor, recordApiRequest } from "./analytics/traffic.store";
import { MONITOR_HTML } from "./analytics/monitor.html";

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: "16kb" }));

// Lightweight API traffic telemetry middleware
app.use((req, res, next) => {
  const path = req.path;
  if (path.startsWith("/api/v1/analytics") || path === "/health" || path === "/monitor") {
    return next();
  }
  const start = process.hrtime.bigint();
  res.on("finish", () => {
    const durationMs = Number(process.hrtime.bigint() - start) / 1e6;
    const forwarded = req.headers["x-forwarded-for"];
    const ip =
      typeof forwarded === "string" && forwarded.length > 0
        ? forwarded.split(",")[0].trim()
        : req.socket.remoteAddress || "unknown";
    const ua = String(req.headers["user-agent"] || "");
    recordApiRequest({
      method: req.method,
      path: req.originalUrl || path,
      status: res.statusCode,
      durationMs,
      visitorHash: hashVisitor(ip, ua),
    });
  });
  next();
});

// Routes
app.use("/api/v1/markets/gse", marketsRouter);
app.use("/api/v1/markets/ngx", ngxRouter);
app.use("/api/v1/markets/jse", jseRouter);
app.use("/api/v1/markets/nse", nseRouter);
app.use("/api/v1/history", historyRouter);
app.use("/api/v1/analytics", analyticsRouter);

// Standalone ultra-light traffic monitor (hosted on the API server, NOT the public market site)
app.get("/monitor", (_req, res) => {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  res.setHeader("Cache-Control", "no-store");
  res.send(MONITOR_HTML);
});

// Health
app.get("/health", (_, res) => {
  res.json({
    status: "ok",
    timestamp: new Date().toISOString(),
    exchanges: ["GSE", "NGX", "JSE", "NSE"],
    cached_counts: {
      GSE: cache.getGseSnapshot().tickers.length,
      NGX: cache.getNgxSnapshot().tickers.length,
      JSE: cache.getJseSnapshot().tickers.length,
      NSE: cache.getNseSnapshot().tickers.length,
    },
    rate_limits: getRateLimitStatus(),
    endpoints: [
      "/api/v1/markets/gse/live",
      "/api/v1/markets/gse/summary",
      "/api/v1/markets/gse/movers",
      "/api/v1/markets/gse/ticker/:symbol",
      "/api/v1/markets/ngx/live",
      "/api/v1/markets/ngx/summary",
      "/api/v1/markets/ngx/movers",
      "/api/v1/markets/jse/live",
      "/api/v1/markets/jse/summary",
      "/api/v1/markets/jse/movers",
      "/api/v1/markets/nse/live",
      "/api/v1/markets/nse/summary",
      "/api/v1/markets/nse/movers",
      "/api/v1/history/gse/:symbol",
      "/api/v1/history/ngx/:symbol",
      "/api/v1/history/jse/:symbol",
      "/api/v1/history/nse/:symbol",
    ],
  });
});

// GSE (Ghana): poll every 60 min during market hours (10:00–15:00 UTC)
cron.schedule("0 * * * *", async () => {
  if (!isGseOpen()) {
    console.log("[cron] GSE is closed. Skipping fetch.");
    return;
  }
  console.log("[cron] Polling GSE...");
  try {
    await fetchGseSnapshot(true);
    console.log("[cron] GSE updated.");
  } catch (e) {
    console.error("[cron] GSE failed:", e);
  }
});

// NGX (Nigeria): poll every 60 min during market hours (offset by 5 min)
cron.schedule("5 * * * *", async () => {
  if (!isNgxOpen()) {
    console.log("[cron] NGX is closed. Skipping fetch.");
    return;
  }
  console.log("[cron] Polling NGX...");
  try {
    await fetchNgxSnapshot(true);
    console.log("[cron] NGX updated.");
  } catch (e) {
    console.error("[cron] NGX failed:", e);
  }
});

// NSE (Kenya): poll every 60 min during market hours (06:00–12:00 UTC, offset by 10 min)
cron.schedule("10 * * * *", async () => {
  if (!isNseOpen()) {
    console.log("[cron] NSE is closed. Skipping fetch.");
    return;
  }
  console.log("[cron] Polling NSE...");
  try {
    await fetchNseSnapshot(true);
    console.log("[cron] NSE updated.");
  } catch (e) {
    console.error("[cron] NSE failed:", e);
  }
});

// JSE (South Africa): poll every 60 min during market hours (07:00–15:00 UTC, offset by 15 min)
cron.schedule("15 * * * *", async () => {
  if (!isJseOpen()) {
    console.log("[cron] JSE is closed. Skipping fetch.");
    return;
  }
  console.log("[cron] Polling JSE...");
  try {
    await fetchJseSnapshot(true);
    console.log("[cron] JSE updated.");
  } catch (e) {
    console.error("[cron] JSE failed:", e);
  }
});

// Startup with retries & staggered delays to respect Kwayisi rate limits
async function bootstrap() {
  console.log("[startup] Fetching initial data...");

  async function retryFetch(name: string, fn: () => Promise<unknown>, maxRetries = 3) {
    for (let i = 0; i < maxRetries; i++) {
      try {
        await fn();
        console.log(`[startup] ${name} ready.`);
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`[startup] ${name} attempt ${i + 1} failed:`, msg.slice(0, 160));
        if (i < maxRetries - 1) {
          await new Promise((r) => setTimeout(r, 4000 * (i + 1)));
        }
      }
    }
    console.error(`[startup] ${name} failed after ${maxRetries} attempts.`);
  }

  // Sequential startup; scraper.client enforces per-host minimum spacing
  await retryFetch("GSE", () => fetchGseSnapshot());
  await new Promise((r) => setTimeout(r, 3000));
  await retryFetch("NGX", () => fetchNgxSnapshot());
  await new Promise((r) => setTimeout(r, 3000));
  await retryFetch("NSE", () => fetchNseSnapshot());
  await new Promise((r) => setTimeout(r, 3000));
  await retryFetch("JSE", () => fetchJseSnapshot());

  console.log("[startup] Data initialization complete.");
}

bootstrap().catch((err) => console.error("[startup] Bootstrap error:", err));

app.listen(PORT as number, "0.0.0.0", () => {
  console.log(`African Markets API → http://0.0.0.0:${PORT}`);
});
