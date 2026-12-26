import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

export type SearchableSelectOption = {
  label: string;
  value: string;
};

type MenuPosition =
  | {
      openUpward: true;
      bottom: number;
      left: number;
      width: number;
      maxHeight: number;
    }
  | {
      openUpward: false;
      top: number;
      left: number;
      width: number;
      maxHeight: number;
    };

export function SearchableSelect({
  value,
  options,
  onChange,
  placeholder,
  searchPlaceholder,
  emptyLabel,
  customValueLabel,
  allowCustomValue = false,
  searchable = true,
  placement = "auto",
  className,
}: {
  value: string;
  options: SearchableSelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyLabel?: string;
  customValueLabel?: (value: string) => string;
  allowCustomValue?: boolean;
  searchable?: boolean;
  placement?: "auto" | "top" | "bottom";
  className?: string;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<MenuPosition | null>(null);
  const [query, setQuery] = useState("");

  const closeMenu = useCallback(() => {
    setIsOpen(false);
    setQuery("");
  }, []);

  const computeMenuPosition = useCallback((): MenuPosition | null => {
    if (!rootRef.current || typeof window === "undefined") {
      return null;
    }
    const rect = rootRef.current.getBoundingClientRect();
    const viewportHeight = window.innerHeight || 800;
    const viewportWidth = window.innerWidth || 1280;
    const gap = 8;
    const margin = 12;
    const spaceBelow = Math.max(0, viewportHeight - rect.bottom - margin);
    const spaceAbove = Math.max(0, rect.top - margin);

    const openUpward =
      placement === "top"
        ? true
        : placement === "bottom"
          ? false
          : spaceBelow < 280 && spaceAbove > spaceBelow;

    const availableSpace = openUpward ? spaceAbove : spaceBelow;
    const maxHeight = Math.max(96, Math.min(340, Math.max(0, availableSpace - gap)));
    const width = rect.width > 0 ? rect.width : 260;
    const left = Math.max(margin, Math.min(rect.left, viewportWidth - width - margin));

    if (openUpward) {
      return {
        openUpward: true,
        bottom: Math.max(margin, viewportHeight - rect.top + gap),
        left,
        width,
        maxHeight,
      };
    }

    return {
      openUpward: false,
      top: rect.bottom + gap,
      left,
      width,
      maxHeight,
    };
  }, [placement]);

  const handleToggle = () => {
    if (!isOpen) {
      setMenuPos(computeMenuPosition());
      setQuery("");
      setIsOpen(true);
    } else {
      closeMenu();
    }
  };

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const updatePosition = () => {
      if (rootRef.current && typeof window !== "undefined") {
        const rect = rootRef.current.getBoundingClientRect();
        const hasLayoutBox = rect.width > 0 || rect.height > 0;
        const viewportHeight = window.innerHeight || 800;
        if (hasLayoutBox && (rect.bottom < 0 || rect.top > viewportHeight)) {
          closeMenu();
          return;
        }
      }
      setMenuPos(computeMenuPosition());
    };

    function handlePointerDown(event: MouseEvent) {
      const target = event.target as Node;
      if (!rootRef.current?.contains(target) && !menuRef.current?.contains(target)) {
        closeMenu();
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.stopPropagation();
        closeMenu();
      }
    }

    function handleScroll(event: Event) {
      const target = event.target as Node | null;
      if (target && menuRef.current?.contains(target)) {
        return;
      }
      updatePosition();
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", handleScroll, true);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", handleScroll, true);
    };
  }, [isOpen, computeMenuPosition, closeMenu]);

  const normalizedQuery = query.trim().toLowerCase();
  const selectedOption = options.find((option) => option.value === value);
  const filteredOptions = useMemo(() => {
    if (!searchable || !normalizedQuery) {
      return options;
    }

    return options.filter((option) => {
      const haystacks = [option.label, option.value];
      return haystacks.some((candidate) => candidate.toLowerCase().includes(normalizedQuery));
    });
  }, [searchable, normalizedQuery, options]);

  const canUseCustomValue =
    searchable &&
    allowCustomValue &&
    query.trim().length > 0 &&
    !options.some(
      (option) =>
        option.value.toLowerCase() === normalizedQuery ||
        option.label.toLowerCase() === normalizedQuery,
    );

  const buttonLabel = selectedOption?.label ?? value ?? placeholder ?? "";
  const listMaxHeight = menuPos ? Math.max(80, menuPos.maxHeight - (searchable ? 62 : 16)) : 256;

  const menuContent =
    isOpen && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={menuRef}
            data-searchable-select-menu="true"
            role="listbox"
            style={
              menuPos
                ? {
                    position: "fixed",
                    left: `${menuPos.left}px`,
                    width: `${menuPos.width}px`,
                    ...(menuPos.openUpward
                      ? { bottom: `${menuPos.bottom}px` }
                      : { top: `${menuPos.top}px` }),
                  }
                : { position: "fixed", top: 0, left: 0, minWidth: "240px" }
            }
            className="z-[9999] rounded-xl border border-[rgb(var(--rin-hairline-rgb))] bg-[rgb(var(--rin-elevated-rgb,var(--rin-surface-rgb)))] p-2.5 shadow-2xl"
          >
            {searchable ? (
              <div className="relative">
                <input
                  ref={searchInputRef}
                  autoFocus
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                  }}
                  placeholder={searchPlaceholder || placeholder}
                  className="w-full rounded-lg border border-hairline bg-[rgb(var(--rin-surface-rgb))] py-2 pl-3 pr-8 text-sm t-primary outline-none ring-0 placeholder:text-ink-muted/70 focus:border-theme"
                />
                {query ? (
                  <button
                    type="button"
                    aria-label="清空搜索"
                    onClick={() => {
                      setQuery("");
                      searchInputRef.current?.focus();
                    }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 flex h-5 w-5 items-center justify-center rounded-full text-ink-muted hover:bg-black/5 hover:text-ink dark:hover:bg-white/10 cursor-pointer"
                  >
                    <i className="ri-close-line text-sm" />
                  </button>
                ) : null}
              </div>
            ) : null}

            <div
              style={{ maxHeight: `${listMaxHeight}px` }}
              className={`${searchable ? "mt-2" : ""} overflow-y-auto overscroll-contain space-y-0.5`}
            >
              {filteredOptions.length === 0 && !canUseCustomValue ? (
                <p className="px-3 py-2 text-sm text-ink-muted">
                  {emptyLabel || "No results"}
                </p>
              ) : null}

              {filteredOptions.map((option) => {
                const selected = option.value === value;
                const showSecondaryValue = option.value !== option.label;
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    data-searchable-select-option="true"
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors cursor-pointer ${
                      selected
                        ? "bg-theme/10 text-theme font-semibold"
                        : "t-primary hover:bg-black/[0.04] dark:hover:bg-white/[0.06]"
                    }`}
                    onClick={() => {
                      onChange(option.value);
                      closeMenu();
                    }}
                  >
                    <span className="truncate">{option.label}</span>
                    {showSecondaryValue ? (
                      <span className="ml-2 shrink-0 text-xs text-ink-muted">{option.value}</span>
                    ) : selected ? (
                      <i className="ri-check-line shrink-0 text-sm text-theme" />
                    ) : null}
                  </button>
                );
              })}

              {canUseCustomValue ? (
                <button
                  type="button"
                  data-searchable-select-custom="true"
                  className="mt-1 flex w-full items-center justify-between rounded-lg border border-dashed border-hairline px-3 py-2 text-left text-sm t-primary transition-colors hover:bg-black/[0.04] dark:hover:bg-white/[0.06] cursor-pointer"
                  onClick={() => {
                    const nextValue = query.trim();
                    onChange(nextValue);
                    closeMenu();
                  }}
                >
                  <span className="truncate">
                    {customValueLabel ? customValueLabel(query.trim()) : query.trim()}
                  </span>
                  <span className="ml-3 shrink-0 text-xs uppercase tracking-wider text-ink-muted">
                    Custom
                  </span>
                </button>
              ) : null}
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <div ref={rootRef} className={`relative w-full min-w-0 sm:min-w-[15rem] ${className ?? ""}`}>
      <button
        type="button"
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        className="flex w-full items-center justify-between gap-3 rounded-xl border border-black/10 bg-w px-4 py-3 text-left text-sm t-primary transition-colors hover:border-black/20 focus:outline-none focus:ring-2 focus:ring-theme/20 dark:border-white/10 dark:hover:border-white/20 cursor-pointer"
        onClick={handleToggle}
      >
        <span className={`min-w-0 truncate ${buttonLabel ? "t-primary" : "text-neutral-400 dark:text-neutral-500"}`}>
          {buttonLabel || placeholder}
        </span>
        <i className={`ri-arrow-down-s-line text-lg text-neutral-500 transition-transform dark:text-neutral-400 ${isOpen ? "rotate-180" : ""}`} />
      </button>

      {menuContent}
    </div>
  );
}
