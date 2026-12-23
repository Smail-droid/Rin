import { useContext, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Markdown } from "./markdown";
import { timeago } from "../utils/timeago";
import { ImageWithFallback } from "./image-with-fallback";
import { getTagColorTheme } from "./hashtag";
import { useSiteConfig } from "../hooks/useSiteConfig";
import { client } from "../app/runtime";
import { ProfileContext } from "../state/profile";
import { parseImageUrlMetadata } from "../utils/image-upload";
import { formatCompactDateTime, parseUtcDate } from "../utils/format";
import {
  UnifiedCommentComposer,
  UnifiedCommentItem,
  type CommentData,
  type UnifiedCommentSubmitPayload,
  type UnifiedCommentSubmitResult,
} from "./gallery-comments";

interface MomentComment {
  id: number;
  content: string;
  guestName?: string;
  approved: number;
  createdAt: string;
  user?: {
    id: number;
    username: string;
    avatar: string | null;
  } | null;
}

export interface Moment {
  id: number;
  content: string;
  createdAt: Date | string;
  updatedAt: Date | string;
  comments?: MomentComment[];
  commentsCount?: number;
  user: {
    id: number;
    username: string;
    avatar: string;
  };
}

function extractImageUrls(markdown: string): string[] {
  if (!markdown) return [];
  const urls: string[] = [];
  const seen = new Set<string>();

  const pushUrl = (raw: string) => {
    const trimmed = raw.trim().replace(/^<|>$/g, "");
    if (!trimmed) return;
    const clean = parseImageUrlMetadata(trimmed).src || trimmed;
    if (!seen.has(clean)) {
      seen.add(clean);
      urls.push(clean);
    }
  };

  // Markdown images: ![alt](url "optional title")
  const mdImgRegex = /!\[[^\]]*\]\(\s*([^)\s]+)(?:\s+["'][^"']*["'])?\s*\)/g;
  let match: RegExpExecArray | null;
  while ((match = mdImgRegex.exec(markdown)) !== null) {
    if (match[1]) pushUrl(match[1]);
  }

  // HTML <img> tags
  const htmlImgRegex = /<img[^>]+src=["']([^"']+)["'][^>]*>/gi;
  while ((match = htmlImgRegex.exec(markdown)) !== null) {
    if (match[1]) pushUrl(match[1]);
  }

  return urls;
}

