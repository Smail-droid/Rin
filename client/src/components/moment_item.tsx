import { useContext, useState } from "react";
import { useTranslation } from "react-i18next";
import { Markdown } from "./markdown";
import { timeago } from "../utils/timeago";
import { ImageWithFallback } from "./image-with-fallback";
import { useSiteConfig } from "../hooks/useSiteConfig";
import { client } from "../app/runtime";
import { ProfileContext } from "../state/profile";
import {
  DanmakuTicker,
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

interface Moment {
  id: number;
  content: string;
  createdAt: Date;
  updatedAt: Date;
  comments?: MomentComment[];
  commentsCount?: number;
  user: {
    id: number;
    username: string;
    avatar: string;
  };
}

export function MomentItem({
  moment,
  onDelete,
  onEdit,
  canManage,
}: {
  moment: Moment;
  onDelete: (id: number) => void;
  onEdit: (moment: Moment) => void;
  canManage: boolean;
}) {
  const { t } = useTranslation();
  const siteConfig = useSiteConfig();
  const profile = useContext(ProfileContext);
  const { createdAt, updatedAt } = moment;
  const [liked, setLiked] = useState(false);
  const [likeCount, setLikeCount] = useState(0);

  // 弹幕与留言统一展开状态
  const [danmakuEnabled, setDanmakuEnabled] = useState(true);
  const [showComments, setShowComments] = useState(false);
  const [highlightedCommentId, setHighlightedCommentId] = useState<number | null>(null);

  const [commentsList, setCommentsList] = useState<MomentComment[]>(
    Array.isArray(moment.comments) ? moment.comments : []
  );

  const authorAvatar =
    moment.user.avatar && moment.user.avatar.trim().length > 0
      ? moment.user.avatar
      : siteConfig.avatar || "/avatar.png";

  const toggleLike = () => {
    setLiked((prev) => !prev);
    setLikeCount((prev) => (liked ? Math.max(0, prev - 1) : prev + 1));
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
    setCommentsList((p) =>
      p.map((c) => (c.id === commentId ? { ...c, approved: 1 } : c))
    );
  };

  const handleDeleteComment = async (commentId: number) => {
    await client.moments.deleteComment(moment.id, commentId);
    setCommentsList((p) => p.filter((c) => c.id !== commentId));
  };

  const approvedComments = commentsList.filter((c) => c.approved === 1);
  const danmakuItems = approvedComments.map((cm) => ({
    id: cm.id,
    author: cm.user?.username || cm.guestName || "访客",
    content: cm.content,
  }));

  const handleSelectDanmaku = (commentId: number) => {
    setShowComments(true);
    setHighlightedCommentId(commentId);
    setTimeout(() => {
      document.getElementById(`comment-${commentId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 60);
    setTimeout(() => setHighlightedCommentId((cur) => (cur === commentId ? null : cur)), 2200);
  };

  return (
    <article className="group relative break-inside-avoid flex flex-col justify-between rounded-2xl border border-[rgb(var(--rin-hairline-rgb))] bg-[rgb(var(--rin-surface-rgb))] p-4 sm:p-5 transition-colors hover:border-theme/35">
      {/* 1. Header: 简洁头像、昵称与发表时间 */}
      <div className="flex items-center justify-between gap-3 mb-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <ImageWithFallback
            src={authorAvatar}
            alt={moment.user.username}
            className="h-8 w-8 rounded-full object-cover border border-[rgb(var(--rin-hairline-rgb))] shrink-0"
          />
          <div className="min-w-0 flex items-center gap-2">
            <span className="font-bold text-xs t-primary truncate">
              {moment.user.username}
            </span>
            <span
              className="font-mono text-[10px] text-neutral-400 shrink-0"
              title={new Date(createdAt).toLocaleString()}
            >
              {createdAt === updatedAt ? timeago(createdAt) : t("feed_card.published$time", { time: timeago(createdAt) })}
            </span>
          </div>
        </div>

        {canManage ? (
          <div className="flex items-center gap-1 shrink-0 opacity-70 group-hover:opacity-100 transition-opacity">
            <button
              type="button"
              aria-label={t("edit")}
              onClick={() => onEdit(moment)}
              className="h-6 w-6 rounded-lg flex items-center justify-center text-neutral-400 hover:text-theme hover:bg-theme/10 transition cursor-pointer"
              title="编辑此动态"
            >
              <i className="ri-edit-2-line text-xs" />
            </button>
            <button
              type="button"
              aria-label={t("delete.title")}
              onClick={() => onDelete(moment.id)}
              className="h-6 w-6 rounded-lg flex items-center justify-center text-neutral-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition cursor-pointer"
              title="删除此动态"
            >
              <i className="ri-delete-bin-line text-xs" />
            </button>
          </div>
        ) : null}
      </div>

      {/* 2. Content: 紧凑纯净 Markdown 正文 */}
      <div className="flex-1 text-xs leading-normal sm:leading-relaxed text-neutral-800 dark:text-neutral-200 pl-0.5 my-1">
        <Markdown content={moment.content} />
      </div>

      {/* 3. Footer: 弹幕与留言互通条 + 操作按钮 */}
      <div className="mt-3 pt-2.5 border-t border-[rgb(var(--rin-hairline-rgb)/0.65)] space-y-2.5 text-xs">
        {approvedComments.length > 0 ? (
          <DanmakuTicker
            items={danmakuItems}
            enabled={danmakuEnabled}
            onToggle={() => setDanmakuEnabled((p) => !p)}
            onSelectComment={handleSelectDanmaku}
            speed={siteConfig.danmakuSpeed}
            compact
          />
        ) : null}

        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setShowComments((p) => !p)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] transition select-none cursor-pointer ${
              showComments
                ? "bg-theme text-white font-medium"
                : "bg-[rgb(var(--rin-ink-rgb)/0.05)] text-[rgb(var(--rin-ink-muted-rgb))] hover:text-theme"
            }`}
          >
            <i className="ri-chat-3-line" />
            <span>{commentsList.length > 0 ? `${commentsList.length} 留言 / 弹幕` : "留言 / 发弹幕"}</span>
          </button>

          <button
            type="button"
            onClick={toggleLike}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] transition select-none cursor-pointer ${
              liked
                ? "bg-rose-500/12 text-rose-500 font-medium"
                : "bg-[rgb(var(--rin-ink-rgb)/0.05)] text-[rgb(var(--rin-ink-muted-rgb))] hover:text-rose-500"
            }`}
          >
            <i className={liked ? "ri-heart-fill text-rose-500" : "ri-heart-line"} />
            <span>{liked ? likeCount || 1 : "共鸣"}</span>
          </button>
        </div>
      </div>

      {/* 4. 统一画廊留言板（提交即同步弹幕） */}
      {showComments ? (
        <div className="mt-3 pt-3 border-t border-[rgb(var(--rin-hairline-rgb)/0.65)] space-y-3 ani-show">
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
                  highlighted={highlightedCommentId === cm.id}
                  compact
                />
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-[rgb(var(--rin-ink-muted-rgb))] py-1 text-center">暂无留言，发一条即可同步飘上弹幕轨</p>
          )}

          <UnifiedCommentComposer
            profile={profile}
            onSubmit={handlePostComment}
            placeholder="发送留言并同步上弹幕...（支持 Markdown）"
            submitLabel="发送"
            compact
          />
        </div>
      ) : null}
    </article>
  );
}
