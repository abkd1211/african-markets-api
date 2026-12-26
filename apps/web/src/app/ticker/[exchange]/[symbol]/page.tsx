import { Suspense } from "react";
import { api } from "@/lib/api";
import { TickerPageClient } from "@/components/ticker-page-client";
import type { ExchangeCode } from "@/types/market";

interface Props {
  params: Promise<{ exchange: string; symbol: string }>;
}

const CURRENCY_SYMBOLS: Record<ExchangeCode, string> = {
  GSE: "GH₵",
  NGX: "₦",
  JSE: "R",
  NSE: "KSh",
};

const CURRENCY_CODES: Record<ExchangeCode, string> = {
  GSE: "GHS",
  NGX: "NGN",
  JSE: "ZAR",
  NSE: "KES",
};

function fetchExchangeHistory(ex: ExchangeCode, symbol: string, range: string) {
  if (ex === "GSE") return api.gse.history(symbol, range);
  if (ex === "NGX") return api.ngx.history(symbol, range);
  if (ex === "JSE") return api.jse.history(symbol, range);
  return api.nse.history(symbol, range);
}

export async function generateMetadata({ params }: Props) {
  const { symbol, exchange } = await params;
  const ex = exchange.toUpperCase() as ExchangeCode;

  try {
    const history = await fetchExchangeHistory(ex, symbol, "1M");

    const lastPoint = history.data[history.data.length - 1];
    const firstPoint = history.data[0];
    const price = lastPoint?.close;
    const changePct =
      firstPoint && lastPoint ? ((lastPoint.close - firstPoint.close) / firstPoint.close) * 100 : 0;
    const sign = changePct >= 0 ? "+" : "";
    const currency = CURRENCY_SYMBOLS[ex] ?? "";

    return {
      title: `${symbol.toUpperCase()}: ${currency} ${price?.toLocaleString()} (${sign}${changePct.toFixed(2)}%) | AfricanMarkets`,
      description: `Live share price for ${symbol.toUpperCase()} on the ${exchange.toUpperCase()}. Current price: ${currency} ${price?.toLocaleString()}. View 10-year historical charts, performance metrics, and company profiles on AfricanMarkets.`,
      openGraph: {
        title: `${symbol.toUpperCase()} Stock Price | AfricanMarkets`,
        description: `Track ${symbol.toUpperCase()} performance on the ${exchange.toUpperCase()}. Real-time data and historical analysis.`,
        type: "website",
      },
    };
  } catch {
    return {
      title: `${symbol.toUpperCase()} — ${exchange.toUpperCase()} | AfricanMarkets`,
    };
  }
}

export default async function TickerPage({ params }: Props) {
  const { exchange, symbol } = await params;
  const ex = exchange.toUpperCase() as ExchangeCode;
  const sym = symbol.toUpperCase();

  try {
    const [history, profile] = await Promise.allSettled([
      fetchExchangeHistory(ex, symbol, "All"),
      ex === "GSE" ? api.gse.ticker(symbol) : Promise.resolve(null),
    ]);

    const historyData = history.status === "fulfilled" ? history.value : null;
    const profileData = profile.status === "fulfilled" ? profile.value : null;

    if (!historyData || historyData.data.length === 0) {
      return (
        <div className="flex flex-col items-center justify-center min-h-[60vh] p-4 text-center">
          <h1 className="text-2xl font-bold mb-2">Ticker Not Found</h1>
          <p className="text-muted-foreground">
            We couldn&apos;t find data for {sym} on the {ex}. It might be delisted or temporarily
            unavailable.
          </p>
          <a href="/" className="mt-4 text-primary hover:underline">
            Back to Dashboard
          </a>
        </div>
      );
    }

    const lastPoint = historyData.data[historyData.data.length - 1];

    const jsonLd = {
      "@context": "https://schema.org",
      "@type": "FinancialQuote",
      symbol: sym,
      exchange: ex,
      price: lastPoint?.close,
      priceCurrency: CURRENCY_CODES[ex] ?? "USD",
      url: `https://african-markets.vercel.app/ticker/${exchange}/${symbol}`,
    };

    return (
      <>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        <Suspense>
          <TickerPageClient
            symbol={sym}
            exchange={ex}
            initialHistory={historyData}
            initialProfile={profileData}
          />
        </Suspense>
      </>
    );
  } catch {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] p-4 text-center">
        <h1 className="text-2xl font-bold mb-2">Service Temporarily Limited</h1>
        <p className="text-muted-foreground">
          Our data provider is currently throttled due to high traffic. We&apos;re working on
          restoring full service shortly.
        </p>
        <a href="/" className="mt-4 text-primary hover:underline">
          Back to Dashboard
        </a>
      </div>
    );
  }
}
