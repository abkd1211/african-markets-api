import { Router, Request, Response } from "express";
import { fetchJseSnapshot, isJseOpen } from "../adapters/jse.scraper";
import { cache } from "../cache/market.cache";
import { JseTicker, JseSnapshot } from "../types/market.types";

const router = Router();

// Deduplicate parallel fetches to Kwayisi
let jseFetchPromise: Promise<JseSnapshot> | null = null;

async function getJseSnapshot(): Promise<JseSnapshot> {
  const cached = cache.getJseSnapshot();
  const isStale = cache.isJseSnapshotStale(isJseOpen());
  const inCooldown = cached.tickers.length === 0 && cache.isInFailureCooldown("snapshot:jse");

  if (isStale && !jseFetchPromise && !inCooldown) {
    jseFetchPromise = fetchJseSnapshot()
      .catch((err) => {
        console.error("[JSE] Refresh failed:", err instanceof Error ? err.message : String(err));
        throw err;
      })
      .finally(() => {
        jseFetchPromise = null;
      });
  }

  // If cache is empty and we are fetching, wait for it to finish
  if (cached.tickers.length === 0 && jseFetchPromise) {
    return await jseFetchPromise;
  }

  return cached;
}

// GET /api/v1/markets/jse/live
router.get("/live", async (_req: Request, res: Response) => {
  try {
    const snapshot = await getJseSnapshot();
    res.json(snapshot);
  } catch (err) {
    res.status(502).json({
      error: "Failed to fetch JSE data",
      detail: err instanceof Error ? err.message : String(err),
    });
  }
});

// GET /api/v1/markets/jse/summary
router.get("/summary", async (_req: Request, res: Response) => {
  try {
    const snapshot = await getJseSnapshot();
    const gainers = snapshot.tickers.filter((t) => t.change > 0).length;
    const losers = snapshot.tickers.filter((t) => t.change < 0).length;
    const active = snapshot.tickers.filter((t) => t.volume > 0).length;
    const totalVolume = snapshot.tickers.reduce((s, t) => s + t.volume, 0);

    const summary = {
      exchange: "JSE",
      status: snapshot.status,
      last_updated: snapshot.last_updated,
      total_listed: snapshot.tickers.length,
      active_tickers: active,
      gainers,
      losers,
      unchanged: snapshot.tickers.length - gainers - losers,
      total_volume: totalVolume,
      all_share_index: snapshot.all_share_index ?? null,
      index_change_pct: snapshot.index_change_pct ?? null,
      market_cap: snapshot.market_cap ?? null,
    };
    res.json(summary);
  } catch (err) {
    res.status(502).json({ error: "Failed to fetch JSE summary" });
  }
});

// GET /api/v1/markets/jse/movers?limit=5
router.get("/movers", async (req: Request, res: Response) => {
  try {
    const snapshot = await getJseSnapshot();
    const limit = Math.min(parseInt(req.query.limit as string) || 5, 20);
    const active = snapshot.tickers.filter((t) => t.change !== 0);

    const gainers: JseTicker[] = active
      .filter((t) => t.change > 0)
      .sort((a, b) => b.change_pct - a.change_pct)
      .slice(0, limit);

    const losers: JseTicker[] = active
      .filter((t) => t.change < 0)
      .sort((a, b) => a.change_pct - b.change_pct)
      .slice(0, limit);

    res.json({
      exchange: "JSE",
      last_updated: snapshot.last_updated,
      gainers,
      losers,
    });
  } catch (err) {
    res.status(502).json({ error: "Failed to fetch JSE movers" });
  }
});

export default router;
