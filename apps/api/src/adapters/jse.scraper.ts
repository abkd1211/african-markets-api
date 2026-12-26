import { JseSnapshot, JseTicker, HistoricalData } from "../types/market.types";
import { cache } from "../cache/market.cache";
import { fetchUrlWithScraperFallback } from "./scraper.client";
import {
  parseAfxTickerRows,
  parseAfxPaginationUrls,
  parseAfxMarketOverview,
  parseHighchartsScript,
  parseAfxHistoryTable,
} from "./afx.parser";

const AF_BASE = "https://afx.kwayisi.org";
const MAX_JSE_PAGES = 10;
const inFlightHistory = new Map<string, Promise<HistoricalData>>();

// Johannesburg Stock Exchange (South Africa) trading hours:
// 09:00–17:00 SAST (UTC+2) => 07:00–15:00 UTC, weekdays only
export function isJseOpen(): boolean {
  const now = new Date();
  const day = now.getUTCDay();
  const mins = now.getUTCHours() * 60 + now.getUTCMinutes();
  return day >= 1 && day <= 5 && mins >= 420 && mins < 900;
}

export async function fetchJseSnapshot(force = false): Promise<JseSnapshot> {
  const open = isJseOpen();
  const cached = cache.getJseSnapshot();
  if (!force && cached.tickers.length > 0 && !cache.isJseSnapshotStale(open)) {
    return cached;
  }

  console.log("[JSE] Starting fetch...");
  try {
    const startUrl = `${AF_BASE}/jse/`;
    const visited = new Set<string>();
    const queue: string[] = [startUrl];
    const bySymbol = new Map<string, JseTicker>();
    let overview = {
      all_share_index: null as number | null,
      index_change_pct: null as number | null,
      market_cap: null as string | null,
    };

    // Iteratively follow Kwayisi pagination links (page 1 -> 2 -> 3 -> 4 -> 5)
    // while scraper.client enforces per-host rate-limit spacing.
    while (queue.length > 0 && visited.size < MAX_JSE_PAGES) {
      const currentUrl = queue.shift()!;
      if (visited.has(currentUrl)) continue;
      visited.add(currentUrl);

      const pageRes = await fetchUrlWithScraperFallback(currentUrl, "text");
      const html = String(pageRes.body);

      if (visited.size === 1) {
        overview = parseAfxMarketOverview(html);
      }

      for (const ticker of parseAfxTickerRows(html, "ZAR")) {
        bySymbol.set(ticker.symbol, ticker);
      }

      const nextUrls = parseAfxPaginationUrls(html, currentUrl);
      for (const nextUrl of nextUrls) {
        if (!visited.has(nextUrl) && !queue.includes(nextUrl)) {
          queue.push(nextUrl);
        }
      }
    }

    const tickers = [...bySymbol.values()];

    if (tickers.length > 0) {
      const snapshot: JseSnapshot = {
        exchange: "JSE",
        status: open ? "OPEN" : "CLOSED",
        last_updated: new Date().toISOString(),
        all_share_index: overview.all_share_index,
        index_change_pct: overview.index_change_pct,
        market_cap: overview.market_cap,
        tickers,
      };
      cache.setJseSnapshot(snapshot);
      console.log(`[JSE] Cached snapshot with ${tickers.length} tickers across ${visited.size} pages`);
      return snapshot;
    }

    throw new Error("Parsed 0 tickers from Kwayisi JSE HTML");
  } catch (err) {
    console.error("[JSE] Fetch failed:", err instanceof Error ? err.message : String(err));
    cache.recordFailure("snapshot:jse");
    const existing = cache.getJseSnapshot();
    if (existing.tickers.length > 0) {
      console.log("[JSE] Returning stale snapshot on failure");
      return existing;
    }
    throw err instanceof Error ? err : new Error(String(err));
  }
}

export async function fetchJseHistory(symbol: string): Promise<HistoricalData> {
  const key = symbol.toUpperCase();
  const cached = cache.getJseHistory(key);
  if (cached) return cached;

  const existingPromise = inFlightHistory.get(key);
  if (existingPromise) return existingPromise;

  const task = (async (): Promise<HistoricalData> => {
    try {
      const lower = symbol.toLowerCase();
      const slug = lower === "j203" || lower === "alsh" ? "" : lower;
      const chartUrl = `${AF_BASE}/chart/jse${slug ? "/" + slug : ""}`;

      const response = await fetchUrlWithScraperFallback(chartUrl, "text");
      const points = parseHighchartsScript(String(response.body));

      if (points.length > 0) {
        const result: HistoricalData = {
          symbol: key,
          exchange: "JSE",
          currency: "ZAR",
          data: points,
        };
        cache.setJseHistory(key, result);
        return result;
      }
    } catch (err) {
      console.error(`[JSE] History fetch failed for ${symbol}:`, err instanceof Error ? err.message : String(err));
      const stale = cache.getStaleJseHistory(key);
      if (stale) return stale;
    }

    try {
      const pageUrl = `${AF_BASE}/jse/${symbol.toLowerCase()}.html`;
      const response = await fetchUrlWithScraperFallback(pageUrl, "text");
      const points = parseAfxHistoryTable(String(response.body));

      if (points.length > 0) {
        const result: HistoricalData = {
          symbol: key,
          exchange: "JSE",
          currency: "ZAR",
          data: points,
        };
        cache.setJseHistory(key, result);
        return result;
      }
    } catch (err) {
      console.error(`[JSE] HTML fallback failed for ${symbol}:`, err instanceof Error ? err.message : String(err));
      const stale = cache.getStaleJseHistory(key);
      if (stale) return stale;
    }

    throw new Error(`No data found for JSE symbol: ${symbol}`);
  })().finally(() => {
    inFlightHistory.delete(key);
  });

  inFlightHistory.set(key, task);
  return task;
}
