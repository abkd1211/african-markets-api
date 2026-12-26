import { NgxSnapshot, NgxTicker, HistoricalData } from "../types/market.types";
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
const inFlightHistory = new Map<string, Promise<HistoricalData>>();

export function isNgxOpen(): boolean {
  const now = new Date();
  const day = now.getUTCDay();
  const mins = now.getUTCHours() * 60 + now.getUTCMinutes();
  return day >= 1 && day <= 5 && mins >= 510 && mins < 810;
}

export async function fetchNgxSnapshot(force = false): Promise<NgxSnapshot> {
  const open = isNgxOpen();
  const cached = cache.getNgxSnapshot();
  if (!force && cached.tickers.length > 0 && !cache.isNgxSnapshotStale(open)) {
    return cached;
  }

  console.log("[NGX] Starting fetch...");
  try {
    const startUrl = `${AF_BASE}/ngx/`;
    const visited = new Set<string>();
    const queue: string[] = [startUrl];
    const bySymbol = new Map<string, NgxTicker>();
    let overview = {
      all_share_index: null as number | null,
      index_change_pct: null as number | null,
      market_cap: null as string | null,
    };

    while (queue.length > 0 && visited.size < 6) {
      const currentUrl = queue.shift()!;
      if (visited.has(currentUrl)) continue;
      visited.add(currentUrl);

      const pageRes = await fetchUrlWithScraperFallback(currentUrl, "text");
      const html = String(pageRes.body);

      if (visited.size === 1) {
        overview = parseAfxMarketOverview(html);
      }

      for (const ticker of parseAfxTickerRows(html, "NGN")) {
        bySymbol.set(ticker.symbol, ticker);
      }

      for (const nextUrl of parseAfxPaginationUrls(html, currentUrl)) {
        if (!visited.has(nextUrl) && !queue.includes(nextUrl)) {
          queue.push(nextUrl);
        }
      }
    }

    const tickers = [...bySymbol.values()];

    if (tickers.length > 0) {
      const snapshot: NgxSnapshot = {
        exchange: "NGX",
        status: open ? "OPEN" : "CLOSED",
        last_updated: new Date().toISOString(),
        all_share_index: overview.all_share_index,
        index_change_pct: overview.index_change_pct,
        market_cap: overview.market_cap,
        tickers,
      };
      cache.setNgxSnapshot(snapshot);
      console.log(`[NGX] Cached snapshot with ${tickers.length} tickers`);
      return snapshot;
    }

    throw new Error("Parsed 0 tickers from Kwayisi NGX HTML");
  } catch (err) {
    console.error("[NGX] Fetch failed:", err instanceof Error ? err.message : String(err));
    cache.recordFailure("snapshot:ngx");
    const existing = cache.getNgxSnapshot();
    if (existing.tickers.length > 0) {
      console.log("[NGX] Returning stale snapshot on failure");
      return existing;
    }
    throw err instanceof Error ? err : new Error(String(err));
  }
}

export async function fetchNgxHistory(symbol: string): Promise<HistoricalData> {
  const key = symbol.toUpperCase();
  const cached = cache.getNgxHistory(key);
  if (cached) return cached;

  const existingPromise = inFlightHistory.get(key);
  if (existingPromise) return existingPromise;

  const task = (async (): Promise<HistoricalData> => {
    try {
      const slug = symbol.toLowerCase() === "asi" ? "" : symbol.toLowerCase();
      const chartUrl = `${AF_BASE}/chart/ngx${slug ? "/" + slug : ""}`;

      const response = await fetchUrlWithScraperFallback(chartUrl, "text");
      const points = parseHighchartsScript(String(response.body));

      if (points.length > 0) {
        const result: HistoricalData = {
          symbol: key,
          exchange: "NGX",
          currency: "NGN",
          data: points,
        };
        cache.setNgxHistory(key, result);
        return result;
      }
    } catch (err) {
      console.error(`[NGX] History fetch failed for ${symbol}:`, err instanceof Error ? err.message : String(err));
      const stale = cache.getStaleNgxHistory(key);
      if (stale) return stale;
    }

    try {
      const pageUrl = `${AF_BASE}/ngx/${symbol.toLowerCase()}.html`;
      const response = await fetchUrlWithScraperFallback(pageUrl, "text");
      const points = parseAfxHistoryTable(String(response.body));

      if (points.length > 0) {
        const result: HistoricalData = {
          symbol: key,
          exchange: "NGX",
          currency: "NGN",
          data: points,
        };
        cache.setNgxHistory(key, result);
        return result;
      }
    } catch (err) {
      console.error(`[NGX] HTML fallback failed for ${symbol}:`, err instanceof Error ? err.message : String(err));
      const stale = cache.getStaleNgxHistory(key);
      if (stale) return stale;
    }

    throw new Error(`No data found for NGX symbol: ${symbol}`);
  })().finally(() => {
    inFlightHistory.delete(key);
  });

  inFlightHistory.set(key, task);
  return task;
}
