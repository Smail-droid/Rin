export function Icon({
  name,
  label,
  className,
  onClick,
  hover = true,
}: {
  name: string;
  label: string;
  className?: string;
  onClick: () => void;
  hover?: boolean;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-hairline bg-elevated text-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme/40 ${hover ? "hover:bg-surface hover:border-theme/45 hover:text-theme" : ""} ${className ?? ""}`}
    >
      <i className={`${name} text-base leading-none`} aria-hidden="true"></i>
    </button>
  );
}
