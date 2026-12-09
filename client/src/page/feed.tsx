import type { Feed } from "@rin/api";
import { Suspense, lazy, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Helmet } from "react-helmet";
import { useTranslation } from "react-i18next";
import { Link, useLocation } from "wouter";
import { useAlert, useConfirm } from "../components/dialog";
import { HashTag, ActionTag, ArticleTagBar } from "../components/hashtag";
import { ImageWithFallback } from "../components/image-with-fallback";
import { Waiting } from "../components/loading";
import { Markdown } from "../components/markdown";
import { GALLERY_CONTAINER_CLASS, PageHeader } from "../components/page-header";
import { client } from "../app/runtime";
import { ClientConfigContext } from "../state/config";
import { ProfileContext } from "../state/profile";
import { useSiteConfig } from "../hooks/useSiteConfig";
import { siteName } from "../utils/constants";
import { timeago } from "../utils/timeago";
import { Button } from "../components/button";
import { Tips } from "../components/tips";
import { renderMermaidElements } from "../utils/render-mermaid";
import { AdjacentSection } from "../components/adjacent_feed.tsx";
import { stripImageUrlMetadata } from "../utils/image-upload";
import { normalizeBlobUrl } from "../utils/url";
import { GalleryComments } from "../components/gallery-comments";
import { emitToast } from "../utils/toast";
import { Modal } from "@rin/ui";

const ArticleAccessModal = lazy(() =>
  import("../components/article-access-modal").then((m) => ({ default: m.ArticleAccessModal }))
);

