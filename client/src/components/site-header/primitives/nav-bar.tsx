import { useTranslation } from "react-i18next";
import { Link, useLocation } from "wouter";
import { useSiteConfig } from "../../../hooks/useSiteConfig";

// 不规则手账微倾角阶梯 (让纯文字自然排布在网页上，富有生机灵气，拒绝呆板机械)
const ORGANIC_TILTS = [
  "rotate-[-1.2deg]",
  "rotate-[1.4deg]",
  "rotate-[-0.8deg]",
  "rotate-[1.1deg]",
  "rotate-[-1deg]",
  "rotate-[0.7deg]",
  "rotate-[-0.5deg]",
];

export function NavBar({
  menu,
  onClick,
  itemClassName = "",
  mobile = false,
}: {
  menu: boolean;
  onClick?: () => void;
  itemClassName?: string;
  mobile?: boolean;
}) {
  const [location] = useLocation();
  const { t } = useTranslation();
  const siteConfig = useSiteConfig();

  return (
    <>
      <NavItem
        menu={menu}
        mobile={mobile}
        onClick={onClick}
        itemClassName={itemClassName}
        title={t("article.title")}
        selected={location === "/" || location.startsWith("/feed")}
        href="/"
        tiltIndex={0}
      />
      <NavItem
        menu={menu}
        mobile={mobile}
        onClick={onClick}
        itemClassName={itemClassName}
        title={t("timeline")}
        selected={location === "/timeline"}
        href="/timeline"
        tiltIndex={1}
      />
      <NavItem
        menu={menu}
        mobile={mobile}
        onClick={onClick}
        itemClassName={itemClassName}
        title={t("moments.title")}
        selected={location === "/moments"}
        href="/moments"
        tiltIndex={2}
      />
      <NavItem
        menu={menu}
        mobile={mobile}
        onClick={onClick}
        itemClassName={itemClassName}
        title={t("hashtags")}
        selected={location === "/hashtags"}
        href="/hashtags"
        tiltIndex={3}
      />
      <NavItem
        menu={menu}
        mobile={mobile}
        onClick={onClick}
        itemClassName={itemClassName}
        title={t("friends.title")}
        selected={location === "/friends"}
        href="/friends"
        tiltIndex={4}
      />
      <NavItem
        menu={menu}
        mobile={mobile}
        onClick={onClick}
        itemClassName={itemClassName}
        title={t("about.title")}
        selected={location === "/about"}
        href="/about"
        tiltIndex={5}
      />
      {siteConfig.openlistShowInNav && Boolean(siteConfig.openlistWorkerUrl) && (
        <a
          href={siteConfig.openlistWorkerUrl}
          target="_blank"
          rel="noreferrer"
          className={`${
            menu
              ? "flex items-center w-full px-4 py-2.5 text-sm font-medium rounded-xl transition-colors text-[rgb(var(--rin-ink-rgb))] hover:bg-[rgb(var(--rin-ink-rgb)/0.04)]"
              : mobile
              ? "inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap shrink-0 transition-colors select-none text-[rgb(var(--rin-ink-muted-rgb))] hover:text-[rgb(var(--rin-ink-rgb))] bg-[rgb(var(--rin-surface-rgb))] border border-[rgb(var(--rin-hairline-rgb))]"
              : "inline-flex items-center gap-1 cursor-pointer text-sm font-medium whitespace-nowrap shrink-0 transition-colors duration-150 text-[rgb(var(--rin-ink-muted-rgb))] hover:text-[rgb(var(--rin-ink-rgb))] px-2 py-1 select-none"
          } ${itemClassName}`}
          onClick={onClick}
        >
          <span>{siteConfig.openlistNavTitle || t("openlist_nav_title", { defaultValue: "资源列表" })}</span>
          <i className="ri-external-link-line text-xs opacity-60" />
        </a>
      )}
    </>
  );
}

function NavItem({
  menu,
  mobile = false,
  title,
  selected,
  href,
  when = true,
  onClick,
  itemClassName = "",
  tiltIndex = 0,
}: {
  title: string;
  selected: boolean;
  href: string;
  menu?: boolean;
  mobile?: boolean;
  when?: boolean;
  onClick?: () => void;
  itemClassName?: string;
  tiltIndex?: number;
}) {
  const siteConfig = useSiteConfig();
  const tilt = !menu && !mobile && siteConfig.headerNavOrganicTilt ? ORGANIC_TILTS[tiltIndex % ORGANIC_TILTS.length] : "";
  const navFontSize = siteConfig.headerNavFontSize || 15;

  let baseClass = "";
  if (menu) {
    baseClass = `flex items-center w-full px-4 py-2.5 text-sm font-medium rounded-xl transition-colors ${
      selected
        ? "text-theme font-semibold bg-theme/10"
        : "text-[rgb(var(--rin-ink-rgb))] hover:bg-[rgb(var(--rin-ink-rgb)/0.04)]"
    }`;
  } else if (mobile) {
    baseClass = `inline-flex items-center justify-center px-3 py-1 rounded-full text-xs whitespace-nowrap shrink-0 transition-colors select-none ${
      selected
        ? "text-theme font-semibold bg-theme/12 border border-theme/30"
        : "font-medium text-[rgb(var(--rin-ink-muted-rgb))] hover:text-[rgb(var(--rin-ink-rgb))] bg-[rgb(var(--rin-surface-rgb))] border border-[rgb(var(--rin-hairline-rgb))]"
    }`;
  } else {
    baseClass = `relative inline-flex items-center cursor-pointer whitespace-nowrap shrink-0 transition-colors duration-150 select-none ${tilt} ${
      selected
        ? "text-[rgb(var(--rin-ink-rgb))] font-semibold after:content-[''] after:absolute after:left-2 after:right-2 after:bottom-0 after:h-[1.5px] after:bg-theme after:rounded-full"
        : "font-medium text-[rgb(var(--rin-ink-muted-rgb))] hover:text-[rgb(var(--rin-ink-rgb))]"
    } px-2 py-1`;
  }

  return when ? (
    <Link
      href={href}
      style={!menu && !mobile ? { fontSize: `${navFontSize}px` } : undefined}
      className={`${baseClass} ${itemClassName}`}
      state={{ animate: true }}
      onClick={onClick}
    >
      <span>{title}</span>
    </Link>
  ) : null;
}
