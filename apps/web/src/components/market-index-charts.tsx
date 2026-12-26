"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { PriceChart } from "./price-chart";
import { StatCard } from "./stat-card";
import type { ExchangeCode, HistoricalDataPoint } from "@/types/market";
import { TrendingUp, TrendingDown, Activity } from "lucide-react";

interface Props {
  marketCaps?: Partial<Record<ExchangeCode, string | null>>;
}

const INDEX_META: Record<
  ExchangeCode,
  { tabLabel: string; title: string; fallbackCap: string }
> = {
  GSE: {
    tabLabel: "GSE (Ghana)",
    title: "GSE Composite Index (GSE-CI)",
    fallbackCap: "GHS 285.8B",
  },
  NGX: {
    tabLabel: "NGX (Nigeria)",
    title: "NGX All-Share Index (ASI)",
    fallbackCap: "NGN 220.4T",
  },
  JSE: {
    tabLabel: "JSE (South Africa)",
    title: "FTSE/JSE All Share Index (J203)",
    fallbackCap: "ZAR 24.14T",
  },
  NSE: {
    tabLabel: "NSE (Kenya)",
    title: "Nairobi All-Share Index (NASI)",
    fallbackCap: "KES 4.01T",
  },
};

export function MarketIndexCharts({ marketCaps }: Props) {
  const [indices, setIndices] = useState<Partial<Record<ExchangeCode, HistoricalDataPoint[]>>>({});
  const [activeTab, setActiveTab] = useState<ExchangeCode>("GSE");

  // Lazy-fetch each index only when viewed to stay friendly to Kwayisi rate limits
  useEffect(() => {
    if (indices[activeTab] !== undefined) return;

    let cancelled = false;

    const request =
      activeTab === "GSE"
        ? api.gse.history("gse-ci", "All")
        : activeTab === "NGX"
        ? api.ngx.history("asi", "All")
        : activeTab === "JSE"
        ? api.jse.history("j203", "All")
        : api.nse.history("nasi", "All");

    request
      .then((res) => {
        if (!cancelled) {
          setIndices((prev) => ({ ...prev, [activeTab]: res.data }));
        }
      })
      .catch((error) => {
        console.error(`Failed to fetch ${activeTab} market index:`, error);
        if (!cancelled) {
          setIndices((prev) => ({ ...prev, [activeTab]: [] }));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeTab, indices]);

  const currentData = indices[activeTab] ?? [];
  const loading = indices[activeTab] === undefined;

  // Compute 1Y stats from last 12 months of series
  const oneYearAgo = new Date();
  oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);
  const cutoffStr = oneYearAgo.toISOString().split("T")[0];
  const oneYearData = currentData.filter((d) => d.date >= cutoffStr);
  const statsSeries = oneYearData.length > 0 ? oneYearData : currentData;

  const lastPoint = statsSeries[statsSeries.length - 1];
  const firstPoint = statsSeries[0];
  const change = lastPoint && firstPoint ? lastPoint.close - firstPoint.close : 0;
  const changePct = firstPoint && firstPoint.close > 0 ? (change / firstPoint.close) * 100 : 0;

  const meta = INDEX_META[activeTab];
  const displayMarketCap = marketCaps?.[activeTab] || meta.fallbackCap;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-2">
          <Activity size={18} className="text-gold-500" />
          <h2 className="text-lg font-semibold tracking-tight">Market Performance</h2>
        </div>
        <div className="flex bg-bg-secondary p-1 rounded-lg border border-border-subtle flex-wrap">
          {(["GSE", "NGX", "JSE", "NSE"] as ExchangeCode[]).map((ex) => (
            <button
              key={ex}
              onClick={() => setActiveTab(ex)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-all ${
                activeTab === ex
                  ? "bg-bg-primary text-gold-500 shadow-sm"
                  : "text-text-tertiary hover:text-text-secondary"
              }`}
            >
              {INDEX_META[ex].tabLabel}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-2xl border border-border overflow-hidden bg-bg-card">
          <div className="p-4 border-b border-border-subtle flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-text-primary">{meta.title}</p>
              <div className="flex items-center gap-2 mt-1">
                <span className="text-2xl font-bold tabular">
                  {lastPoint ? lastPoint.close.toLocaleString(undefined, { maximumFractionDigits: 2 }) : "—"}
                </span>
                {change !== 0 && (
                  <span
                    className={`text-xs font-medium px-2 py-0.5 rounded flex items-center gap-1 ${
                      change > 0 ? "text-green bg-green-bg" : "text-red bg-red-bg"
                    }`}
                  >
                    {change > 0 ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
                    {changePct.toFixed(2)}% (1Y)
                  </span>
                )}
              </div>
            </div>
          </div>
          <div className="w-full p-4 pt-0">
            {!loading ? (
              <PriceChart data={currentData} height={320} showControls={true} />
            ) : (
              <div className="w-full h-[320px] flex items-center justify-center">
                <div className="w-8 h-8 border-4 border-gold-glow border-t-gold-500 rounded-full animate-spin" />
              </div>
            )}
          </div>
        </div>

        <div className="space-y-4">
          <StatCard label="Market Cap" value={displayMarketCap} sub="Total Market Value" accent />
          <StatCard
            label="Year High"
            value={
              statsSeries.length > 0
                ? Math.max(...statsSeries.map((d) => d.close)).toLocaleString(undefined, {
                    maximumFractionDigits: 2,
                  })
                : "—"
            }
            sub="Highest Point (1Y)"
          />
          <StatCard
            label="Year Low"
            value={
              statsSeries.length > 0
                ? Math.min(...statsSeries.map((d) => d.close)).toLocaleString(undefined, {
                    maximumFractionDigits: 2,
                  })
                : "—"
            }
            sub="Lowest Point (1Y)"
          />
        </div>
      </div>
    </div>
  );
}
