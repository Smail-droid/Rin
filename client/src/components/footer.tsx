import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'wouter';
import { ClientConfigContext } from '../state/config';
import { Helmet } from "react-helmet";
import { useSiteConfig } from "../hooks/useSiteConfig";
import { useTranslation } from "react-i18next";
import { buildLoginPath, HIDDEN_LOGIN_REDIRECT } from "../utils/auth-redirect";
import { safeHttpUrl } from "../utils/url";

const ALLOWED_FOOTER_TAGS = new Set(["A", "SPAN", "P", "BR", "SMALL", "STRONG", "EM", "DIV", "B", "I"]);
const SAFE_CLASS_TOKEN_RE = /^[a-zA-Z0-9_:\-/[\].%]+$/;
const DOM_ELEMENT_NODE = 1;
const DOM_TEXT_NODE = 3;

function sanitizeClassAttr(rawClass: string): string {
    return rawClass
        .split(/\s+/)
        .map((token) => token.trim())
        .filter((token) => token.length > 0 && SAFE_CLASS_TOKEN_RE.test(token))
        .join(" ");
}

export function sanitizeFooterFragment(html: string): DocumentFragment {
    const template = document.createElement('template');
    template.innerHTML = html;

    const cleanNode = (node: Node): Node | null => {
        if (node.nodeType === DOM_TEXT_NODE) {
            return document.createTextNode(node.textContent || "");
        }
        if (node.nodeType !== DOM_ELEMENT_NODE) {
            return null;
        }
        const el = node as HTMLElement;
        const tag = el.tagName.toUpperCase();
        if (tag === "SCRIPT" || tag === "STYLE" || tag === "IFRAME" || tag === "OBJECT" || tag === "EMBED") {
            return null;
        }
        if (!ALLOWED_FOOTER_TAGS.has(tag)) {
            const frag = document.createDocumentFragment();
            el.childNodes.forEach((child) => {
                const cleaned = cleanNode(child);
                if (cleaned) frag.appendChild(cleaned);
            });
            return frag;
        }
        const safeEl = document.createElement(tag.toLowerCase());
        if (tag === "A") {
            const safeHref = safeHttpUrl(el.getAttribute("href") || "");
            if (safeHref) {
                safeEl.setAttribute("href", safeHref);
                safeEl.setAttribute("target", "_blank");
                safeEl.setAttribute("rel", "noopener noreferrer");
            }
        }
        const cls = el.getAttribute("class");
        if (cls) {
            const safeCls = sanitizeClassAttr(cls);
            if (safeCls) {
                safeEl.setAttribute("class", safeCls);
            }
        }
        el.childNodes.forEach((child) => {
            const cleaned = cleanNode(child);
            if (cleaned) safeEl.appendChild(cleaned);
        });
        return safeEl;
    };

    const output = document.createDocumentFragment();
    template.content.childNodes.forEach((child) => {
        const cleaned = cleanNode(child);
        if (cleaned) output.appendChild(cleaned);
    });
    return output;
}

