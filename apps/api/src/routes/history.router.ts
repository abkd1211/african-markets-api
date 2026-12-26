import { Router, Request, Response } from "express";
import { fetchGseHistory } from "../adapters/gse.scraper";
import { fetchNgxHistory } from "../adapters/ngx.scraper";
import { fetchJseHistory } from "../adapters/jse.scraper";
import { fetchNseHistory } from "../adapters/nse.scraper";

const router = Router();

// GET /api/v1/history/gse/:symbol?range=1M|3M|6M|1Y|all
router.get("/gse/:symbol", async (req: Request, res: Response) => {
  try {
    const symbol = req.params.symbol as string;
    const range = (req.query.range as string) || "1Y";

    const normalizedSymbol = symbol.toLowerCase() === "gse-ci" ? "gse-ci" : symbol;

    const history = await fetchGseHistory(normalizedSymbol);
    const filtered = filterByRange(history.data, range);
    res.json({ ...history, data: filtered, range });
  } catch (err) {
    res.status(404).json({ error: "Historical data not found", symbol: req.params.symbol });
  }
});

// GET /api/v1/history/ngx/:symbol?range=1M|3M|6M|1Y|all
router.get("/ngx/:symbol", async (req: Request, res: Response) => {
  try {
    const symbol = req.params.symbol as string;
    const range = (req.query.range as string) || "1Y";

    const normalizedSymbol = symbol.toLowerCase() === "asi" ? "asi" : symbol;

    const history = await fetchNgxHistory(normalizedSymbol);
    const filtered = filterByRange(history.data, range);
    res.json({ ...history, data: filtered, range });
  } catch (err) {
    res.status(404).json({ error: "Historical data not found", symbol: req.params.symbol });
  }
});

// GET /api/v1/history/jse/:symbol?range=1M|3M|6M|1Y|all
router.get("/jse/:symbol", async (req: Request, res: Response) => {
  try {
    const symbol = req.params.symbol as string;
    const range = (req.query.range as string) || "1Y";

    const lower = symbol.toLowerCase();
    const normalizedSymbol = lower === "j203" || lower === "alsh" ? "j203" : symbol;

    const history = await fetchJseHistory(normalizedSymbol);
    const filtered = filterByRange(history.data, range);
    res.json({ ...history, data: filtered, range });
  } catch (err) {
    res.status(404).json({ error: "Historical data not found", symbol: req.params.symbol });
  }
});

// GET /api/v1/history/nse/:symbol?range=1M|3M|6M|1Y|all
router.get("/nse/:symbol", async (req: Request, res: Response) => {
  try {
    const symbol = req.params.symbol as string;
    const range = (req.query.range as string) || "1Y";

    const normalizedSymbol = symbol.toLowerCase() === "nasi" ? "nasi" : symbol;

    const history = await fetchNseHistory(normalizedSymbol);
    const filtered = filterByRange(history.data, range);
    res.json({ ...history, data: filtered, range });
  } catch (err) {
    res.status(404).json({ error: "Historical data not found", symbol: req.params.symbol });
  }
});

function filterByRange(
  data: { date: string }[],
  range: string
): typeof data {
  const r = range.toLowerCase();
  if (r === "all") return data;

  const now = new Date();
  const cutoff = new Date();

  switch (r) {
    case "1w": cutoff.setDate(now.getDate() - 7); break;
    case "1m": cutoff.setMonth(now.getMonth() - 1); break;
    case "3m": cutoff.setMonth(now.getMonth() - 3); break;
    case "6m": cutoff.setMonth(now.getMonth() - 6); break;
    case "1y": cutoff.setFullYear(now.getFullYear() - 1); break;
    default:   cutoff.setFullYear(now.getFullYear() - 1);
  }

  const cutoffStr = cutoff.toISOString().split("T")[0];
  return data.filter((d) => d.date >= cutoffStr);
}

export default router;
