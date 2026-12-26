import { MetadataRoute } from "next";
import { api } from "@/lib/api";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = "https://african-markets.vercel.app";

  try {
    const [gseRes, ngxRes, nseRes] = await Promise.allSettled([
      api.gse.live(),
      api.ngx.live(),
      api.nse.live(),
    ]);

    const gseUrls =
      gseRes.status === "fulfilled"
        ? gseRes.value.tickers.map((t) => ({
            url: `${baseUrl}/ticker/gse/${t.symbol.toLowerCase()}`,
            lastModified: new Date(),
            changeFrequency: "daily" as const,
            priority: 0.7,
          }))
        : [];

    const ngxUrls =
      ngxRes.status === "fulfilled"
        ? ngxRes.value.tickers.map((t) => ({
            url: `${baseUrl}/ticker/ngx/${t.symbol.toLowerCase()}`,
            lastModified: new Date(),
            changeFrequency: "daily" as const,
            priority: 0.7,
          }))
        : [];

    const nseUrls =
      nseRes.status === "fulfilled"
        ? nseRes.value.tickers.map((t) => ({
            url: `${baseUrl}/ticker/nse/${t.symbol.toLowerCase()}`,
            lastModified: new Date(),
            changeFrequency: "daily" as const,
            priority: 0.7,
          }))
        : [];

    return [
      {
        url: baseUrl,
        lastModified: new Date(),
        changeFrequency: "always" as const,
        priority: 1,
      },
      ...gseUrls,
      ...ngxUrls,
      ...nseUrls,
    ];
  } catch (error) {
    console.error("Failed to generate sitemap:", error);
    return [
      {
        url: baseUrl,
        lastModified: new Date(),
        changeFrequency: "always" as const,
        priority: 1,
      },
    ];
  }
}
