import type { ReactNode } from "react";

export function Padding({
  className = "w-full",
  children,
}: {
  className?: string;
  children?: ReactNode;
}) {
  return <div className={`${className} duration-200`}>{children}</div>;
}
