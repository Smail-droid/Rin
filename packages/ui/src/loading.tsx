import type { ReactNode } from "react";

export function Spinner({
  size = "1.25em",
  label = "Loading",
  className = "text-theme",
}: {
  size?: string;
  label?: string;
  className?: string;
}) {
  return (
    <span
      role="status"
      aria-label={label}
      style={{ width: size, height: size }}
      className={`inline-flex shrink-0 items-center justify-center ${className}`}
    >
      <span
        aria-hidden="true"
        className="h-full w-full animate-spin rounded-full border-2 border-current border-t-transparent"
      />
    </span>
  );
}

export function Waiting({
  for: wait,
  children,
}: {
  for?: unknown;
  children?: ReactNode;
}) {
  return !wait ? (
    <div className="w-full h-96 flex flex-col justify-center items-center mb-8 ani-show-fast text-theme">
      <Spinner size="1.85rem" label="Loading content" />
    </div>
  ) : (
    <>{children}</>
  );
}
