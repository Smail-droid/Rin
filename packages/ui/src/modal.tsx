import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";

function joinClasses(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}

/** Retained as a no-op compatibility helper after migrating away from react-modal. */
export function configureModalAppElement(_selector: string) {}

export function Modal({
  children,
  isOpen,
  onRequestClose,
  contentLabel,
  size = "md",
  position = "center",
  panelClassName,
  shouldCloseOnOverlayClick = true,
  shouldCloseOnEsc = true,
}: {
  children: ReactNode;
  isOpen: boolean;
  onRequestClose?: () => void;
  contentLabel: string;
  size?: "sm" | "md" | "lg";
  position?: "center" | "top";
  panelClassName?: string;
  shouldCloseOnOverlayClick?: boolean;
  shouldCloseOnEsc?: boolean;
}) {
  useEffect(() => {
    if (!isOpen || !shouldCloseOnEsc || typeof document === "undefined") {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onRequestClose?.();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, shouldCloseOnEsc, onRequestClose]);

  useEffect(() => {
    if (!isOpen || typeof document === "undefined") {
      return;
    }
    const body = document.body;
    const prevOverflow = body.style.overflow;
    body.style.overflow = "hidden";
    return () => {
      body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  if (!isOpen || typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <div
      data-rin-modal-overlay="true"
      onMouseDown={(event) => {
        if (shouldCloseOnOverlayClick && event.target === event.currentTarget) {
          onRequestClose?.();
        }
      }}
      className={joinClasses(
        "rin-modal-overlay rin-modal-overlay--after-open",
        position === "top" && "rin-modal-overlay--top",
      )}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={contentLabel}
        className={joinClasses(
          "rin-modal-content rin-modal-content--after-open",
          `rin-modal-content--${size}`,
        )}
      >
        <div className={joinClasses("rin-modal-surface", panelClassName)}>{children}</div>
      </div>
    </div>,
    document.body,
  );
}
