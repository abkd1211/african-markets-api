export type ExchangeCode = "GSE" | "NGX" | "JSE" | "NSE";

export interface Ticker {
  symbol: string;
  name?: string;
  price: number;
  change: number;
  change_pct: number;
  volume: number;
  currency: string;
}

export interface MarketSnapshot {
  exchange: string;
  status: "OPEN" | "CLOSED";
  last_updated: string;
  tickers: Ticker[];
}

export interface MarketSummary {
  exchange: string;
  status: "OPEN" | "CLOSED";
  last_updated: string;
  total_listed: number;
  active_tickers: number;
  gainers: number;
  losers: number;
  unchanged: number;
  total_volume: number;
}

export interface TopMovers {
  exchange: string;
  last_updated: string;
  gainers: Ticker[];
  losers: Ticker[];
}

export interface CompanyProfile {
  symbol: string;
  exchange: string;
  price: number;
  market_cap: number | null;
  eps: number | null;
  dps: number | null;
  shares_outstanding: number | null;
  company: {
    full_name: string;
    sector: string | null;
    industry: string | null;
    website: string | null;
  };
}

export interface HistoricalDataPoint {
  date: string;
  open: number | null;
  high: number | null;
  low: number | null;
  close: number;
  volume: number | null;
}

export interface HistoricalData {
  symbol: string;
  exchange: string;
  currency: string;
  range?: string;
  data: HistoricalDataPoint[];
}

export interface NgxTicker {
  symbol: string;
  name: string;
  price: number;
  change: number;
  change_pct: number;
  volume: number;
  currency: "NGN";
}

export interface NgxSnapshot {
  exchange: "NGX";
  status: "OPEN" | "CLOSED";
  last_updated: string;
  all_share_index?: number | null;
  index_change_pct?: number | null;
  market_cap?: string | null;
  tickers: NgxTicker[];
}

export interface NgxSummary {
  exchange: "NGX";
  status: "OPEN" | "CLOSED";
  last_updated: string;
  total_listed: number;
  active_tickers: number;
  gainers: number;
  losers: number;
  unchanged: number;
  total_volume: number;
  all_share_index: number | null;
  index_change_pct: number | null;
  market_cap?: string | null;
}

export interface JseTicker {
  symbol: string;
  name: string;
  price: number;
  change: number;
  change_pct: number;
  volume: number;
  currency: "ZAR";
}

export interface JseSnapshot {
  exchange: "JSE";
  status: "OPEN" | "CLOSED";
  last_updated: string;
  all_share_index?: number | null;
  index_change_pct?: number | null;
  market_cap?: string | null;
  tickers: JseTicker[];
}

export interface JseSummary {
  exchange: "JSE";
  status: "OPEN" | "CLOSED";
  last_updated: string;
  total_listed: number;
  active_tickers: number;
  gainers: number;
  losers: number;
  unchanged: number;
  total_volume: number;
  all_share_index: number | null;
  index_change_pct: number | null;
  market_cap?: string | null;
}

export interface NseTicker {
  symbol: string;
  name: string;
  price: number;
  change: number;
  change_pct: number;
  volume: number;
  currency: "KES";
}

export interface NseSnapshot {
  exchange: "NSE";
  status: "OPEN" | "CLOSED";
  last_updated: string;
  all_share_index?: number | null;
  index_change_pct?: number | null;
  market_cap?: string | null;
  tickers: NseTicker[];
}

export interface NseSummary {
  exchange: "NSE";
  status: "OPEN" | "CLOSED";
  last_updated: string;
  total_listed: number;
  active_tickers: number;
  gainers: number;
  losers: number;
  unchanged: number;
  total_volume: number;
  all_share_index: number | null;
  index_change_pct: number | null;
  market_cap?: string | null;
}
