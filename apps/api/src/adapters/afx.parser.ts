import * as cheerio from "cheerio";
import { HistoricalDataPoint } from "../types/market.types";

export interface AfxParsedTicker<C extends string = string> {
  symbol: string;
  name: string;
  price: number;
  change: number;
  change_pct: number;
  volume: number;
  currency: C;
}

export interface AfxMarketOverview {
  all_share_index: number | null;
  index_change_pct: number | null;
  market_cap: string | null;
}

export function parseAfxTickerRows<C extends string>(
  html: string,
  currency: C
): AfxParsedTicker<C>[] {
  const $ = cheerio.load(html);
  const tickers: AfxParsedTicker<C>[] = [];

  $("div.t table tbody tr").each((_, row) => {
    const cells = $(row).find("td");
    if (cells.length < 4) return;

    const symbol = $(cells[0]).find("a").text().trim() || $(cells[0]).text().trim();
    const name = $(cells[1]).find("a").text().trim() || $(cells[1]).text().trim();
    const volumeText = $(cells[2]).text().trim().replace(/,/g, "");
    const priceText = $(cells[3]).text().trim().replace(/,/g, "");
    const changeText = $(cells[4])?.text().trim().replace(/,/g, "") ?? "0";

    if (!symbol) return;
    const price = parseFloat(priceText);
    if (isNaN(price)) return;

    const change = parseFloat(changeText.replace("+", "")) || 0;
    const prevPrice = price - change;
    const change_pct =
      prevPrice > 0 ? parseFloat(((change / prevPrice) * 100).toFixed(2)) : 0;

    tickers.push({
      symbol,
      name: name || symbol,
      price,
      change,
      change_pct,
      volume: parseInt(volumeText, 10) || 0,
      currency,
    });
  });

  return tickers;
}

export function parseAfxPaginationUrls(html: string, baseUrl: string): string[] {
  const $ = cheerio.load(html);
  const urls = new Set<string>();

  $('a[href*="page="]').each((_, el) => {
    const href = $(el).attr("href");
    if (!href) return;
    try {
      const resolved = new URL(href, baseUrl).toString();
      const pageNum = parseInt(new URL(resolved).searchParams.get("page") || "1", 10);
      if (pageNum > 1) {
        urls.add(resolved);
      }
    } catch {
      // Ignore malformed hrefs
    }
  });

  return [...urls].sort((a, b) => {
    const pa = parseInt(new URL(a).searchParams.get("page") || "0", 10);
    const pb = parseInt(new URL(b).searchParams.get("page") || "0", 10);
    return pa - pb;
  });
}

export function parseAfxMarketOverview(html: string): AfxMarketOverview {
  const $ = cheerio.load(html);
  const firstTable = $("table").first();
  const cells = firstTable.find("tbody tr").first().find("td");

  if (cells.length < 3) {
    return { all_share_index: null, index_change_pct: null, market_cap: null };
  }

  const indexText = $(cells[0]).text().trim().replace(/,/g, "");
  const marketCapText = $(cells[2]).text().trim() || null;

  let all_share_index: number | null = null;
  let index_change_pct: number | null = null;

  const indexMatch = indexText.match(/^([\d.]+)(?:\s*\(([+-]?[\d.]+)(%?)\))?/);
  if (indexMatch) {
    const value = parseFloat(indexMatch[1]);
    if (!isNaN(value)) {
      all_share_index = value;
      if (indexMatch[2]) {
        const delta = parseFloat(indexMatch[2]);
        if (!isNaN(delta)) {
          if (indexMatch[3] === "%") {
            index_change_pct = delta;
          } else {
            const prev = value - delta;
            index_change_pct =
              prev > 0 ? parseFloat(((delta / prev) * 100).toFixed(2)) : 0;
          }
        }
      }
    }
  }

  return {
    all_share_index,
    index_change_pct,
    market_cap: marketCapText,
  };
}

export function parseHighchartsScript(js: string): HistoricalDataPoint[] {
  const points: HistoricalDataPoint[] = [];
  const dataMatch =
    js.match(/data:\[(\[d\([^\]]+\].*?)\]\}/s) ||
    js.match(/data:\[([\s\S]+?)\]\s*\}\s*\]/);

  if (!dataMatch) return points;

  const rawPairs = dataMatch[1];
  const pairRegex = /\[d\("(\d{4}-\d{2}-\d{2})"\)\s*,\s*([\d.]+)\]/g;
  let match: RegExpExecArray | null;

  while ((match = pairRegex.exec(rawPairs)) !== null) {
    const date = match[1];
    const close = parseFloat(match[2]);
    if (!date || isNaN(close)) continue;
    points.push({ date, open: null, high: null, low: null, close, volume: null });
  }

  return points.sort((a, b) => a.date.localeCompare(b.date));
}

export function parseAfxHistoryTable(html: string): HistoricalDataPoint[] {
  const $ = cheerio.load(html);
  const points: HistoricalDataPoint[] = [];

  $("table[data-hist] tbody tr").each((_, row) => {
    const cells = $(row).find("td");
    if (cells.length < 3) return;

    const dateText = $(cells[0]).text().trim();
    const volumeText = $(cells[1]).text().trim().replace(/,/g, "");
    const closeText = $(cells[2]).text().trim().replace(/,/g, "");

    const close = parseFloat(closeText);
    if (!dateText || isNaN(close)) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateText)) return;

    points.push({
      date: dateText,
      open: null,
      high: null,
      low: null,
      close,
      volume: parseInt(volumeText, 10) || null,
    });
  });

  return points.sort((a, b) => a.date.localeCompare(b.date));
}