function extractMomentTags(markdown: string): string[] {
  if (!markdown) return [];
  const sanitized = markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`[^`]*`/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/https?:\/\/\S+/gi, " ");

  const tags: string[] = [];
  const seen = new Set<string>();
  const tagRegex = /(?:^|[\s\u3000])#([^\s#.,!?;:'"()[\]{}<>/\\]+)/g;
  let match: RegExpExecArray | null;
  while ((match = tagRegex.exec(sanitized)) !== null) {
    const tag = match[1]?.trim();
    if (tag && !seen.has(tag)) {
      seen.add(tag);
      tags.push(tag);
    }
  }
  return tags;
}

function extractPlainExcerpt(markdown: string, maxLength = 140): string {
  if (!markdown) return "";
  const cleaned = markdown
    .replace(/```[\s\S]*?```/g, " [代码片段] ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/<img[^>]*>/gi, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s{0,3}>\s?/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+\.\s+/gm, "")
    .replace(/[*_~]+/g, "")
    .replace(/\s+/g, " ")
    .trim();

  const withoutLeadingTags = cleaned
    .replace(/^(?:#[^\s#.,!?;:'"()[\]{}<>/\\]+\s*)+/, "")
    .trim();
  let text = withoutLeadingTags.length > 0 ? withoutLeadingTags : cleaned;

  if (text.length > maxLength) {
    text = text.slice(0, maxLength).trimEnd() + "...";
  }
  return text;
}

function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!target || typeof (target as Element).closest !== "function") return false;
  return Boolean(
    (target as Element).closest(
      "a, button, input, textarea, select, label, summary, [data-no-toggle='true']"
    )
  );
}

export function MomentItem({
  moment,
  onDelete,
  onEdit,
  canManage,
  forceExpanded,
}: {
  moment: Moment;
  onDelete: (id: number) => void;
  onEdit: (moment: Moment) => void;
  canManage: boolean;
  forceExpanded?: boolean | null;
}) {
  const { t } = useTranslation();
  const siteConfig = useSiteConfig();
  const profile = useContext(ProfileContext);

  const [expanded, setExpanded] = useState<boolean>(Boolean(forceExpanded));
  const [showComments, setShowComments] = useState(false);
  const [commentsList, setCommentsList] = useState<MomentComment[]>(
    Array.isArray(moment.comments) ? moment.comments : []
  );

  useEffect(() => {
    if (forceExpanded !== undefined && forceExpanded !== null) {
      setExpanded(forceExpanded);
    }
  }, [forceExpanded]);

  useEffect(() => {
    if (Array.isArray(moment.comments)) {
      setCommentsList(moment.comments);
    }
  }, [moment.comments]);

  const imageUrls = useMemo(() => extractImageUrls(moment.content), [moment.content]);
  const tags = useMemo(() => extractMomentTags(moment.content), [moment.content]);
  const plainExcerpt = useMemo(() => extractPlainExcerpt(moment.content, 140), [moment.content]);

  const authorAvatar =
    moment.user.avatar && moment.user.avatar.trim().length > 0
      ? moment.user.avatar
      : siteConfig.avatar || "/avatar.png";

  const commentCount = Array.isArray(moment.comments)
    ? commentsList.length
    : Math.max(commentsList.length, moment.commentsCount ?? 0);

  const parsedCreatedAt = useMemo(
    () => parseUtcDate(moment.createdAt) ?? new Date(),
    [moment.createdAt],
  );
  const shortDate = formatCompactDateTime(parsedCreatedAt);
  const fullDateTooltip = parsedCreatedAt.toLocaleString();

  const handleCardClick = (e: React.MouseEvent<HTMLElement>) => {
    if (isInteractiveTarget(e.target)) return;
    if (typeof window !== "undefined") {
      const selection = window.getSelection()?.toString();
      if (selection && selection.length > 0) return;
    }
    setExpanded((prev) => !prev);
  };

  const handlePostComment = async (
    payload: UnifiedCommentSubmitPayload
  ): Promise<UnifiedCommentSubmitResult> => {
    const { data, error } = await client.moments.createComment(moment.id, {
      content: payload.content,
      guestName: payload.guestName,
    });

    if (error) {
      return { ok: false, error: String(error.value || "留言失败") };
    }

    if (data) {
      const newCm: MomentComment = {
        id: data.id || Date.now(),
        content: payload.content,
        guestName: profile ? undefined : payload.guestName || "画廊访客",
        approved: data.approved ?? 1,
        createdAt: new Date().toISOString(),
        user: profile
          ? {
              id: profile.id,
              username: profile.name || "博主",
              avatar: profile.avatar || siteConfig.avatar || null,
            }
          : null,
      };
      if (newCm.approved === 1 || canManage) {
        setCommentsList((prev) => [newCm, ...prev]);
      }
      return {
        ok: true,
        message: data.message || "留言已发布",
      };
    }

    return { ok: true, message: "留言已发布" };
  };

  const handleApproveComment = async (commentId: number) => {
    await client.moments.approveComment(moment.id, commentId);
    setCommentsList((prev) =>
      prev.map((c) => (c.id === commentId ? { ...c, approved: 1 } : c))
    );
  };

  const handleDeleteComment = async (commentId: number) => {
    await client.moments.deleteComment(moment.id, commentId);
    setCommentsList((prev) => prev.filter((c) => c.id !== commentId));
  };

  return (
    <article
      onClick={handleCardClick}
      data-moment-expanded={expanded ? "true" : "false"}
      className={`group relative border-l-2 transition-all duration-200 cursor-pointer rounded-r-xl ${
        expanded
          ? "border-l-theme/65 bg-surface/85 px-4 py-5 sm:px-6 sm:py-6 shadow-sm"
          : "border-l-transparent hover:border-l-theme/30 hover:bg-surface/65 px-3.5 py-4 sm:px-5 sm:py-5"
      }`}
    >
      {/* 1. 顶部元信息行：作者、日期与轻量计数 */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
          <ImageWithFallback
            src={authorAvatar}
            alt={moment.user.username}
            className="h-5 w-5 rounded-full object-cover border border-hairline/80 shrink-0"
          />
          <span className="text-xs font-medium text-ink-muted whitespace-nowrap truncate max-w-[140px] sm:max-w-none">
            {moment.user.username}
          </span>
          <span className="text-ink-muted/40 select-none shrink-0" aria-hidden="true">·</span>
          <time
            className="font-mono text-xs text-ink-muted whitespace-nowrap shrink-0 tabular-nums"
            title={fullDateTooltip}
          >
            {timeago(parsedCreatedAt)}
          </time>
          <span
            className="hidden sm:inline font-mono text-xs text-ink-muted/75 whitespace-nowrap shrink-0 tabular-nums"
            title={fullDateTooltip}
          >
            {shortDate}
          </span>
        </div>

        <div className="flex items-center gap-3 shrink-0 text-ink-muted">
          {imageUrls.length > 0 ? (
            <span
              className="inline-flex items-center gap-1 font-mono text-xs text-ink-muted whitespace-nowrap shrink-0 tabular-nums"
              title={`包含 ${imageUrls.length} 张图片`}
            >
              <i className="ri-image-line text-xs" aria-hidden="true" />
              <span>{imageUrls.length}</span>
            </span>
          ) : null}

          <span
            className="inline-flex items-center gap-1 font-mono text-xs text-ink-muted whitespace-nowrap shrink-0 tabular-nums"
            title={`${commentCount} 条留言`}
          >
            <i className="ri-chat-3-line text-xs" aria-hidden="true" />
            <span>{commentCount}</span>
          </span>

          <button
            type="button"
            aria-expanded={expanded}
            aria-label={expanded ? "收起动态详情" : "展开动态详情"}
            onClick={(e) => {
              e.stopPropagation();
              setExpanded((prev) => !prev);
            }}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:text-theme hover:bg-canvas/80 transition-colors cursor-pointer"
          >
            <i
              className={`ri-arrow-down-s-line text-base transition-transform duration-200 ${
                expanded ? "rotate-180 text-theme" : ""
              }`}
              aria-hidden="true"
            />
          </button>
        </div>
      </div>

      {/* 2. 折叠态：折页便签摘要、标签胶囊与行内微缩图预览条 */}
      {!expanded ? (
        <div className="mt-2.5 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-2">
            <p className="font-medium text-[15px] text-ink leading-relaxed line-clamp-2 break-words">
              {plainExcerpt || (imageUrls.length > 0 ? `分享了 ${imageUrls.length} 张图片` : "空动态")}
            </p>

            {tags.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5" data-moment-tags="true">
                {tags.slice(0, 5).map((tag) => (
                  <span
                    key={tag}
                    className={`${getTagColorTheme(tag).meTagClass} whitespace-nowrap shrink-0`}
                  >
                    #{tag}
                  </span>
                ))}
              </div>
            ) : null}
          </div>

          {imageUrls.length > 0 ? (
            <div className="flex items-center gap-1.5 shrink-0" data-moment-thumbs="true">
              {imageUrls.slice(0, 3).map((url, idx) => (
                <ImageWithFallback
                  key={`${url}-${idx}`}
                  src={url}
                  alt=""
                  className="h-11 w-11 rounded-lg object-cover border border-hairline/80 bg-canvas shrink-0"
                />
              ))}
              {imageUrls.length > 3 ? (
                <span className="inline-flex h-11 w-9 items-center justify-center rounded-lg border border-hairline/80 bg-canvas font-mono text-xs text-ink-muted whitespace-nowrap shrink-0 tabular-nums">
                  +{imageUrls.length - 3}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : (
        /* 3. 展开态：完整 Markdown 正文、管理操作与可折叠留言区 */
        <div className="mt-3 pt-3.5 border-t border-hairline/65 ani-show-fast">
          <div className="text-[15px] leading-relaxed text-ink">
            <Markdown content={moment.content} />
          </div>

          <div className="mt-4 pt-3 border-t border-hairline/60 flex flex-wrap items-center justify-between gap-2 text-xs">
            <button
              type="button"
              onClick={() => setShowComments((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                showComments
                  ? "border-theme/40 bg-theme/10 text-theme"
                  : "border-hairline bg-canvas/60 text-ink-muted hover:text-ink hover:border-theme/35"
              }`}
            >
              <i className="ri-chat-3-line text-xs" aria-hidden="true" />
              <span>
                {showComments
                  ? "收起留言"
                  : commentCount > 0
                  ? `查看留言 (${commentCount})`
                  : "写条留言"}
              </span>
            </button>

            <div className="flex flex-wrap items-center gap-1.5">
              {canManage ? (
                <>
                  <button
                    type="button"
                    aria-label={t("edit")}
                    onClick={() => onEdit(moment)}
                    className="inline-flex items-center gap-1 rounded-lg border border-hairline bg-canvas/60 px-2.5 py-1 text-xs text-ink-muted hover:text-theme hover:border-theme/35 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    title="编辑此动态"
                  >
                    <i className="ri-edit-2-line text-xs" aria-hidden="true" />
                    <span>{t("edit", { defaultValue: "编辑" })}</span>
                  </button>
                  <button
                    type="button"
                    aria-label={t("delete.title")}
                    onClick={() => onDelete(moment.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-hairline bg-canvas/60 px-2.5 py-1 text-xs text-ink-muted hover:text-rose-500 hover:border-rose-400/40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    title="删除此动态"
                  >
                    <i className="ri-delete-bin-line text-xs" aria-hidden="true" />
                    <span>{t("delete.title", { defaultValue: "删除" })}</span>
                  </button>
                </>
              ) : null}

              <button
                type="button"
                onClick={() => setExpanded(false)}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-ink-muted hover:text-ink hover:bg-canvas/70 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <i className="ri-arrow-up-s-line text-sm" aria-hidden="true" />
                <span>收起</span>
              </button>
            </div>
          </div>

          {showComments ? (
            <div
              data-no-toggle="true"
              className="mt-3.5 rounded-xl border border-hairline/70 bg-canvas/55 p-3 sm:p-4 space-y-3 ani-show-fast"
            >
              {commentsList.length > 0 ? (
                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {commentsList.map((cm, index) => (
                    <UnifiedCommentItem
                      key={cm.id}
                      comment={cm as CommentData}
                      floorNumber={commentsList.length - index}
                      canManage={canManage}
                      onApprove={handleApproveComment}
                      onDelete={handleDeleteComment}
                      compact
                    />
                  ))}
                </div>
              ) : (
                <p className="text-xs text-ink-muted py-1.5 text-center">
                  暂无留言，欢迎留下第一句回复
                </p>
              )}

              <UnifiedCommentComposer
                profile={profile}
                onSubmit={handlePostComment}
                placeholder="回复这条日常随想...（支持 Markdown，含外链将进入审核）"
                submitLabel="发送留言"
                compact
              />
            </div>
          ) : null}
        </div>
      )}
    </article>
  );
}
