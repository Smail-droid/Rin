import { cors } from "hono/cors";
import { timing } from "hono/timing";
import { authMiddleware, initContainerMiddleware } from "./hono-middleware";
import type { RinApp } from "./app-types";
import { isAllowedOrigin } from "../utils/security";

const PUBLIC_METADATA_CORS_SKIP_PATTERN =
  /^\/(sitemap\.xml|robots\.txt|rss\.xml|atom\.xml|rss\.json|feed\.json|feed\.xml|[a-f0-9]{16,64}\.txt)$/i;

export function registerMiddlewares(app: RinApp) {
  const corsMiddleware = cors({
    origin: (origin, c) => {
      if (!origin) return origin;
      try {
        const requestOrigin = new URL(c.req.url).origin;
        if (isAllowedOrigin(origin, c.env, requestOrigin)) {
          return origin;
        }
      } catch {
        // If URL parsing fails, reject
      }
      return null;
    },
    allowMethods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
    allowHeaders: ["content-type", "authorization", "x-csrf-token"],
    maxAge: 600,
    credentials: true,
  });

  app.use("*", async (c, next) => {
    if (
      (c.req.method === "GET" || c.req.method === "HEAD") &&
      PUBLIC_METADATA_CORS_SKIP_PATTERN.test(c.req.path)
    ) {
      return next();
    }
    return corsMiddleware(c, next);
  });

  app.use("*", timing({ totalDescription: "" }));
  app.use("*", initContainerMiddleware);
  app.use("*", authMiddleware);
}
