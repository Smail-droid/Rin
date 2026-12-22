import type { ComponentPropsWithoutRef } from "react";

const EMOJI_TO_REMIX_ICON: Readonly<Record<string, string>> = {
  "🐾": "ri-user-smile-line",
  "🐱": "ri-user-smile-line",
  "🐶": "ri-user-smile-line",
  "⏳": "ri-time-line",
  "⌛": "ri-time-line",
  "⏰": "ri-time-line",
  "💭": "ri-chat-heart-line",
  "💬": "ri-chat-smile-2-line",
  "🫧": "ri-bubble-chart-line",
  "🌸": "ri-planet-line",
  "🌺": "ri-planet-line",
  "🌷": "ri-planet-line",
  "🔍": "ri-search-line",
  "🔎": "ri-search-2-line",
  "🎴": "ri-camera-lens-line",
  "📸": "ri-camera-3-line",
  "📷": "ri-camera-lens-line",
  "🖼️": "ri-image-2-line",
  "📝": "ri-book-open-line",
  "💻": "ri-terminal-box-line",
  "☕": "ri-cup-line",
  "🍵": "ri-cup-line",
  "🎨": "ri-palette-line",
  "✨": "ri-sparkling-2-line",
  "💡": "ri-lightbulb-line",
  "🎵": "ri-music-2-line",
  "📖": "ri-book-read-line",
  "📮": "ri-mail-send-line",
  "💌": "ri-heart-line",
  "🎯": "ri-focus-3-line",
  "🚀": "ri-rocket-line",
  "🌟": "ri-star-line",
  "👑": "ri-vip-crown-line",
  "🧭": "ri-compass-3-line",
  "📜": "ri-file-list-3-line",
};

const EMOJI_PATTERN = /[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/u;

export interface VectorIconProps extends Omit<ComponentPropsWithoutRef<"i">, "aria-hidden"> {
  name?: string | null;
  fallback?: string;
}

function resolveVectorIconClass(name: string | null | undefined, fallback: string): string {
  const iconStr = (name ?? "").trim();
  if (!iconStr) {
    return fallback;
  }

  if (iconStr.startsWith("ri-")) {
    return iconStr;
  }

  const mapped = EMOJI_TO_REMIX_ICON[iconStr];
  if (mapped) {
    return mapped;
  }

  if (EMOJI_PATTERN.test(iconStr)) {
    return fallback;
  }

  return fallback;
}

export function VectorIcon({
  name,
  fallback = "ri-sparkling-2-line",
  className = "",
  ...rest
}: VectorIconProps) {
  const iconClass = resolveVectorIconClass(name, fallback);
  const mergedClassName = className ? `${iconClass} ${className}`.trim() : iconClass;

  return <i {...rest} className={mergedClassName} aria-hidden="true" />;
}