function Footer() {
    const { t } = useTranslation();
    const [, setLocation] = useLocation();
    const siteConfig = useSiteConfig();

    const config = useContext(ClientConfigContext);
    const footerHtml = config.get<string>('footer');
    const footerHtmlRef = useRef<HTMLDivElement | null>(null);
    const loginEnabled = config.getBoolean('login.enabled');
    const [doubleClickTimes, setDoubleClickTimes] = useState(0);
    const [rssOpen, setRssOpen] = useState(false);
    const rssTriggerRef = useRef<HTMLButtonElement | null>(null);
    const rssPopoverRef = useRef<HTMLDivElement | null>(null);
    const [rssPosition, setRssPosition] = useState<{
        left: number;
        top?: number;
        bottom?: number;
        placement: "top" | "bottom";
    }>({ left: 0, bottom: 0, placement: "top" });

    const byText = config.get<string>("footer.by_text") || "80hou";
    const byUrl = safeHttpUrl(config.get<string>("footer.by_url") || "https://www.nodeseek.com/space/39375#/general") || "https://www.nodeseek.com/space/39375#/general";

    const updateRssPopoverPosition = useCallback(() => {
        if (!rssTriggerRef.current || typeof window === "undefined") return;
        const rect = rssTriggerRef.current.getBoundingClientRect();
        const popoverHalfWidth = 96;
        const viewportMargin = 12;
        const rawCenterX = rect.left + rect.width / 2;
        const minCenterX = popoverHalfWidth + viewportMargin;
        const maxCenterX = Math.max(minCenterX, window.innerWidth - popoverHalfWidth - viewportMargin);
        const left = Math.min(Math.max(rawCenterX, minCenterX), maxCenterX);
        const openBelow = rect.top < 110 && window.innerHeight - rect.bottom >= 96;

        if (openBelow) {
            setRssPosition({
                left,
                top: Math.max(viewportMargin, rect.bottom + 8),
                placement: "bottom",
            });
        } else {
            setRssPosition({
                left,
                bottom: Math.max(viewportMargin, window.innerHeight - rect.top + 8),
                placement: "top",
            });
        }
    }, []);

    useEffect(() => {
        const container = footerHtmlRef.current;
        if (!container) return;
        container.replaceChildren();
        if (!footerHtml) return;
        container.appendChild(sanitizeFooterFragment(footerHtml));
    }, [footerHtml]);

    useEffect(() => {
        if (!rssOpen || typeof document === "undefined" || typeof window === "undefined") return;
        updateRssPopoverPosition();

        const onPointerDown = (e: MouseEvent) => {
            const target = e.target as Node;
            const clickedTrigger = rssTriggerRef.current?.contains(target) ?? false;
            const clickedPopover = rssPopoverRef.current?.contains(target) ?? false;
            if (!clickedTrigger && !clickedPopover) {
                setRssOpen(false);
            }
        };
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") setRssOpen(false);
        };
        const onReposition = () => updateRssPopoverPosition();

        document.addEventListener("mousedown", onPointerDown);
        document.addEventListener("keydown", onKeyDown);
        window.addEventListener("resize", onReposition);
        window.addEventListener("scroll", onReposition, true);
        return () => {
            document.removeEventListener("mousedown", onPointerDown);
            document.removeEventListener("keydown", onKeyDown);
            window.removeEventListener("resize", onReposition);
            window.removeEventListener("scroll", onReposition, true);
        };
    }, [rssOpen, updateRssPopoverPosition]);

    const rssPopoverPortal =
        rssOpen && typeof document !== "undefined"
            ? createPortal(
                  <div
                      ref={rssPopoverRef}
                      id="footer-rss-popover"
                      role="dialog"
                      aria-label={t('footer.rss')}
                      data-placement={rssPosition.placement}
                      style={{
                          left: `${rssPosition.left}px`,
                          top: rssPosition.top !== undefined ? `${rssPosition.top}px` : undefined,
                          bottom: rssPosition.bottom !== undefined ? `${rssPosition.bottom}px` : undefined,
                      }}
                      className="fixed -translate-x-1/2 z-[9999] min-w-[184px] max-w-[calc(100vw-24px)] border border-hairline bg-elevated/95 backdrop-blur-xl text-ink-muted rounded-xl p-3.5 shadow-[0_18px_48px_rgba(0,0,0,0.22)] text-center ani-show-fast"
                  >
                      <p className="font-bold text-ink text-xs mb-1.5">
                          {t('footer.rss')}
                      </p>
                      <p className="text-xs text-ink-muted whitespace-nowrap">
                          <a href="/rss.xml" className="hover:text-theme transition-colors">
                              RSS
                          </a> <Spliter />
                          <a href="/atom.xml" className="hover:text-theme transition-colors">
                              Atom
                          </a> <Spliter />
                          <a href="/rss.json" className="hover:text-theme transition-colors">
                              JSON
                          </a>
                      </p>
                      <p className="mt-1.5 text-xs text-ink-muted/80">
                          供 RSS 阅读器订阅使用
                      </p>
                  </div>,
                  document.body
              )
            : null;

    return (
        <footer className="w-full flex flex-col items-center justify-center pt-2 pb-6 text-center select-none">
            <Helmet>
                <link rel="alternate" type="application/rss+xml" title={siteConfig.name} href="/rss.xml" />
                <link rel="alternate" type="application/atom+xml" title={siteConfig.name} href="/atom.xml" />
                <link rel="alternate" type="application/json" title={siteConfig.name} href="/rss.json" />
            </Helmet>
            <div className="flex flex-col mb-4 space-y-2 justify-center items-center text-ink ani-show">
                <div ref={footerHtmlRef} className="text-xs text-ink-muted link-line" />
                <p className='text-xs text-ink-muted font-normal link-line'>
                    <span onDoubleClick={() => {
                        if (doubleClickTimes >= 2) {
                            setDoubleClickTimes(0);
                            if (!loginEnabled) {
                                setLocation(buildLoginPath(HIDDEN_LOGIN_REDIRECT));
                            }
                        } else {
                            setDoubleClickTimes(doubleClickTimes + 1);
                        }
                    }}>
                        © {new Date().getFullYear()} Powered by <a className='hover:underline text-theme font-medium' href={byUrl} target="_blank" rel="noopener noreferrer">{byText}</a>
                    </span>
                    {config.getBoolean('rss') && <>
                        <Spliter />
                        <span className="relative inline-flex items-center">
                            <button
                                ref={rssTriggerRef}
                                className="hover:underline text-ink-muted hover:text-ink transition-colors cursor-pointer"
                                type="button"
                                aria-expanded={rssOpen}
                                aria-controls="footer-rss-popover"
                                onClick={() => setRssOpen((prev) => !prev)}
                            >
                                RSS
                            </button>
                            {rssPopoverPortal}
                        </span>
                    </>}
                </p>
            </div>
        </footer>
    );
}

function Spliter() {
    return (
        <span className='px-1'>
            |
        </span>
    );
}

export default Footer;
