import { MetadataRoute } from "next";
import { api } from "@/lib/api";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = "https://african-markets.vercel.app";

  try {
    const [gseRes, ngxRes, jseRes, nseRes] = await Promise.allSettled([
      api.gse.live(),
      api.ngx.live(),
      api.jse.live(),
      api.nse.live(),
    ]);

    const toUrls = (
      res: PromiseSettledResult<{ tickers: { symbol: string }[] }>,
      ex: string
    ) =>
      res.status === "fulfilled"
        ? res.value.tickers.map((t) => ({
            url: `${baseUrl}/ticker/${ex}/${t.symbol.toLowerCase()}`,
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
      ...toUrls(gseRes, "gse"),
      ...toUrls(ngxRes, "ngx"),
      ...toUrls(jseRes, "jse"),
      ...toUrls(nseRes, "nse"),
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
