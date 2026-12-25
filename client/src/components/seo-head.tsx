import { Helmet } from "react-helmet";
import { useSiteConfig } from "../hooks/useSiteConfig";

export interface SeoHeadProps {
  title: string;
  description?: string;
  canonicalPath?: string;
  ogTitle?: string;
  ogType?: "website" | "article";
  ogImage?: string;
  keywords?: string;
  noindex?: boolean;
}

/**
 * Strips Markdown formatting and HTML comments into clean plaintext for meta descriptions.
 */
export function stripSeoMarkdown(raw: string | null | undefined): string {
  return String(raw || "")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^>\s+/gm, "")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/[*_~]+/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Builds a concise plain-text meta description with clean fallback.
 */
export function buildSeoDescription(
  raw: string | null | undefined,
  fallback = "",
  maxLength = 160,
): string {
  const cleaned = stripSeoMarkdown(raw) || stripSeoMarkdown(fallback);
  if (!cleaned) return "";
  if (cleaned.length <= maxLength) return cleaned;
  return `${cleaned.slice(0, Math.max(1, maxLength - 1)).trimEnd()}…`;
}

function getCurrentBrowserOrigin(): string {
  if (typeof window !== "undefined" && window.location?.origin && window.location.origin !== "null") {
    return window.location.origin;
  }
  return "";
}

function getCurrentBrowserPathname(): string {
  if (typeof window !== "undefined" && window.location?.pathname) {
    return window.location.pathname || "/";
  }
  return "/";
}

/**
 * Resolves the canonical URL using configured origin when present, or current origin.
 */
export function resolveCanonicalUrl(canonicalPath?: string, configuredOrigin?: string): string {
  const baseOrigin = (configuredOrigin || "").trim().replace(/\/+$/, "") || getCurrentBrowserOrigin();
  const path = canonicalPath
    ? canonicalPath.startsWith("/")
      ? canonicalPath
      : `/${canonicalPath}`
    : getCurrentBrowserPathname();
  return baseOrigin ? `${baseOrigin}${path}` : path;
}

/**
 * Converts a relative asset URL (such as /api/blob/...) into an absolute URL for OpenGraph tags.
 */
export function resolveAbsoluteClientUrl(rawUrl?: string | null, canonicalOrigin?: string): string {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith("//")) return `https:${trimmed}`;
  if (trimmed.startsWith("/")) {
    const baseOrigin = (canonicalOrigin || "").trim().replace(/\/+$/, "") || getCurrentBrowserOrigin();
    return baseOrigin ? `${baseOrigin}${trimmed}` : trimmed;
  }
  return "";
}

/**
 * Unified SEO & OpenGraph head component ensuring canonical URL, non-empty site_name,
 * and plaintext descriptions across every route.
 */
export function SeoHead({
  title,
  description,
  canonicalPath,
  ogTitle,
  ogType = "website",
  ogImage,
  keywords,
  noindex = false,
}: SeoHeadProps) {
  const siteConfig = useSiteConfig();
  const canonicalUrl = resolveCanonicalUrl(canonicalPath, siteConfig.seoCanonicalUrl);
  const resolvedDesc = buildSeoDescription(description, siteConfig.description, 160);
  const resolvedImage = resolveAbsoluteClientUrl(
    ogImage || siteConfig.avatar,
    siteConfig.seoCanonicalUrl,
  );
  const cleanKeywords = String(keywords || "").trim();

  return (
    <Helmet>
      <title>{title}</title>
      {resolvedDesc ? <meta name="description" content={resolvedDesc} /> : null}
      <meta name="robots" content={noindex ? "noindex, nofollow" : "index, follow"} />
      <link rel="canonical" href={canonicalUrl} />
      <meta property="og:site_name" content={siteConfig.name} />
      <meta property="og:type" content={ogType} />
      <meta property="og:title" content={ogTitle || title} />
      {resolvedDesc ? <meta property="og:description" content={resolvedDesc} /> : null}
      <meta property="og:url" content={canonicalUrl} />
      {resolvedImage ? <meta property="og:image" content={resolvedImage} /> : null}
      {cleanKeywords ? <meta name="keywords" content={cleanKeywords} /> : null}
    </Helmet>
  );
}
