import type { Feed } from "@rin/api";
import { Suspense, lazy, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Helmet } from "react-helmet";
import { useTranslation } from "react-i18next";
import { Link, useLocation } from "wouter";
import { useAlert, useConfirm } from "../components/dialog";
import { HashTag, ArticleTagBar } from "../components/hashtag";
import { ImageWithFallback } from "../components/image-with-fallback";
import { Waiting } from "../components/loading";
import { Markdown } from "../components/markdown";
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

// 弹幕与诗意字幕纯文本清洗函数（彻底去除 Emoji、漫游精选/访客等前缀、URL链接）
function cleanCaptionText(raw: string): string {
  if (!raw) return "";
  let text = raw;
  // 1. 去除 URL 链接
  text = text.replace(/https?:\/\/[^\s]+/gi, "");
  text = text.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
  // 2. 去除所有 Emoji 与特殊字符
  text = text.replace(/[\u{1F300}-\u{1FAD6}\u{1F600}-\u{1F64F}\u{2600}-\u{27BF}\u{1F900}-\u{1F9FF}\u{1FA70}-\u{1FAFF}]/gu, "");
  // 3. 去除额外前缀与标签
  text = text.replace(/^(漫游精选|精选|访客|留言|评论|文章|随想)[:：\s]*/gi, "");
  text = text.replace(/^[\s#*~-]+/, "");
  return text.trim();
}

export function FeedPage({ id, TOC, clean }: { id: string, TOC: () => JSX.Element, clean: (id: string) => void }) {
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
    }).catch((err) => {
      console.warn("[FeedPage] Failed to load recommended tags:", err);
    });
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

  // 视频级海报弹幕控制状态
  const [isDanmakuEnabled, setIsDanmakuEnabled] = useState<boolean>(() => {
    try {
      const val = localStorage.getItem("rin_poster_danmaku_enabled");
      return val !== "false";
    } catch (err) {
      console.warn("[FeedPage] Failed to read danmaku preference:", err);
      return true;
    }
  });

  // 纯净左右多维流弹幕模型 (取消生硬顶轨，随机倾角、随机速度、随机字号 12px~15px，相遇微光消融)
  const [dualFlankDanmaku, setDualFlankDanmaku] = useState<{
    leftItems: Array<{ text: string; delay: string; duration: string; color: string; rot: string; size: string; top: string }>;
    rightItems: Array<{ text: string; delay: string; duration: string; color: string; rot: string; size: string; top: string }>;
  }>({ leftItems: [], rightItems: [] });

  const toggleDanmaku = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsDanmakuEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("rin_poster_danmaku_enabled", String(next));
      } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
      return next;
    });
  };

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
  const [unlockPassword, setUnlockPassword] = useState("");
  const [isUnlocking, setIsUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState("");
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

  useEffect(() => {
    if (!feed?.id) return;
    const fetchDanmakuData = async () => {
      try {
        const commentRes = await client.comment.list(feed.id);

        // 1. 真实读者纯文字留言提取
        const commentsList: string[] = [];
        if (commentRes.data && Array.isArray(commentRes.data)) {
          commentRes.data.forEach((c: any) => {
            const clean = cleanCaptionText(c.content || "");
            if (clean && clean.length >= 4) {
              commentsList.push(clean.slice(0, 32));
            }
          });
        }
        if (commentsList.length === 0) {
          commentsList.push(
            "漫步在画廊随想记忆工坊",
            "留下足迹与思想火花",
            "每一篇随笔都是长河里静止的微光",
            "二次元微光美学真舒服",
            "随性画廊风采，静候知音"
          );
        }

        // 随机洗牌真实留言
        const shuffledComments = [...commentsList].sort(() => 0.5 - Math.random());

        // 2. 清爽开场白短语（彻底移除长篇大段文章内容，回归纯净）
        const aestheticIntros = [
          "一页一世界 · 随性画廊风采",
          "二次元微光美学 · 浮游微光",
          "岁月不语 · 惟石能言",
          "记录每一次灵感火花在此凝结",
        ];

        // 3. 区域 2 与 3：以清爽美学开场，后续 100% 衔接真实读者留言（绝不放长文章内容）
        const leftStream = [
          aestheticIntros[0],
          ...shuffledComments.slice(0, 3),
        ];

        const rightStream = [
          aestheticIntros[1],
          ...shuffledComments.slice(3, 6),
        ];

        // 3. 柔和微光字号与克制低饱和配色（告别高饱和霓虹硬黑描边）
        const fontSizes = ["text-xs", "text-[12.5px]", "text-[13px]"];
        const verticalPositions = ["16%", "38%", "60%", "78%"];
        const leftColors = ["rgba(255,255,255,0.88)", "rgba(253,164,175,0.92)", "rgba(186,230,253,0.92)", "rgba(233,213,255,0.9)"];
        const rightColors = ["rgba(255,255,255,0.88)", "rgba(186,230,253,0.92)", "rgba(253,230,138,0.88)", "rgba(253,164,175,0.92)"];
        
        // 轻柔微倾角 (-3° ~ +3°)，保持画廊安静氛围
        const randomRots = [
          "rotate-[-2.5deg]", "rotate-[2.2deg]", "rotate-[-1.8deg]", "rotate-[2.8deg]",
          "rotate-[-2deg]", "rotate-[1.5deg]", "rotate-[-2.8deg]", "rotate-[2deg]"
        ];

        // 提速后的灵动流速 (加快游动节奏，深入中心才消散，字号与倾角完全随机)
        setDualFlankDanmaku({
          leftItems: leftStream.map((text, i) => ({
            text,
            delay: `${(i * 2.2).toFixed(1)}s`,
            duration: `${(4.2 + (i % 3) * 1.2).toFixed(1)}s`,
            color: leftColors[i % leftColors.length],
            rot: randomRots[i % randomRots.length],
            size: fontSizes[i % fontSizes.length],
            top: verticalPositions[i % verticalPositions.length],
          })),
          rightItems: rightStream.map((text, i) => ({
            text,
            delay: `${(0.8 + i * 2.3).toFixed(1)}s`,
            duration: `${(4.5 + (i % 3) * 1.3).toFixed(1)}s`,
            color: rightColors[i % rightColors.length],
            rot: randomRots[(i + 3) % randomRots.length],
            size: fontSizes[(i + 1) % fontSizes.length],
            top: verticalPositions[(i + 2) % verticalPositions.length],
          })),
        });
      } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
    };

    void fetchDanmakuData();
  }, [feed?.id]);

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
          <>
            <div className="xl:w-64" />
            <main className="wauto">
              {/* Minimal Editorial Breadcrumb */}
              <div className="mb-3 mx-0 sm:mx-2 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
                <Link
                  href="/articles"
                  className="inline-flex items-center gap-1.5 py-1 text-xs font-medium text-ink-muted hover:text-ink transition-colors whitespace-nowrap shrink-0"
                >
                  <i className="ri-arrow-left-line text-sm" />
                  <span>{t("back_to_articles", { defaultValue: "返回文章列表" })}</span>
                </Link>
                <span className="font-mono text-xs tracking-wider uppercase opacity-70 whitespace-nowrap shrink-0">
                  ARTICLE #{feed.id}
                </span>
              </div>

              <article
                className="rounded-2xl sm:rounded-3xl bg-w m-0 sm:m-2 px-3.5 py-5 sm:px-8 sm:py-8 border border-black/5 dark:border-white/5 shadow-sm overflow-hidden"
                aria-label={feed.title ?? "Unnamed"}
              >
                {/* Adaptive Artistic Exhibition Poster Frame (自适应完整画幅，绝对无裁切，带环境弥散底色) */}
                {(() => {
                  const coverImage = (feed as any).avatar || (feed.content ? extractFirstMarkdownImageUrl(feed.content) : undefined);
                  if (!coverImage) return null;
                  return (
                    <div
                      onClick={() => setLightboxImage(coverImage)}
                      className="relative mb-5 sm:mb-6 -mx-3.5 -mt-5 sm:-mx-8 sm:-mt-8 max-h-[380px] overflow-hidden border-b border-black/10 dark:border-white/10 group cursor-zoom-in bg-black/[0.04] dark:bg-white/[0.03] flex items-center justify-center p-3 sm:p-5 select-none"
                    >
                      {/* 背景环境弥散光晕 (取自封面图本身) */}
                      <img
                        src={coverImage}
                        alt=""
                        aria-hidden="true"
                        className="absolute inset-0 w-full h-full object-cover filter blur-2xl opacity-40 scale-125 pointer-events-none select-none"
                      />
                      <div className="absolute inset-0 bg-black/15 dark:bg-black/35 pointer-events-none" />

                      {/* 顶层无损完整高清海报画幅 (自适应居中包含，绝不裁切文字与构图) */}
                      <div className="relative z-10 max-h-[340px] max-w-full flex items-center justify-center rounded-2xl overflow-hidden shadow-2xl border border-white/40 dark:border-white/20">
                        <img
                          src={coverImage}
                          alt={feed.title || "Cover"}
                          className="max-h-[340px] w-auto max-w-full object-contain transition-transform duration-700 group-hover:scale-[1.02]"
                          loading="lazy"
                        />
                      </div>

                      {/* 纯净左右双向微光流动弹幕系统：全端自适应流动，手机竖屏横屏均可随心漫游 */}
                      {isDanmakuEnabled && (
                        <div className="block absolute inset-0 z-20 pointer-events-none select-none overflow-hidden">
                          {/* 左翼微光灵感区 (显著随机手绘大倾角、随机字号 12~15px，向中心加速游动并粒子消散) */}
                          <div className="absolute left-1.5 sm:left-4 inset-y-6 sm:inset-y-10 w-36 sm:w-64 pointer-events-none">
                            {dualFlankDanmaku.leftItems.map((dm, i) => (
                              <div
                                key={`left-${i}`}
                                style={{
                                  top: dm.top,
                                  animation: `danmaku-collide-left ${
                                    siteConfig.danmakuSpeed === "fast" ? "3.2s" : siteConfig.danmakuSpeed === "slow" ? "6.5s" : dm.duration
                                  } ease-in-out infinite`,
                                  animationDelay: dm.delay,
                                  color: dm.color,
                                  textShadow: "0 1px 6px rgba(0,0,0,0.45)",
                                }}
                                className={`absolute left-0 transform ${dm.rot} ${dm.size} font-medium tracking-wide whitespace-nowrap pointer-events-auto hover:[animation-play-state:paused] hover:scale-105 transition-transform cursor-default`}
                                title={t("danmaku.reader_inspiration", { defaultValue: "画廊随想读者灵感 · 悬停定格" })}
                              >
                                {dm.text}
                              </div>
                            ))}
                          </div>

                          {/* 右翼读者留言微光区 (显著随机手绘大倾角、随机字号 12~15px，向中心加速游动并粒子消散) */}
                          <div className="absolute right-1.5 sm:right-4 inset-y-6 sm:inset-y-10 w-36 sm:w-64 pointer-events-none text-right">
                            {dualFlankDanmaku.rightItems.map((dm, i) => (
                              <div
                                key={`right-${i}`}
                                style={{
                                  top: dm.top,
                                  animation: `danmaku-collide-right ${
                                    siteConfig.danmakuSpeed === "fast" ? "3.4s" : siteConfig.danmakuSpeed === "slow" ? "6.8s" : dm.duration
                                  } ease-in-out infinite`,
                                  animationDelay: dm.delay,
                                  color: dm.color,
                                  textShadow: "0 1px 6px rgba(0,0,0,0.45)",
                                }}
                                className={`absolute right-0 transform ${dm.rot} ${dm.size} font-medium tracking-wide whitespace-nowrap pointer-events-auto hover:[animation-play-state:paused] hover:scale-105 transition-transform cursor-default`}
                                title={t("danmaku.reader_comment", { defaultValue: "画廊随想读者留言 · 悬停定格" })}
                              >
                                {dm.text}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* 弹幕开关控制胶囊 (精致小巧圆盘，避开遮挡，移动端舒适) */}
                      <div className="absolute top-3 left-3 sm:top-4 sm:left-4 z-30 flex items-center">
                        <button
                          type="button"
                          onClick={toggleDanmaku}
                          aria-pressed={isDanmakuEnabled}
                          title={isDanmakuEnabled ? "点击关闭海报弹幕" : "点击开启海报弹幕"}
                          className={`h-7 px-2 sm:px-2.5 rounded-full text-xs font-bold flex items-center gap-1 backdrop-blur-md shadow-md transition-all select-none active:scale-95 whitespace-nowrap shrink-0 ${
                            isDanmakuEnabled
                              ? "bg-theme/90 text-white hover:bg-theme"
                              : "bg-black/60 text-neutral-300 hover:bg-black/80 hover:text-white"
                          }`}
                        >
                          <i className={isDanmakuEnabled ? "ri-chat-voice-line text-xs" : "ri-chat-off-line text-xs"} />
                          <span className="hidden sm:inline">{isDanmakuEnabled ? "弹幕" : "开启弹幕"}</span>
                        </button>
                      </div>

                      {/* 左下角小展签 */}
                      <div className="absolute bottom-3 left-3 sm:left-4 z-20 flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-full bg-black/50 backdrop-blur-md text-xs font-bold text-white shadow-sm font-mono whitespace-nowrap shrink-0">
                          EXHIBIT #{String(feed.id).padStart(4, "0")}
                        </span>
                      </div>
                    </div>
                  );
                })()}

                <div className="flex flex-col gap-3">
                  <h1 className="text-xl sm:text-2xl md:text-3xl lg:text-4xl font-extrabold t-primary [overflow-wrap:anywhere] leading-snug">
                    {feed.title}
                  </h1>
                    {/* 独立操作工具栏 (复制直链、分享、置顶、编辑、删除)，在小屏上自然独立成行，绝不压缩标题 */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-black/5 dark:border-white/5">
                      {/* 左侧元信息条 (字数、时间、阅读量) */}
                      <div className="flex flex-wrap items-center gap-x-2 sm:gap-x-3 gap-y-1.5 text-xs text-neutral-400 min-w-0">
                        <span className="inline-flex items-center gap-1 font-mono font-bold text-theme whitespace-nowrap shrink-0">
                          #{String(feed.id).padStart(4, "0")}
                        </span>
                        <span className="shrink-0">·</span>
                        <span className="inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                          <i className="ri-time-line text-theme" />
                          <span>约 {readingMinutes} 分钟</span>
                        </span>
                        <span className="shrink-0">·</span>
                        <span
                          className="inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                          title={new Date(feed.createdAt).toLocaleString()}
                        >
                          <i className="ri-calendar-line text-theme" />
                          <span>{timeago(feed.createdAt)}</span>
                        </span>

                        {feed.createdAt !== feed.updatedAt && (
                          <>
                            <span className="shrink-0">·</span>
                            <span
                              className="inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                              title={new Date(feed.updatedAt).toLocaleString()}
                            >
                              <i className="ri-refresh-line" />
                              <span>更新于 {timeago(feed.updatedAt)}</span>
                            </span>
                          </>
                        )}

                        {counterEnabled && (
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-black/5 dark:bg-white/5 font-mono text-xs whitespace-nowrap shrink-0">
                            <span>{t("count.pv")} {feed.pv}</span>
                            <span>·</span>
                            <span>{t("count.uv")} {feed.uv}</span>
                          </span>
                        )}
                      </div>

                      {/* 右侧独立操作按钮群 */}
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0 self-end sm:self-auto">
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
                              <div className="text-xs font-mono text-neutral-400 px-2 py-1 uppercase tracking-wider">
                                分享文章至
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  handleCopyMarkdown(feed.title || "画廊随想");
                                  setIsShareMenuOpen(false);
                                }}
                                className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-xs text-left text-neutral-700 dark:text-neutral-200 transition whitespace-nowrap"
                              >
                                <i className="ri-markdown-line text-theme" />
                                <span>{copiedMarkdown ? "已复制 Markdown!" : "复制 Markdown 引用"}</span>
                              </button>
                              <a
                                href={`https://service.weibo.com/share/share.php?url=${encodeURIComponent(window.location.href)}&title=${encodeURIComponent(feed.title || "")}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() => setIsShareMenuOpen(false)}
                                className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-xs text-left text-neutral-700 dark:text-neutral-200 transition whitespace-nowrap"
                              >
                                <i className="ri-weibo-line text-rose-500" />
                                <span>分享到新浪微博</span>
                              </a>
                              <a
                                href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(feed.title || "")}&url=${encodeURIComponent(window.location.href)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() => setIsShareMenuOpen(false)}
                                className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-xs text-left text-neutral-700 dark:text-neutral-200 transition whitespace-nowrap"
                              >
                                <i className="ri-twitter-x-line" />
                                <span>分享到 X (Twitter)</span>
                              </a>
                              <a
                                href={`https://t.me/share/url?url=${encodeURIComponent(window.location.href)}&text=${encodeURIComponent(feed.title || "")}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() => setIsShareMenuOpen(false)}
                                className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-xs text-left text-neutral-700 dark:text-neutral-200 transition whitespace-nowrap"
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
                                  ? "bg-amber-500 text-white shadow-sm"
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

                    {/* 文章页顶部：随索引风格同步的标签栏 */}
                    {hashtags.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 mt-3 pt-3 border-t border-hairline/70 ani-show">
                        <span className="text-xs text-ink-muted flex items-center gap-1 whitespace-nowrap shrink-0 font-medium">
                          <i className="ri-price-tag-3-line text-theme text-xs" />
                          <span>标签：</span>
                        </span>
                        <ArticleTagBar
                          tags={hashtags}
                          currentFeedId={feed.id}
                        />
                      </div>
                    )}
                  </div>

                {(hasAISummary || showAISummaryState) && (
                  <div className="my-5 p-4 sm:p-5 rounded-2xl border border-theme/20 dark:border-white/10 bg-theme/[0.03] dark:bg-white/[0.02] shadow-sm transition-all duration-300">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                      <div className="flex items-center gap-2">
                        <span className="flex h-5 w-5 items-center justify-center rounded-lg bg-theme/10 text-theme text-xs shadow-sm shrink-0">
                          <i className="ri-sparkling-2-line" />
                        </span>
                        <span className="text-xs font-bold tracking-wide uppercase text-theme whitespace-nowrap">
                          {t('ai_summary.title')}
                        </span>
                      </div>
                      {showAISummaryState ? (
                        <span className="rounded-md bg-theme/10 px-2 py-0.5 text-xs font-medium text-theme whitespace-nowrap shrink-0">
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
                        } catch (err) {
                          console.warn("[FeedPage] Unlock request failed:", err);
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
                <div className="mt-6 flex flex-col gap-2">
                  <div className="flex min-w-0 flex-row items-center">
                    <ImageWithFallback
                      src={feed.user.avatar || "/avatar.png"}
                      alt={feed.user.username}
                      className="h-8 w-8 rounded-full"
                    />
                    <div className="ml-2 min-w-0">
                      <span className="block truncate text-sm text-gray-400 cursor-default">
                        {feed.user.username}
                      </span>
                    </div>
                  </div>
                </div>

                {/* 底部：随索引风格同步的话题标签栏 */}
                {hashtags.length > 0 && (
                  <div className="mt-8 p-3.5 sm:p-4 rounded-2xl border border-hairline bg-canvas/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ani-show">
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-theme/10 text-theme text-sm">
                        <i className="ri-price-tag-3-line" />
                      </span>
                      <div>
                        <span className="font-semibold text-ink block">话题归属</span>
                        <span className="text-xs text-ink-muted block">点击标签浏览同类随想</span>
                      </div>
                    </div>
                    <ArticleTagBar
                      tags={hashtags}
                      currentFeedId={feed.id}
                    />
                  </div>
                )}

                {/* 原创版权与底部分享条 */}
                <div className="mt-8 p-4 rounded-2xl border border-black/5 dark:border-white/5 bg-black/[0.015] dark:bg-white/[0.02] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                  <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                    <span className="font-bold t-primary break-all">本文链接：{typeof window !== "undefined" ? window.location.href : ""}</span>
                    <span className="text-neutral-400 text-xs">本作品采用 CC BY-NC-SA 4.0 国际许可协议进行许可，转载请保留出处。</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleCopyLink}
                      className="px-3 py-1.5 rounded-xl bg-theme text-white font-bold hover:bg-theme-hover active:scale-95 transition flex items-center gap-1 shadow-sm whitespace-nowrap shrink-0"
                    >
                      <i className="ri-file-copy-line" />
                      <span>{copiedLink ? "已复制!" : "复制分享链接"}</span>
                    </button>
                  </div>
                </div>
              </article>
              {id !== "about" && <AdjacentSection id={id} setError={setError} />}
              {feed && (
                <GalleryComments
                  feedId={`${feed.id}`}
                  enabled={Boolean(config.getBoolean("comment.enabled"))}
                  profile={profile}
                />
              )}
              <div className="h-16" />
            </main>
            <div className="w-80 hidden lg:block relative">
              <div
                className={`start-0 end-0 top-[5.5rem] sticky flex flex-col gap-4 max-h-[calc(100vh-7rem)] overflow-y-auto scrollbar-none`}
              >
                <TOC />

                {/* 灵感标签漫游推荐卡片 (仅 PC 端右侧宽屏呈现，随索引风格实时同步) */}
                {recommendedTags.length > 0 && (
                  <div
                    data-topic-index-card="true"
                    className="p-4 rounded-2xl border border-hairline bg-surface/90 backdrop-blur-md space-y-3 ani-show"
                  >
                    <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-hairline/70">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-ink whitespace-nowrap shrink-0">
                        <i className="ri-price-tag-3-line text-theme text-sm" />
                        <span>话题索引</span>
                      </div>
                      <Link href="/hashtags" className="inline-flex items-center gap-0.5 text-xs text-ink-muted hover:text-theme transition-colors whitespace-nowrap shrink-0">
                        <span>全部</span>
                        <i className="ri-arrow-right-s-line text-xs" />
                      </Link>
                    </div>

                    {/* 随索引风格同步的话题标签流（水晶书签 / 哑光色块） */}
                    <div className="flex flex-wrap items-center gap-2 text-xs pt-0.5">
                      {recommendedTags.map((tag) => (
                        <HashTag
                          key={tag.id}
                          name={tag.name}
                          currentFeedId={feed?.id}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>
      {/* Lightbox 大图全屏画廊预览 */}
      {lightboxImage && (
        <div
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-xl p-4 ani-show cursor-zoom-out"
        >
          <button
            type="button"
            onClick={() => setLightboxImage(null)}
            className="absolute top-5 right-5 h-10 w-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center text-xl transition"
            title="关闭大图预览"
          >
            <i className="ri-close-line" />
          </button>
          <img
            src={lightboxImage}
            alt="Enlarged Cover"
            className="max-h-[90vh] max-w-[92vw] object-contain rounded-2xl shadow-2xl border border-white/20"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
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
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-theme/10 text-theme text-base shadow-sm">
                  <i className="ri-quill-pen-line" />
                </span>
                <div>
                  <h3 className="text-sm font-bold t-primary">就地编辑文章 · #{feed?.id}</h3>
                  <p className="text-xs text-neutral-400">原地即时修改正文与概要，保存后秒级呈现，无需跳转离开</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsQuickEditOpen(false)}
                disabled={isSavingEdit}
                className="p-1 rounded-md text-ink-muted hover:text-ink"
              >
                <i className="ri-close-line text-lg" />
              </button>
            </div>

            {/* 标题 */}
            <div className="space-y-1">
              <label className="text-[13px] font-bold text-ink-muted">文章标题</label>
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
              <label className="text-[13px] font-bold text-ink-muted">Markdown 正文内容</label>
              <textarea
                rows={12}
                value={editContent}
                onChange={(e) => setEditContent(e.target.value)}
                className="w-full flex-1 rounded-xl border border-black/10 bg-black/[0.015] dark:border-white/10 dark:bg-white/[0.02] p-3 text-xs font-mono t-primary outline-none focus:border-theme resize-none scrollbar-thin"
                placeholder="在此输入或粘贴 Markdown 正文..."
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-black/5 dark:border-white/5 text-xs">
              <Link
                href={`/writing/${feed?.id}`}
                className="inline-flex items-center gap-1 text-ink-muted hover:text-theme transition-colors whitespace-nowrap shrink-0"
              >
                <span>前往完整撰写工坊</span>
                <i className="ri-arrow-right-line text-xs" />
              </Link>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsQuickEditOpen(false)}
                  disabled={isSavingEdit}
                  className="px-4 py-1.5 rounded-xl text-ink-muted hover:bg-black/5 font-semibold whitespace-nowrap shrink-0"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={handleSaveQuickEdit}
                  disabled={isSavingEdit || !editTitle.trim()}
                  className="px-5 py-1.5 rounded-xl bg-theme text-white font-bold shadow-sm hover:bg-theme-hover active:scale-95 disabled:opacity-50 transition flex items-center gap-1 whitespace-nowrap shrink-0"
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
