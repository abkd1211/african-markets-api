import { Router, Request, Response } from "express";
import { getTrafficStats, hashVisitor, recordPageView } from "../analytics/traffic.store";

const router = Router();

function getClientIp(req: Request): string {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.length > 0) {
    return forwarded.split(",")[0].trim();
  }
  return req.socket.remoteAddress || "unknown";
}

// POST /api/v1/analytics/pageview — lightweight fire-and-forget pageview beacon
router.post("/pageview", (req: Request, res: Response) => {
  const path = typeof req.body?.path === "string" ? req.body.path : "/";
  const referrer = typeof req.body?.referrer === "string" ? req.body.referrer : "";
  const ua = String(req.headers["user-agent"] || "");
  const visitorHash = hashVisitor(getClientIp(req), ua);

  recordPageView({ path, referrer, visitorHash });
  res.status(204).end();
});

// GET /api/v1/analytics/stats — traffic & health metrics for /monitor
router.get("/stats", (req: Request, res: Response) => {
  const requiredKey = process.env.ANALYTICS_KEY?.trim();
  if (requiredKey) {
    const provided =
      (req.headers["x-analytics-key"] as string | undefined)?.trim() ||
      (req.query.key as string | undefined)?.trim();
    if (provided !== requiredKey) {
      res.status(401).json({ error: "Unauthorized", requires_key: true });
      return;
    }
  }

  res.json(getTrafficStats());
});

export default router;
