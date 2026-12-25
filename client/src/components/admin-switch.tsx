export function AdminSwitch({
  checked,
  onChange,
  ariaLabel,
  title,
  disabled = false,
  loading = false,
  size = "md",
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  ariaLabel?: string;
  title?: string;
  disabled?: boolean;
  loading?: boolean;
  size?: "sm" | "md";
}) {
  const isSmall = size === "sm";
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-busy={loading || undefined}
      aria-label={ariaLabel}
      title={title}
      disabled={disabled || loading}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex shrink-0 cursor-pointer items-center rounded-full transition-colors outline-none focus-visible:ring-2 focus-visible:ring-theme/50 disabled:cursor-not-allowed disabled:opacity-50 ${
        isSmall ? "h-4 w-7" : "h-5 w-9"
      } ${
        checked ? "bg-theme" : "bg-neutral-300 dark:bg-neutral-700"
      }`}
    >
      <span
        className={`inline-block rounded-full bg-white shadow-sm transition-transform duration-150 ${
          loading ? "animate-pulse" : ""
        } ${
          isSmall
            ? `h-3 w-3 ${checked ? "translate-x-[14px]" : "translate-x-[2px]"}`
            : `h-3.5 w-3.5 ${checked ? "translate-x-[18px]" : "translate-x-[3px]"}`
        }`}
      />
    </button>
  );
}