function extractFirstMarkdownImageUrl(content: string) {
  const match = /!\[.*?\]\((\S+?)(?:\s+"[^"]*")?\)/.exec(content);
  if (!match) {
    return undefined;
  }

  return stripImageUrlMetadata(match[1]);
}

function normalizeImageCompareKey(rawUrl?: string): string {
  const clean = stripImageUrlMetadata(rawUrl);
  if (!clean) return "";
  const normalized = normalizeBlobUrl(clean) || clean;
  const blobIdx = normalized.indexOf("/api/blob/");
  return blobIdx !== -1 ? normalized.slice(blobIdx) : normalized;
}

function stripLeadingDuplicateImage(content: string, coverImage?: string): string {
  if (!content || !coverImage) return content;
  const coverKey = normalizeImageCompareKey(coverImage);
  if (!coverKey) return content;

  const trimmed = content.trimStart();
  const leadingMdImage = /^!{1,2}\[[^\]]*\]\((\S+?)(?:\s+"[^"]*")?\)[ \t]*(?:\r?\n)*/.exec(trimmed);
  if (leadingMdImage) {
    const firstKey = normalizeImageCompareKey(leadingMdImage[1]);
    if (firstKey === coverKey) {
      return trimmed.slice(leadingMdImage[0].length);
    }
  }
  return content;
}

export function FeedPage({ id, TOC, clean }: { id: string, TOC: () => JSX.Element, clean: (id: string) => void }) {
  const isAboutPage = id === "about";
  const { t } = useTranslation();
  const siteConfig = useSiteConfig();
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedMarkdown, setCopiedMarkdown] = useState(false);
  const [isShareMenuOpen, setIsShareMenuOpen] = useState(false);

  // 就地极简文章快速编辑状态 (无需跳回后台，零额外重型分包开销)
  const [isQuickEditOpen, setIsQuickEditOpen] = useState(false);
  const [isAccessModalOpen, setIsAccessModalOpen] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editContent, setEditContent] = useState("");
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // PC 端右侧目录下方推荐标签
  const [recommendedTags, setRecommendedTags] = useState<{ id: number; name: string }[]>([]);

  useEffect(() => {
    client.tag.list().then(({ data }) => {
      if (data && Array.isArray(data)) {
        const shuffled = [...data].sort(() => 0.5 - Math.random());
        setRecommendedTags(shuffled.slice(0, 8));
      }
    }).catch(() => {});
  }, []);

  const openQuickEdit = () => {
    if (!feed) return;
    setEditTitle(feed.title || "");
    setEditContent(feed.content || "");
    setIsQuickEditOpen(true);
  };

  const handleSaveQuickEdit = async () => {
    if (!feed) return;
    setIsSavingEdit(true);
    try {
      const { error } = await client.feed.update(feed.id, {
        title: editTitle,
        content: editContent,
        listed: true,
      });
      if (error) {
        showAlert(typeof error === "string" ? error : (error.value as string));
      } else {
        setFeed({
          ...feed,
          title: editTitle,
          content: editContent,
        });
        setIsQuickEditOpen(false);
        emitToast(t("update.success"), "success");
      }
    } catch (e: any) {
      showAlert(e.message || "更新失败");
    } finally {
      setIsSavingEdit(false);
    }
  };
  const shareMenuRef = useRef<HTMLDivElement>(null);

  // 切换文章（上一篇/下一篇）时立即滚回顶部，解决停留在文末问题
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [id]);

  // 点击空白处收起分享菜单
  useEffect(() => {
    if (!isShareMenuOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (shareMenuRef.current && !shareMenuRef.current.contains(e.target as Node)) {
        setIsShareMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [isShareMenuOpen]);

  const handleCopyLink = () => {
    void navigator.clipboard.writeText(window.location.href);
    setCopiedLink(true);
    emitToast("文章链接已复制到剪贴板", "success");
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleCopyMarkdown = (title: string) => {
    const md = `[${title}](${window.location.href})`;
    void navigator.clipboard.writeText(md);
    setCopiedMarkdown(true);
    emitToast("Markdown 引用已复制到剪贴板", "success");
    setTimeout(() => setCopiedMarkdown(false), 2000);
  };
  const profile = useContext(ProfileContext);
  const [feed, setFeed] = useState<Feed>();
  const [error, setError] = useState<string>();
  const [headImage, setHeadImage] = useState<string>();
  const ref = useRef("");
  const [, setLocation] = useLocation();
  const { showAlert, AlertUI } = useAlert();
  const { showConfirm, ConfirmUI } = useConfirm();
  const [top, setTop] = useState<number>(0);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);
  const [adjacentData, setAdjacentData] = useState<any>(null);
  const [unlockPassword, setUnlockPassword] = useState("");
  const [isUnlocking, setIsUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState("");

  useEffect(() => {
    if (id && id !== "about") {
      client.feed.adjacent(id).then(({ data }) => {
        if (data && typeof data !== "string") setAdjacentData(data);
      }).catch(() => {});
    }
  }, [id]);
  const config = useContext(ClientConfigContext);
  const counterEnabled = config.getBoolean('counter.enabled');
  const aiSummaryEnabled = config.get('ai_summary.enabled') === true || config.get('ai_summary.enabled') === 'true';
  const hasAISummary = Boolean(aiSummaryEnabled && feed?.ai_summary?.trim());
  const showAISummaryState = Boolean(aiSummaryEnabled && (feed?.ai_summary_status === "pending" || feed?.ai_summary_status === "processing" || feed?.ai_summary_status === "failed"));
  const hashtags = Array.isArray(feed?.hashtags) ? feed.hashtags : [];

  const wordCount = useMemo(() => {
    return feed?.content?.replace(/\s+/g, "").length || 0;
  }, [feed?.content]);
  const readingMinutes = Math.max(1, Math.ceil(wordCount / 400));

  function deleteFeed() {
    // Confirm
    showConfirm(
      t("article.delete.title"),
      t("article.delete.confirm"),
      () => {
        if (!feed) return;
        client.feed
          .delete(feed.id)
          .then(({ error }) => {
            if (error) {
              showAlert(error.value as string);
            } else {
              emitToast(t("delete.success"), "success");
              setLocation("/");
            }
          });
      })
  }
  function topFeed() {
    const isUnTop = !(top > 0)
    const topNew = isUnTop ? 1 : 0;
    // Confirm
    showConfirm(
      isUnTop ? t("article.top.title") : t("article.untop.title"),
      isUnTop ? t("article.top.confirm") : t("article.untop.confirm"),
      () => {
        if (!feed) return;
        client.feed
          .setTop(feed.id, topNew)
          .then(({ error }) => {
            if (error) {
              showAlert(error.value as string);
            } else {
              emitToast(isUnTop ? t("article.top.success") : t("article.untop.success"), "success");
              setTop(topNew);
            }
          });
      })
  }
  useEffect(() => {
    if (ref.current == id) return;
    setFeed(undefined);
    setError(undefined);
    setHeadImage(undefined);
    client.feed
      .get(id)
      .then(({ data, error }) => {
        if (error) {
          setError(error.value as string);
        } else if (data && typeof data !== "string") {
          setTimeout(() => {
            setFeed(data as any);
            setTop(data.top || 0);
            const headImageUrl = extractFirstMarkdownImageUrl(data.content);
            if (headImageUrl) {
              setHeadImage(headImageUrl);
            }
            clean(id);
          }, 0);
        }
      });
    ref.current = id;
  }, [id]);
  useEffect(() => {
    void renderMermaidElements();
  }, [feed]);

  return (
    <Waiting for={feed || error}>
      {feed && (
        <Helmet>
          <title>{`${feed.title ?? "Unnamed"} - ${siteConfig.name}`}</title>
          <meta property="og:site_name" content={siteName} />
          <meta property="og:title" content={feed.title ?? ""} />
          <meta property="og:image" content={headImage ?? siteConfig.avatar} />
          <meta property="og:type" content="article" />
          <meta property="og:url" content={document.URL} />
          <meta
            name="og:description"
            content={
              feed.content.length > 200
                ? feed.content.substring(0, 200)
                : feed.content
            }
          />
          <meta name="author" content={feed.user.username} />
          <meta
            name="keywords"
            content={hashtags.map(({ name }) => name).join(", ")}
          />
          <meta
            name="description"
            content={
              feed.content.length > 200
                ? feed.content.substring(0, 200)
                : feed.content
            }
          />
        </Helmet>
      )}

      <div className="w-full flex flex-row justify-center ani-show">
        {error && (
          <>
            <div className="flex flex-col wauto rounded-2xl bg-w m-2 p-6 items-center justify-center space-y-2">
              <h1 className="text-xl font-bold t-primary">{error}</h1>
              {error === "Not found" && id === "about" && (
                <Tips value={t("about.notfound")} />
              )}
              <Button
                title={t("index.back")}
                onClick={() => (window.location.href = "/")}
              />
            </div>
          </>
        )}
        {feed && !error && (
          <div className={`${GALLERY_CONTAINER_CLASS} py-6 sm:py-8 flex flex-col lg:flex-row items-start gap-8`}>
            <main className="flex-1 min-w-0 w-full">
              {isAboutPage ? (
                <PageHeader
                  eyebrow="ABOUT"
                  title={feed.title || t("about.title")}
                  subtitle={siteConfig.description}
                  avatar={siteConfig.avatar}
                  mode={siteConfig.pageHeaderMode === "hidden" ? "clean" : siteConfig.pageHeaderMode}
                  titleFont={siteConfig.themeTitleFont as any}
                  titleEffect={siteConfig.themeTitleEffect}
                  bannerUrl={siteConfig.pageHeaderBannerUrl}
                  actions={
                    profile?.permission ? (
                      <button
                        type="button"
                        onClick={openQuickEdit}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[rgb(var(--rin-hairline-rgb))] bg-[rgb(var(--rin-surface-rgb))] px-3.5 py-1.5 text-xs font-medium text-[rgb(var(--rin-ink-rgb))] hover:border-theme hover:text-theme transition-colors cursor-pointer"
                      >
                        <i className="ri-edit-2-line" />
                        <span>编辑关于页</span>
                      </button>
                    ) : undefined
                  }
                />
              ) : null}

              <article
                className="rounded-2xl bg-[rgb(var(--rin-surface-rgb))] px-4 py-6 sm:px-8 sm:py-8 border border-[rgb(var(--rin-hairline-rgb))] overflow-hidden"
                aria-label={feed.title ?? "Unnamed"}
              >
                {/* 清透画幅展框：原比例无裁切呈现，点击灯箱放大，无模糊重影与撞击弹幕 */}
                {(() => {
                  const coverImage = (feed as any).avatar || (feed.content ? extractFirstMarkdownImageUrl(feed.content) : undefined);
                  if (!coverImage || isAboutPage) return null;
                  return (
                    <div
                      onClick={() => setLightboxImage(coverImage)}
                      className="mb-6 rounded-xl overflow-hidden border border-[rgb(var(--rin-hairline-rgb))] bg-[rgb(var(--rin-canvas-rgb))] flex items-center justify-center p-2 cursor-zoom-in group select-none"
                    >
                      <img
                        src={coverImage}
                        alt={feed.title || "Cover"}
                        className="max-h-[420px] w-auto max-w-full object-contain rounded-lg transition-transform duration-500 group-hover:scale-[1.01]"
                        loading="lazy"
                      />
                    </div>
                  );
                })()}

                {!isAboutPage ? (
                  <div className="flex flex-col gap-3 mb-6">
                    <h1 className="rin-page-title text-2xl sm:text-3xl font-bold text-[rgb(var(--rin-ink-rgb))] [overflow-wrap:anywhere] leading-snug">
                      {feed.title}
                    </h1>
                    <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-[rgb(var(--rin-hairline-rgb)/0.7)]">
                      <div className="flex flex-wrap items-center gap-2 sm:gap-3 text-xs text-[rgb(var(--rin-ink-muted-rgb))]">
                        <span className="font-mono">#{feed.id}</span>
                        <span>·</span>
                        <span>约 {readingMinutes} 分钟</span>
                        <span>·</span>
                        <span title={new Date(feed.createdAt).toLocaleString()}>
                          {timeago(feed.createdAt)}
                        </span>

                        {feed.createdAt !== feed.updatedAt && (
                          <>
                            <span>·</span>
                            <span title={new Date(feed.updatedAt).toLocaleString()}>
                              更新于 {timeago(feed.updatedAt)}
                            </span>
                          </>
                        )}

                        {counterEnabled && (
                          <span className="inline-flex items-center gap-1.5 font-mono text-[11px]">
                            <span>· {t("count.pv")} {feed.pv}</span>
                            <span>/ {t("count.uv")} {feed.uv}</span>
                          </span>
                        )}
                      </div>

                      {/* 右侧独立操作按钮群 */}
                      <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-auto">
                        {/* 一键复制链接 */}
                        <button
                          type="button"
                          onClick={handleCopyLink}
                          title={copiedLink ? "链接已复制到剪贴板！" : "点击复制文章直链"}
                          className="flex h-8 w-8 items-center justify-center rounded-full bg-black/5 dark:bg-white/5 hover:bg-theme/10 hover:text-theme text-neutral-600 dark:text-neutral-300 transition"
                        >
                          <i className={copiedLink ? "ri-check-line text-emerald-500 text-sm" : "ri-file-copy-line text-sm"} />
                        </button>

                        {/* 分享菜单浮层 */}
                        <div ref={shareMenuRef} className="relative">
                          <button
                            type="button"
                            onClick={() => setIsShareMenuOpen(!isShareMenuOpen)}
                            title="分享此文章"
                            className="flex h-8 w-8 items-center justify-center rounded-full bg-black/5 dark:bg-white/5 hover:bg-theme/10 hover:text-theme text-neutral-600 dark:text-neutral-300 transition"
                          >
                            <i className="ri-share-forward-line text-sm" />
                          </button>

                          {isShareMenuOpen && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="absolute right-0 top-full mt-2 z-40 p-2.5 rounded-2xl bg-w shadow-2xl border border-black/10 dark:border-white/10 w-48 flex flex-col gap-1 ani-show"
                            >
                              <div className="text-[10px] font-mono text-neutral-400 px-2 py-1 uppercase tracking-wider">
                                分享文章至
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  handleCopyMarkdown(feed.title || "画廊随想");
                                  setIsShareMenuOpen(false);
                                }}
                                className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-xs text-left text-neutral-700 dark:text-neutral-200 transition"
                              >
                                <i className="ri-markdown-line text-theme" />
                                <span>{copiedMarkdown ? "已复制 Markdown!" : "复制 Markdown 引用"}</span>
                              </button>
                              <a
                                href={`https://service.weibo.com/share/share.php?url=${encodeURIComponent(window.location.href)}&title=${encodeURIComponent(feed.title || "")}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() => setIsShareMenuOpen(false)}
                                className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-xs text-left text-neutral-700 dark:text-neutral-200 transition"
                              >
                                <i className="ri-weibo-line text-rose-500" />
                                <span>分享到新浪微博</span>
                              </a>
                              <a
                                href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(feed.title || "")}&url=${encodeURIComponent(window.location.href)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() => setIsShareMenuOpen(false)}
                                className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-xs text-left text-neutral-700 dark:text-neutral-200 transition"
                              >
                                <i className="ri-twitter-x-line" />
                                <span>分享到 X (Twitter)</span>
                              </a>
                              <a
                                href={`https://t.me/share/url?url=${encodeURIComponent(window.location.href)}&text=${encodeURIComponent(feed.title || "")}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() => setIsShareMenuOpen(false)}
                                className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-xs text-left text-neutral-700 dark:text-neutral-200 transition"
                              >
                                <i className="ri-telegram-line text-sky-500" />
                                <span>分享到 Telegram</span>
                              </a>
                            </div>
                          )}
                        </div>

                        {profile?.permission && (
                          <div className="flex gap-1.5 ml-1">
                            <button
                              type="button"
                              onClick={() => setIsAccessModalOpen(true)}
                              title={(feed as any)?.isLocked ? "此文章受密码保护，点击配置权限" : "设置文章权限与密码锁"}
                              className={`flex h-8 w-8 items-center justify-center rounded-full transition cursor-pointer ${
                                (feed as any)?.isLocked
                                  ? "bg-amber-500 text-white shadow-xs"
                                  : "bg-black/5 dark:bg-white/5 text-neutral-600 dark:text-neutral-300 hover:text-theme"
                              }`}
                            >
                              <i className={(feed as any)?.isLocked ? "ri-lock-2-fill text-sm" : "ri-lock-unlock-line text-sm"} />
                            </button>
                            <button
                              aria-label={top > 0 ? t("untop.title") : t("top.title")}
                              onClick={topFeed}
                              title={top > 0 ? "取消置顶" : "置顶文章"}
                              className={`flex h-8 w-8 items-center justify-center rounded-full transition ${top > 0 ? "bg-theme text-white hover:bg-theme-hover active:bg-theme-active" : "bg-black/5 dark:bg-white/5 text-neutral-600 dark:text-neutral-300"}`}
                            >
                              <i className="ri-skip-up-line" />
                            </button>
                            <button
                              type="button"
                              aria-label={t("edit")}
                              onClick={openQuickEdit}
                              title="在前台就地快速修改编辑此文章"
                              className="flex h-8 w-8 items-center justify-center rounded-full bg-black/5 dark:bg-white/5 text-neutral-600 dark:text-neutral-300 hover:text-theme transition"
                            >
                              <i className="ri-edit-2-line" />
                            </button>
                            <button
                              aria-label={t("delete.title")}
                              onClick={deleteFeed}
                              title="删除文章"
                              className="flex h-8 w-8 items-center justify-center rounded-full bg-black/5 dark:bg-white/5 text-neutral-400 hover:text-rose-500 transition"
                            >
                              <i className="ri-delete-bin-7-line" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* 文章页顶部：灵感标签与功能动作组合栏 */}
                    {hashtags.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 mt-3 pt-3 border-t border-black/5 dark:border-white/5 ani-show">
                        <span className="text-xs text-neutral-400 flex items-center gap-1 shrink-0 font-medium">
                          <i className="ri-price-tag-3-line text-theme text-xs" />
                          <span>标签：</span>
                        </span>
                        <ArticleTagBar
                          tags={hashtags}
                          currentFeedId={feed.id}
                          previousFeed={adjacentData?.previousFeed}
                          nextFeed={adjacentData?.nextFeed}
                        />
                      </div>
                    )}
                  </div>
                ) : null}

                {(hasAISummary || showAISummaryState) && (
                  <div className="my-5 p-4 sm:p-5 rounded-2xl border border-theme/20 dark:border-white/10 bg-theme/[0.03] dark:bg-white/[0.02] shadow-2xs transition-all duration-300">
                    <div className="flex items-center justify-between gap-2 mb-2.5">
                      <div className="flex items-center gap-2">
                        <span className="flex h-5 w-5 items-center justify-center rounded-lg bg-theme/10 text-theme text-xs shadow-2xs">
                          <i className="ri-sparkling-2-line" />
                        </span>
                        <span className="text-xs font-bold tracking-wide uppercase text-theme">
                          {t('ai_summary.title')}
                        </span>
                      </div>
                      {showAISummaryState ? (
                        <span className="rounded-md bg-theme/10 px-2 py-0.5 text-[11px] font-medium text-theme">
                          {t(`ai_summary.status.${feed.ai_summary_status}`)}
                        </span>
                      ) : null}
                    </div>
                    <p className="whitespace-pre-wrap text-sm leading-relaxed text-neutral-700 dark:text-neutral-300 [overflow-wrap:anywhere]">
                      {hasAISummary ? feed.ai_summary : t(`ai_summary.message.${feed.ai_summary_status}`)}
                    </p>
                    {feed.ai_summary_status === "failed" && feed.ai_summary_error ? (
                      <p className="mt-2 whitespace-pre-wrap text-xs text-rose-500 [overflow-wrap:anywhere]">
                        {feed.ai_summary_error}
                      </p>
                    ) : null}
                  </div>
                )}
                {(feed as any).isLocked ? (
                  <div className="my-10 p-6 sm:p-10 rounded-3xl border border-theme/20 bg-gradient-to-b from-theme/[0.03] to-theme/[0.08] dark:from-white/[0.02] dark:to-white/[0.05] backdrop-blur-md shadow-sm text-center flex flex-col items-center justify-center max-w-md mx-auto ani-show">
                    <div className="w-14 h-14 rounded-2xl bg-theme/10 text-theme flex items-center justify-center text-2xl mb-3 shadow-inner">
                      <i className="ri-shield-keyhole-line" />
                    </div>
                    <h3 className="text-base font-bold t-primary mb-1">本文受访问密码保护</h3>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-5 max-w-xs leading-relaxed">
                      {(feed as any).lockTip || "请输入密码解锁阅读完整随想内容"}
                    </p>
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!unlockPassword.trim() || isUnlocking) return;
                        setIsUnlocking(true);
                        setUnlockError("");
                        try {
                          const res = await fetch(`/api/feed/unlock/${feed.id}`, {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ password: unlockPassword.trim() }),
                          });
                          if (res.ok) {
                            const data = await res.json();
                            if (data.content) {
                              setFeed((prev: any) => ({ ...prev, content: data.content, isLocked: false }));
                            }
                          } else {
                            const data = await res.json().catch(() => ({}));
                            setUnlockError(data?.error || "密码错误，请核对后重试");
                          }
                        } catch {
                          setUnlockError("网络验证异常，请重试");
                        } finally {
                          setIsUnlocking(false);
                        }
                      }}
                      className="w-full space-y-3"
                    >
                      <input
                        type="password"
                        required
                        value={unlockPassword}
                        onChange={(e) => setUnlockPassword(e.target.value)}
                        placeholder="输入查看密码..."
                        className="w-full px-4 py-2.5 rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-neutral-800 text-xs text-center font-mono outline-none focus:border-theme shadow-inner"
                        autoFocus
                      />
                      {unlockError && (
                        <p className="text-xs text-rose-500 font-medium">{unlockError}</p>
                      )}
                      <button
                        type="submit"
                        disabled={isUnlocking || !unlockPassword}
                        className="w-full py-2.5 rounded-xl bg-theme text-white text-xs font-bold shadow-md hover:shadow-lg transition cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5"
                      >
                        <i className={`ri-key-2-line ${isUnlocking ? "animate-spin" : ""}`} />
                        <span>{isUnlocking ? "正在验证..." : "解锁阅读完整内容"}</span>
                      </button>
                    </form>
                  </div>
                ) : (
                  <Markdown
                    content={stripLeadingDuplicateImage(
                      feed.content,
                      (feed as any).avatar || (feed.content ? extractFirstMarkdownImageUrl(feed.content) : undefined),
                    )}
                  />
                )}
                {!isAboutPage && (
                  <div className="mt-6 flex flex-col gap-2">
                    <div className="flex min-w-0 flex-row items-center">
                      <ImageWithFallback
                        src={feed.user.avatar || "/avatar.png"}
                        alt={feed.user.username}
                        className="h-8 w-8 rounded-full border border-[rgb(var(--rin-hairline-rgb))]"
                      />
                      <div className="ml-2 min-w-0">
                        <span className="block truncate text-sm text-[rgb(var(--rin-ink-muted-rgb))] cursor-default">
                          {feed.user.username}
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {/* 底部：标签与漫游动作栏（仅正文文章展示） */}
                {!isAboutPage && hashtags.length > 0 && (
                  <div className="mt-8 p-4 rounded-xl border border-[rgb(var(--rin-hairline-rgb))] bg-[rgb(var(--rin-canvas-rgb)/0.6)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ani-show">
                    <span className="font-medium text-[rgb(var(--rin-ink-muted-rgb))] shrink-0">相关标签</span>
                    <ArticleTagBar
                      tags={hashtags}
                      currentFeedId={feed.id}
                      previousFeed={adjacentData?.previousFeed}
                      nextFeed={adjacentData?.nextFeed}
                    />
                  </div>
                )}

                {/* 原创版权与底部分享条（仅正文文章展示） */}
                {!isAboutPage && (
                  <div className="mt-6 p-4 rounded-xl border border-[rgb(var(--rin-hairline-rgb))] bg-[rgb(var(--rin-canvas-rgb)/0.6)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                    <div className="flex flex-col gap-0.5 min-w-0">
                      <span className="font-medium text-[rgb(var(--rin-ink-rgb))] truncate">
                        本文链接：{typeof window !== "undefined" ? window.location.href : ""}
                      </span>
                      <span className="text-[rgb(var(--rin-ink-muted-rgb))] text-[11px]">
                        本作品采用 CC BY-NC-SA 4.0 国际许可协议进行许可，转载请保留出处。
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyLink}
                      className="px-3.5 py-1.5 rounded-full bg-theme text-white font-medium hover:bg-theme-hover transition flex items-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      <i className="ri-file-copy-line" />
                      <span>{copiedLink ? "已复制" : "复制分享链接"}</span>
                    </button>
                  </div>
                )}
              </article>
              {!isAboutPage && <AdjacentSection id={id} setError={setError} />}
              {feed && (
                <GalleryComments
                  feedId={`${feed.id}`}
                  enabled={Boolean(config.getBoolean("comment.enabled"))}
                  profile={profile}
                />
              )}
              <div className="h-12" />
            </main>
            {!isAboutPage && (
              <div className="w-72 hidden lg:block relative shrink-0">
                <div className="top-[5.5rem] sticky flex flex-col gap-4 max-h-[calc(100vh-7rem)] overflow-y-auto scrollbar-none">
                  <TOC />

                  {recommendedTags.length > 0 && (
                    <div className="p-4 rounded-2xl border border-[rgb(var(--rin-hairline-rgb))] bg-[rgb(var(--rin-surface-rgb))] space-y-3 ani-show">
                      <div className="flex items-center justify-between pb-2 border-b border-[rgb(var(--rin-hairline-rgb)/0.7)]">
                        <span className="text-xs font-semibold text-[rgb(var(--rin-ink-rgb))]">标签索引</span>
                        <Link href="/hashtags" className="text-[11px] text-[rgb(var(--rin-ink-muted-rgb))] hover:text-theme transition">
                          全部 &rarr;
                        </Link>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        {recommendedTags.map((tag) => (
                          <HashTag
                            key={tag.id}
                            name={tag.name}
                            currentFeedId={feed?.id}
                          />
                        ))}
                        <ActionTag type="random" currentFeedId={feed?.id} />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
      {/* Lightbox 大图全屏画廊预览（Portal z-[9999]） */}
      {lightboxImage && typeof document !== "undefined" &&
        createPortal(
          <div
            onClick={() => setLightboxImage(null)}
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/85 backdrop-blur-md p-4 ani-show cursor-zoom-out"
          >
            <button
              type="button"
              onClick={() => setLightboxImage(null)}
              className="absolute top-5 right-5 h-10 w-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center text-xl transition cursor-pointer"
              title="关闭大图预览"
            >
              <i className="ri-close-line" />
            </button>
            <img
              src={lightboxImage}
              alt="Enlarged Cover"
              className="max-h-[90vh] max-w-[92vw] object-contain rounded-xl shadow-2xl border border-white/15"
              onClick={(e) => e.stopPropagation()}
            />
          </div>,
          document.body,
        )}

      {/* 就地文章快速编辑弹窗 (无需跳转后台，零额外重型分包开销) */}
      {isQuickEditOpen && (
        <Modal
          isOpen={isQuickEditOpen}
          onRequestClose={() => !isSavingEdit && setIsQuickEditOpen(false)}
          contentLabel="就地快速编辑文章"
          panelClassName="p-4 sm:p-6 max-w-[94vw] sm:max-w-3xl w-full bg-white/95 dark:bg-neutral-900/95 backdrop-blur-xl border border-black/10 dark:border-white/10 rounded-3xl shadow-2xl"
        >
          <div className="flex flex-col gap-3.5 max-h-[85vh]">
            <div className="flex items-center justify-between pb-2 border-b border-black/5 dark:border-white/5">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-theme/10 text-theme text-base shadow-2xs">
                  <i className="ri-quill-pen-line" />
                </span>
                <div>
                  <h3 className="text-sm font-bold t-primary">就地编辑文章 · #{feed?.id}</h3>
                  <p className="text-[11px] text-neutral-400">原地即时修改正文与概要，保存后秒级呈现，无需跳转离开</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsQuickEditOpen(false)}
                disabled={isSavingEdit}
                className="p-1 rounded-md text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
              >
                <i className="ri-close-line text-lg" />
              </button>
            </div>

            {/* 标题 */}
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-neutral-500">文章标题</label>
              <input
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full rounded-xl border border-black/10 bg-black/[0.015] dark:border-white/10 dark:bg-white/[0.02] px-3 py-2 text-xs font-bold t-primary outline-none focus:border-theme"
                placeholder="输入文章标题..."
              />
            </div>

            {/* Markdown 正文 */}
            <div className="space-y-1 flex-1 flex flex-col min-h-0">
              <label className="text-[11px] font-bold text-neutral-500">Markdown 正文内容</label>
              <textarea
                rows={12}
                value={editContent}
                onChange={(e) => setEditContent(e.target.value)}
                className="w-full flex-1 rounded-xl border border-black/10 bg-black/[0.015] dark:border-white/10 dark:bg-white/[0.02] p-3 text-xs font-mono t-primary outline-none focus:border-theme resize-none scrollbar-thin"
                placeholder="在此输入或粘贴 Markdown 正文..."
              />
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-black/5 dark:border-white/5 text-xs">
              <Link
                href={`/writing/${feed?.id}`}
                className="text-neutral-400 hover:text-theme transition"
              >
                前往完整撰写工坊 ➔
              </Link>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsQuickEditOpen(false)}
                  disabled={isSavingEdit}
                  className="px-4 py-1.5 rounded-xl text-neutral-500 hover:bg-black/5 font-semibold"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={handleSaveQuickEdit}
                  disabled={isSavingEdit || !editTitle.trim()}
                  className="px-5 py-1.5 rounded-xl bg-theme text-white font-bold shadow-xs hover:bg-theme-hover active:scale-95 disabled:opacity-50 transition flex items-center gap-1"
                >
                  {isSavingEdit && <i className="ri-loader-4-line animate-spin" />}
                  <span>{isSavingEdit ? "保存中..." : "保存并在前台生效"}</span>
                </button>
              </div>
            </div>
          </div>
        </Modal>
      )}

      {isAccessModalOpen && feed && (
        <Suspense fallback={null}>
          <ArticleAccessModal
            isOpen={isAccessModalOpen}
            feedId={feed.id}
            feedTitle={feed.title || ""}
            onClose={() => setIsAccessModalOpen(false)}
            onPermissionUpdated={(_feedId, isLocked) => {
              setFeed((prev: any) => (prev ? { ...prev, isLocked } : prev));
            }}
          />
        </Suspense>
      )}

      <AlertUI />
      <ConfirmUI />
    </Waiting>
  );
}

export { TOCHeader } from "../components/toc-header";
