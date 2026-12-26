import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import { TrafficTracker } from "@/components/traffic-tracker";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: {
    default: "AfricanMarkets — Live GSE, NGX, JSE & NSE Kenya Data",
    template: "%s | AfricanMarkets",
  },
  description:
    "Real-time African stock market data across Ghana (GSE), Nigeria (NGX), South Africa (JSE), and Kenya (NSE). Free, normalized, API-ready.",
  keywords: [
    "Ghana Stock Exchange",
    "Nigerian Exchange",
    "Johannesburg Stock Exchange",
    "Nairobi Securities Exchange",
    "GSE",
    "NGX",
    "JSE",
    "NSE Kenya",
    "African markets",
    "African stock market data",
    "financial API",
  ],
  authors: [{ name: "AfricanMarkets" }],
  creator: "AfricanMarkets",
  openGraph: {
    type: "website",
    locale: "en_US",
    url: "https://african-markets.vercel.app",
    siteName: "AfricanMarkets",
    title: "AfricanMarkets — Live African Stock Market Data",
    description:
      "Real-time Ghana, Nigeria, South Africa, and Kenya stock market data. Free REST API for developers.",
    images: [
      {
        url: "/logo.svg",
        width: 512,
        height: 512,
        alt: "AfricanMarkets",
      },
    ],
  },
  twitter: {
    card: "summary",
    title: "AfricanMarkets — Live African Stock Market Data",
    description:
      "Real-time Ghana (GSE), Nigeria (NGX), South Africa (JSE), and Kenya (NSE) stock market data.",
    images: ["/logo.svg"],
  },
  metadataBase: new URL("https://african-markets.vercel.app"),
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={inter.className} suppressHydrationWarning>
        <ThemeProvider>
          <TrafficTracker />
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
