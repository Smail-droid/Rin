import { describe, expect, it } from "bun:test";
import { Hono } from "hono";
import { registerMiddlewares } from "../register-middlewares";
import type { Variables } from "../hono-types";

describe("CORS security middleware", () => {
  const env: Env = {
    FRONTEND_URL: "https://myblog.com",
    JWT_SECRET: "mock_jwt_secret_at_least_32_bits",
  } as any;

  function createTestApp() {
    const app = new Hono<{ Bindings: Env; Variables: Variables }>();
    registerMiddlewares(app as any);
    app.get("/api/test", (c) => c.text("ok"));
    app.get("/sitemap.xml", (c) => c.text("<urlset />"));
    app.get("/robots.txt", (c) => c.text("User-agent: *"));
    app.get("/rss.xml", (c) => c.text("<rss />"));
    app.get("/atom.xml", (c) => c.text("<feed />"));
    app.get("/3cdf54aec3856721ac6b2d7dc310c5a0.txt", (c) => c.text("key"));
    return app;
  }

  it("omits CORS and Vary: Origin headers on public metadata routes", async () => {
    const app = createTestApp();
    const routes = [
      "/sitemap.xml",
      "/robots.txt",
      "/rss.xml",
      "/atom.xml",
      "/3cdf54aec3856721ac6b2d7dc310c5a0.txt",
    ];

    for (const route of routes) {
      for (const method of ["GET", "HEAD"] as const) {
        const res = await app.request(
          route,
          {
            method,
            headers: {
              Origin: "https://myblog.com",
            },
          },
          env,
        );
        expect(res.status).toBe(200);
        expect(res.headers.get("access-control-allow-origin")).toBeNull();
        expect(res.headers.get("access-control-allow-credentials")).toBeNull();
        expect(res.headers.get("vary")).toBeNull();
      }
    }
  });

  it("allows trusted configured frontend origin", async () => {
    const app = createTestApp();
    const res = await app.request("/api/test", {
      headers: {
        Origin: "https://myblog.com",
      },
    }, env);

    expect(res.headers.get("access-control-allow-origin")).toBe("https://myblog.com");
    expect(res.headers.get("access-control-allow-credentials")).toBe("true");
  });

  it("allows localhost origins for development", async () => {
    const app = createTestApp();
    const res = await app.request("/api/test", {
      headers: {
        Origin: "http://localhost:5173",
      },
    }, env);

    expect(res.headers.get("access-control-allow-origin")).toBe("http://localhost:5173");
  });

  it("blocks untrusted third-party origins", async () => {
    const app = createTestApp();
    const res = await app.request("/api/test", {
      headers: {
        Origin: "https://malicious-site.com",
      },
    }, env);

    // Untrusted origins should NOT receive access-control-allow-origin
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });
});
