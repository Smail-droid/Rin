import type { ReactNode } from "react";

export interface SegmentedTabItem<T extends string> {
  id: T;
  label: string;
  icon?: string;
  title?: string;
  badge?: ReactNode;
}

export interface SegmentedTabsProps<T extends string> {
  items: ReadonlyArray<SegmentedTabItem<T>>;
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  className?: string;
  tone?: "surface" | "theme";
  size?: "sm" | "md";
}

/**
 * Shared macOS-style linked segmented switch used across gallery toolbars.
 */
export function SegmentedTabs<T extends string>({
  items,
  value,
  onChange,
  ariaLabel,
  className = "",
  tone = "surface",
  size = "sm",
}: SegmentedTabsProps<T>) {
  const paddingClass = size === "md" ? "px-3 py-1" : "px-2.5 py-1";

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={`inline-flex items-center rounded-lg border border-hairline/70 bg-ink/[0.05] p-0.5 text-xs overflow-x-auto scrollbar-none shrink-0 ${className}`.trim()}
    >
      {items.map((item) => {
        const active = value === item.id;
        const activeClass =
          tone === "theme"
            ? "bg-theme text-white font-semibold shadow-sm"
            : "bg-surface text-ink font-semibold shadow-sm ring-1 ring-hairline/60";
        return (
          <button
            key={item.id}
            type="button"
            aria-pressed={active}
            title={item.title || item.label}
            onClick={() => onChange(item.id)}
            className={`inline-flex items-center gap-1 rounded-md ${paddingClass} text-xs transition-all cursor-pointer select-none whitespace-nowrap shrink-0 ${
              active ? activeClass : "font-medium text-ink-muted hover:text-ink"
            }`}
          >
            {item.icon ? <i className={`${item.icon} text-xs shrink-0`} aria-hidden="true" /> : null}
            <span>{item.label}</span>
            {item.badge}
          </button>
        );
      })}
    </div>
  );
}
