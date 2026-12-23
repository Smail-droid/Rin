/**
 * Shared formatting helpers across gallery, timeline, feeds, dashboard, and studio views.
 * Normalizes SQLite UTC date strings missing trailing timezone identifiers.
 */

export function parseUtcDate(raw: string | number | Date | null | undefined): Date | null {
  if (raw === null || raw === undefined || raw === "") return null;
  if (raw instanceof Date) {
    return Number.isNaN(raw.getTime()) ? null : raw;
  }
  if (typeof raw === "number") {
    const ms = raw < 10_000_000_000 ? raw * 1000 : raw;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  if (/^\d+$/.test(trimmed)) {
    const num = Number.parseInt(trimmed, 10);
    const d = new Date(num < 10_000_000_000 ? num * 1000 : num);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  let normalized = trimmed;
  if (/^\d{4}-\d{2}-\d{2}\s\d{2}:\d{2}:\d{2}$/.test(normalized)) {
    normalized = `${normalized.replace(" ", "T")}Z`;
  } else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(normalized)) {
    normalized = `${normalized}Z`;
  }
  const parsed = new Date(normalized);
  if (!Number.isNaN(parsed.getTime())) return parsed;
  const fallback = new Date(trimmed);
  return Number.isNaN(fallback.getTime()) ? null : fallback;
}

export function formatChineseDate(raw: string | number | Date | null | undefined): string {
  const d = parseUtcDate(raw);
  if (!d) return "";
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
}

export function formatFullDatePadded(raw: string | number | Date | null | undefined): string {
  const d = parseUtcDate(raw);
  if (!d) return "";
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}年${month}月${day}日`;
}

export function formatMonthDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${month}-${day}`;
}

export function formatCompactDateTime(raw: string | number | Date | null | undefined): string {
  const d = parseUtcDate(raw) ?? new Date();
  const now = new Date();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  const hours = String(d.getHours()).padStart(2, "0");
  const minutes = String(d.getMinutes()).padStart(2, "0");
  if (d.getFullYear() !== now.getFullYear()) {
    return `${d.getFullYear()}-${month}-${day}`;
  }
  return `${month}-${day} ${hours}:${minutes}`;
}

export function formatLocaleDate(raw: string | number | Date | null | undefined): string {
  const d = parseUtcDate(raw);
  if (!d) return typeof raw === "string" ? raw.slice(0, 10) : "";
  return d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
}

export function formatFileSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
