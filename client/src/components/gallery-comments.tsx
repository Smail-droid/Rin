import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { client } from "../app/runtime";
import { useAlert, useConfirm } from "./dialog";
import { timeago } from "../utils/timeago";
import { useSiteConfig } from "../hooks/useSiteConfig";
import { ProfileContext, type Profile } from "../state/profile";

/**
 * 本地离线首字纯色 SVG 头像（避免外链头像不稳定与花哨二次元随机昵称）
 */
const AVATAR_TONES = [
  { bg: "#e8eff5", fg: "#2a4d69" },
  { bg: "#f3e8ee", fg: "#6e2e4f" },
  { bg: "#e6f1e8", fg: "#255733" },
  { bg: "#ede9f6", fg: "#4b3575" },
  { bg: "#f5ece2", fg: "#6c4824" },
];

export function getGuestAvatarDataUri(seed: string): string {
  const clean = (seed || "访").trim();
  const ch = clean.charAt(0).toUpperCase() || "G";
  let hash = 0;
  for (let i = 0; i < clean.length; i++) {
    hash = (hash << 5) - hash + clean.charCodeAt(i);
    hash |= 0;
  }
  const tone = AVATAR_TONES[Math.abs(hash) % AVATAR_TONES.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="32" fill="${tone.bg}"/><text x="50%" y="53%" dominant-baseline="middle" text-anchor="middle" font-family="sans-serif" font-size="26" font-weight="600" fill="${tone.fg}">${encodeURIComponent(ch).replace(/%/g, "") ? ch.replace(/[<>&"']/g, "") : "G"}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const FALLBACK_ANIME_AVATAR = getGuestAvatarDataUri("访");

export type CommentData = {
  id: number;
  content: string;
  createdAt: Date | string;
  updatedAt?: Date | string;
  approved?: number;
  user?: {
    id: number;
    username: string;
    avatar: string | null;
    permission?: number | null;
  } | null;
  guestName?: string;
  guestEmail?: string;
  guestWebsite?: string;
};

export type UnifiedCommentSubmitPayload = {
  content: string;
  guestName?: string;
};

export type UnifiedCommentSubmitResult = {
  ok: boolean;
  message?: string;
  error?: string;
};

export type DanmakuTickerItem = {
  id: number;
  author: string;
  content: string;
};

function sanitizeDanmakuText(raw: string): string {
  if (!raw) return "";
  return raw
    .replace(/```[\s\S]*?```/g, " [代码片段] ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/[`*_>#~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * 统一画廊脚注弹幕轨 (DanmakuTicker)
 * - 直接消费已审核留言，零硬编码假句子
 * - 单行克制横流，不遮挡封面或正文；点击弹幕条目可直接跳转高亮对应留言楼层
 */
export function DanmakuTicker({
  items,
  enabled,
  onToggle,
  onSelectComment,
  speed = "normal",
  compact = false,
}: {
  items: DanmakuTickerItem[];
  enabled: boolean;
  onToggle: () => void;
  onSelectComment?: (commentId: number) => void;
  speed?: string;
  compact?: boolean;
}) {
  const cleanItems = useMemo(
    () =>
      items
        .map((it) => ({
          ...it,
          text: sanitizeDanmakuText(it.content).slice(0, 48),
        }))
        .filter((it) => it.text.length > 0),
    [items],
  );

  const durationSec = speed === "fast" ? "20s" : speed === "slow" ? "44s" : "30s";

  return (
    <div
      data-danmaku-ticker="true"
      className={`flex items-center gap-2.5 rounded-xl border border-[rgb(var(--rin-hairline-rgb))] bg-[rgb(var(--rin-surface-rgb))] ${
        compact ? "px-2.5 py-1.5" : "px-3 py-2"
      }`}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-pressed={enabled}
        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium shrink-0 transition-colors cursor-pointer ${
          enabled
            ? "bg-theme/12 text-theme"
            : "bg-[rgb(var(--rin-ink-rgb)/0.05)] text-[rgb(var(--rin-ink-muted-rgb))] hover:text-[rgb(var(--rin-ink-rgb))]"
        }`}
        title={enabled ? "关闭画廊弹幕轨" : "开启画廊弹幕轨"}
      >
        <i className={enabled ? "ri-chat-voice-line text-xs" : "ri-chat-off-line text-xs"} />
        <span>{enabled ? "弹幕" : "已静默"}</span>
      </button>

      {enabled && cleanItems.length > 0 ? (
        <div className="relative flex-1 min-w-0 overflow-hidden h-6 flex items-center">
          <div
            className="animate-marquee whitespace-nowrap flex items-center gap-3"
            style={{ animationDuration: durationSec }}
          >
            {[...cleanItems, ...cleanItems].map((dm, idx) => (
              <button
                key={`${dm.id}-${idx}`}
                type="button"
                onClick={() => onSelectComment?.(dm.id)}
                className="inline-flex items-center gap-1.5 rounded-full bg-[rgb(var(--rin-canvas-rgb))] border border-[rgb(var(--rin-hairline-rgb)/0.8)] px-2.5 py-0.5 text-[11px] text-[rgb(var(--rin-ink-rgb))] hover:border-theme/45 hover:text-theme transition-colors cursor-pointer shrink-0"
                title="点击定位至该条留言"
              >
                <span className="font-medium text-theme">{dm.author}:</span>
                <span className="text-[rgb(var(--rin-ink-muted-rgb))]">{dm.text}</span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <span className="text-[11px] text-[rgb(var(--rin-ink-muted-rgb))] truncate">
          {!enabled
            ? "弹幕已收起，所有交流均保留在下方留言板"
            : "发送一条留言，它将同步展示在画廊弹幕轨与下方留言板"}
        </span>
      )}
    </div>
  );
}

/**
 * 极简统一留言输入编辑器（文章与动态共用）
 */
export function UnifiedCommentComposer({
  profile: propProfile,
  onSubmit,
  placeholder = "写下你的想法、讨论或问候（支持 Markdown，Ctrl+Enter 发送）",
  submitLabel = "发送留言",
  compact = false,
}: {
  profile?: Profile | null;
  onSubmit: (payload: UnifiedCommentSubmitPayload) => Promise<UnifiedCommentSubmitResult>;
  placeholder?: string;
  submitLabel?: string;
  compact?: boolean;
}) {
  const contextProfile = useContext(ProfileContext);
  const profile = propProfile !== undefined ? propProfile : contextProfile;
  const { showAlert, AlertUI } = useAlert();
  const siteConfig = useSiteConfig();

  const [content, setContent] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const [nickname, setNickname] = useState(() => profile?.name || "画廊访客");

  useEffect(() => {
    if (profile?.name) {
      setNickname(profile.name);
    }
  }, [profile?.name]);

  const insertFormat = (before: string, after: string = "", placeholderText: string = "") => {
    const textarea = textareaRef.current;
    if (!textarea) {
      setContent((prev) => `${prev}${before}${placeholderText}${after}`);
      return;
    }
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selected = content.slice(start, end);
    const insertText = selected || placeholderText;
    const nextContent = content.slice(0, start) + before + insertText + after + content.slice(end);
    setContent(nextContent);
    setTimeout(() => {
      textarea.focus();
      const newCursorPos = selected ? start + before.length + selected.length + after.length : start + before.length;
      textarea.setSelectionRange(newCursorPos, newCursorPos + (selected ? 0 : placeholderText.length));
    }, 0);
  };

  const avatarUrl = useMemo(() => {
    if (profile) {
      return profile.avatar || siteConfig.avatar || getGuestAvatarDataUri(profile.name || "博主");
    }
    return getGuestAvatarDataUri(nickname);
  }, [profile, siteConfig.avatar, nickname]);

  const submitForm = async () => {
    if (!content.trim()) {
      showAlert("请输入你想留下的文字内容");
      return;
    }
    if (!profile && !nickname.trim()) {
      showAlert("请填写你的昵称");
      return;
    }

    setSubmitting(true);
    try {
      const payload: UnifiedCommentSubmitPayload = profile
        ? { content: content.trim() }
        : { content: content.trim(), guestName: nickname.trim() };

      const result = await onSubmit(payload);
      if (!result.ok) {
        showAlert(result.error || "发表留言失败");
      } else {
        setContent("");
        if (result.message) {
          setToastMsg(result.message);
          setTimeout(() => setToastMsg(null), 3500);
        }
      }
    } catch (err: any) {
      showAlert(err?.message || "发表异常");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitForm();
  };

  return (
    <div
      className={`rounded-2xl border border-[rgb(var(--rin-hairline-rgb))] bg-[rgb(var(--rin-surface-rgb))] ${
        compact ? "p-3" : "p-4 sm:p-5"
      }`}
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[rgb(var(--rin-hairline-rgb)/0.65)]">
          <div className="flex items-center gap-2.5">
            <img
              src={avatarUrl}
              alt={nickname}
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).src = FALLBACK_ANIME_AVATAR;
              }}
              className={`${compact ? "h-8 w-8" : "h-9 w-9"} rounded-full object-cover border border-[rgb(var(--rin-hairline-rgb))] shrink-0`}
            />

            <div className="flex items-center gap-2">
              {profile ? (
                <>
                  <span className="font-semibold text-xs sm:text-sm text-[rgb(var(--rin-ink-rgb))]">
                    {profile.name || "博主"}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-theme/12 text-theme text-[10px] font-medium">
                    {profile.permission ? "管理员" : "已登录"}
                  </span>
                </>
              ) : (
                <input
                  type="text"
                  autoComplete="nickname"
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  placeholder="输入你的称呼..."
                  className="font-medium text-xs sm:text-sm text-[rgb(var(--rin-ink-rgb))] bg-transparent outline-none border-b border-[rgb(var(--rin-hairline-rgb))] focus:border-theme px-1 py-0.5 max-w-[160px]"
                />
              )}
            </div>
          </div>

          {!compact ? (
            <span className="text-[11px] text-[rgb(var(--rin-ink-muted-rgb))] hidden sm:inline">
              留言与上方弹幕轨实时同步
            </span>
          ) : null}
        </div>

        <div className="flex flex-col rounded-xl border border-[rgb(var(--rin-hairline-rgb))] bg-[rgb(var(--rin-canvas-rgb)/0.6)] focus-within:border-theme transition-colors">
          <div className="flex flex-wrap items-center justify-between gap-1 px-2.5 py-1 border-b border-[rgb(var(--rin-hairline-rgb)/0.6)] text-[rgb(var(--rin-ink-muted-rgb))]">
            <div className="flex flex-wrap items-center gap-0.5">
              <button
                type="button"
                onClick={() => insertFormat("**", "**", "加粗文字")}
                className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-[rgb(var(--rin-ink-rgb)/0.05)] hover:text-theme transition"
                title="加粗 (**)"
              >
                <i className="ri-bold text-xs" />
              </button>
              <button
                type="button"
                onClick={() => insertFormat("> ", "\n", "引用内容")}
                className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-[rgb(var(--rin-ink-rgb)/0.05)] hover:text-theme transition"
                title="引用 (>)"
              >
                <i className="ri-double-quotes-l text-xs" />
              </button>
              <button
                type="button"
                onClick={() => insertFormat("`", "`", "code")}
                className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-[rgb(var(--rin-ink-rgb)/0.05)] hover:text-theme transition"
                title="行内代码 (`)"
              >
                <i className="ri-code-s-slash-line text-xs" />
              </button>
              <button
                type="button"
                onClick={() => insertFormat("```bash\n", "\n```", "echo 'Hello'")}
                className="flex h-7 items-center gap-1 px-2 rounded-lg hover:bg-[rgb(var(--rin-ink-rgb)/0.05)] hover:text-theme transition text-[11px] font-mono"
                title="代码块"
              >
                <i className="ri-terminal-box-line text-xs" />
                <span>Code</span>
              </button>
            </div>
            <span className="text-[10px] font-mono hidden sm:inline">Markdown</span>
          </div>

          <textarea
            ref={textareaRef}
            rows={compact ? 2 : 3}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                e.preventDefault();
                void submitForm();
              }
            }}
            placeholder={placeholder}
            className="w-full resize-y min-h-[72px] border-0 bg-transparent px-3 py-2 text-xs sm:text-[13px] leading-relaxed text-[rgb(var(--rin-ink-rgb))] placeholder:text-[rgb(var(--rin-ink-muted-rgb))] outline-none"
          />
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[11px] text-[rgb(var(--rin-ink-muted-rgb))] font-mono shrink-0">
              {content.length > 0 ? `${content.length} 字` : "Ctrl+Enter 发送"}
            </span>
            {toastMsg ? (
              <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400 truncate">{toastMsg}</span>
            ) : null}
          </div>

          <button
            type="submit"
            disabled={submitting || !content.trim()}
            className="inline-flex items-center justify-center gap-1.5 rounded-full bg-theme px-4 py-1.5 text-xs font-medium text-white hover:bg-theme-hover disabled:opacity-50 transition cursor-pointer shrink-0"
          >
            {submitting ? (
              <>
                <i className="ri-loader-4-line animate-spin" />
                <span>发送中…</span>
              </>
            ) : (
              <>
                <i className="ri-send-plane-line" />
                <span>{submitLabel}</span>
              </>
            )}
          </button>
        </div>
      </form>
      <AlertUI />
    </div>
  );
}

export function CommentContentRenderer({ content }: { content: string }) {
  if (!content.includes("```")) {
    return (
      <p className="text-xs sm:text-[13.5px] text-[rgb(var(--rin-ink-rgb))] leading-relaxed break-words whitespace-pre-wrap">
        {content}
      </p>
    );
  }

  const parts = content.split(/(```[\s\S]*?```)/g);
  return (
    <div className="text-xs sm:text-[13.5px] text-[rgb(var(--rin-ink-rgb))] leading-relaxed break-words space-y-2">
      {parts.map((part, index) => {
        if (part.startsWith("```") && part.endsWith("```")) {
          const lines = part.slice(3, -3).trim().split("\n");
          let lang = "";
          let codeLines = lines;
          if (lines.length > 0 && /^[a-zA-Z0-9_-]+$/.test(lines[0].trim())) {
            lang = lines[0].trim();
            codeLines = lines.slice(1);
          }
          const codeText = codeLines.join("\n");
          return (
            <div key={index} className="my-2 rounded-xl border border-[rgb(var(--rin-hairline-rgb))] overflow-hidden bg-neutral-900 text-neutral-100 font-mono text-xs">
              {lang ? (
                <div className="px-3 py-1 bg-white/5 border-b border-white/10 text-[10px] uppercase text-neutral-400">
                  {lang}
                </div>
              ) : null}
              <pre className="p-3 overflow-x-auto text-[11px] leading-relaxed">
                <code>{codeText}</code>
              </pre>
            </div>
          );
        }
        return part ? (
          <p key={index} className="whitespace-pre-wrap">{part}</p>
        ) : null;
      })}
    </div>
  );
}

/**
 * 极简统一留言条目卡片（参考 huilang.me 留白秩序）
 */
export function UnifiedCommentItem({
  comment,
  floorNumber,
  canManage,
  onApprove,
  onDelete,
  compact = false,
  highlighted = false,
}: {
  comment: CommentData;
  floorNumber?: number;
  canManage: boolean;
  onApprove?: (commentId: number) => Promise<void> | void;
  onDelete?: (commentId: number) => Promise<void> | void;
  compact?: boolean;
  highlighted?: boolean;
}) {
  const { showConfirm, ConfirmUI } = useConfirm();

  const commenterName = comment.user?.username || comment.guestName || "画廊访客";
  const avatarUrl = comment.user?.avatar || getGuestAvatarDataUri(commenterName);

  const containsUrl = /(https?:\/\/|[a-zA-Z0-9-]+\.(com|cn|net|org|top|xyz|cc|me|vip|io|moe))/i.test(comment.content || "");
  const isPending = comment.approved === 0;

  const handleDeleteClick = () => {
    if (!onDelete) return;
    showConfirm("删除留言确认", "确定要移除这条留言吗？", async () => {
      await onDelete(comment.id);
    });
  };

  return (
    <div
      id={`comment-${comment.id}`}
      className={`group flex items-start gap-3 border transition-colors ${
        compact ? "rounded-xl p-3" : "rounded-xl p-3.5 sm:p-4"
      } ${
        highlighted
          ? "border-theme ring-2 ring-theme/20 bg-theme/[0.04]"
          : isPending
          ? "border-amber-500/35 bg-amber-500/[0.05]"
          : "border-[rgb(var(--rin-hairline-rgb))] bg-[rgb(var(--rin-surface-rgb))]"
      }`}
    >
      <img
        src={avatarUrl}
        alt={commenterName}
        onError={(e) => {
          (e.currentTarget as HTMLImageElement).src = FALLBACK_ANIME_AVATAR;
        }}
        className="h-8 w-8 rounded-full object-cover border border-[rgb(var(--rin-hairline-rgb))] shrink-0 mt-0.5"
      />

      <div className="flex-1 min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-semibold text-xs text-[rgb(var(--rin-ink-rgb))] truncate max-w-[140px]">
              {commenterName}
            </span>
            {comment.user ? (
              <span className="px-1.5 py-0.2 rounded-full bg-theme/12 text-theme text-[10px] font-medium shrink-0">
                博主
              </span>
            ) : null}
            <span className="text-[11px] text-[rgb(var(--rin-ink-muted-rgb))] font-mono">
              {timeago(comment.createdAt)}
            </span>
            {isPending ? (
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 font-medium">
                待审核
              </span>
            ) : containsUrl ? (
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                含链接
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {floorNumber !== undefined ? (
              <span className="font-mono text-[11px] text-[rgb(var(--rin-ink-muted-rgb))]">
                #{floorNumber}
              </span>
            ) : null}
            {canManage && isPending && onApprove ? (
              <button
                type="button"
                onClick={() => void onApprove(comment.id)}
                className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25 font-medium text-[10px] transition cursor-pointer"
              >
                <i className="ri-check-line" />
                <span>通过</span>
              </button>
            ) : null}
            {canManage && onDelete ? (
              <button
                type="button"
                onClick={handleDeleteClick}
                className="opacity-70 sm:opacity-0 sm:group-hover:opacity-100 flex h-6 w-6 items-center justify-center rounded-lg text-[rgb(var(--rin-ink-muted-rgb))] hover:text-rose-500 hover:bg-rose-500/10 transition cursor-pointer"
                title="删除留言"
              >
                <i className="ri-delete-bin-line text-xs" />
              </button>
            ) : null}
          </div>
        </div>

        <CommentContentRenderer content={comment.content} />
      </div>

      <ConfirmUI />
    </div>
  );
}

/**
 * 全站文章/关于页统一留言与弹幕融合面板
 */
export function GalleryComments({
  feedId,
  enabled,
  profile,
}: {
  feedId: string;
  enabled: boolean;
  profile?: Profile | null;
}) {
  const siteConfig = useSiteConfig();
  const [comments, setComments] = useState<CommentData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>("");
  const [highlightedId, setHighlightedId] = useState<number | null>(null);
  const [danmakuEnabled, setDanmakuEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem("rin_poster_danmaku_enabled") !== "false";
    } catch {
      return true;
    }
  });
  const { showAlert, AlertUI } = useAlert();
  const feedIdNum = Number.parseInt(feedId, 10);

  const toggleDanmaku = () => {
    setDanmakuEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("rin_poster_danmaku_enabled", String(next));
      } catch {}
      return next;
    });
  };

  const loadComments = () => {
    if (Number.isNaN(feedIdNum)) return;
    client.comment.list(feedIdNum).then(({ data, error }) => {
      setLoading(false);
      if (error) {
        setError(error.value as string);
      } else if (data && Array.isArray(data)) {
        setComments(data as any);
      }
    });
  };

  useEffect(() => {
    loadComments();
  }, [feedId]);

  const approvedDanmakuItems = useMemo<DanmakuTickerItem[]>(
    () =>
      comments
        .filter((c) => c.approved !== 0)
        .map((c) => ({
          id: c.id,
          author: c.user?.username || c.guestName || "画廊访客",
          content: c.content,
        })),
    [comments],
  );

  const handleSelectDanmakuComment = (commentId: number) => {
    setHighlightedId(commentId);
    const target = document.getElementById(`comment-${commentId}`);
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    setTimeout(() => setHighlightedId((cur) => (cur === commentId ? null : cur)), 2200);
  };

  if (!enabled) return null;

  const handleSubmitFeedComment = async (payload: UnifiedCommentSubmitPayload): Promise<UnifiedCommentSubmitResult> => {
    const { error } = await client.comment.create(feedIdNum, payload);
    if (error) {
      return { ok: false, error: String(error.value || "发表留言失败") };
    }
    const containsUrl = /(https?:\/\/|[a-zA-Z0-9-]+\.(com|cn|net|org|top|xyz|cc|me|vip|io|moe))/i.test(payload.content);
    loadComments();
    return {
      ok: true,
      message: !profile && containsUrl
        ? "留言已提交，因包含外链将在审核后公开。"
        : "已同步上墙到弹幕与留言板",
    };
  };

  const handleApproveFeedComment = async (commentId: number) => {
    try {
      const res = await fetch(`/api/comment/${commentId}/approve`, { method: "PUT" });
      if (res.ok) {
        loadComments();
      } else {
        showAlert("审批操作失败，请重试");
      }
    } catch {
      showAlert("审批异常");
    }
  };

  const handleDeleteFeedComment = async (commentId: number) => {
    const { error } = await client.comment.delete(commentId);
    if (error) {
      showAlert(String(error.value || "删除失败"));
    } else {
      loadComments();
    }
  };

  return (
    <section className="w-full my-8 space-y-4">
      <div className="flex items-center justify-between gap-3 pb-3 border-b border-[rgb(var(--rin-hairline-rgb))]">
        <div>
          <h2 className="text-lg sm:text-xl font-bold text-[rgb(var(--rin-ink-rgb))] flex items-center gap-2">
            <span>留言与弹幕</span>
            <span className="text-xs font-mono font-normal text-[rgb(var(--rin-ink-muted-rgb))]">
              ({comments.length})
            </span>
          </h2>
          <p className="text-xs text-[rgb(var(--rin-ink-muted-rgb))] mt-0.5">
            留言板与弹幕实时互通，点击弹幕可定位原楼层
          </p>
        </div>
      </div>

      {/* 打通弹幕壁垒：直接消费当前留言流 */}
      <DanmakuTicker
        items={approvedDanmakuItems}
        enabled={danmakuEnabled}
        onToggle={toggleDanmaku}
        onSelectComment={handleSelectDanmakuComment}
        speed={siteConfig.danmakuSpeed}
      />

      <UnifiedCommentComposer profile={profile} onSubmit={handleSubmitFeedComment} />

      {loading ? (
        <div className="flex items-center justify-center py-8 text-xs text-[rgb(var(--rin-ink-muted-rgb))]">
          <i className="ri-loader-4-line animate-spin text-theme text-lg mr-2" />
          <span>加载留言中…</span>
        </div>
      ) : error ? (
        <div className="p-4 rounded-xl border border-rose-500/30 bg-rose-500/5 text-center text-xs text-rose-500">
          <p>{error}</p>
          <button onClick={loadComments} className="mt-1 text-theme underline font-medium">
            点击重试
          </button>
        </div>
      ) : comments.length === 0 ? (
        <div className="p-6 rounded-xl border border-dashed border-[rgb(var(--rin-hairline-rgb))] text-center text-xs text-[rgb(var(--rin-ink-muted-rgb))]">
          暂无留言，欢迎写下第一句交流
        </div>
      ) : (
        <div className="space-y-2.5">
          {comments.map((comment, index) => (
            <UnifiedCommentItem
              key={comment.id}
              comment={comment}
              floorNumber={comments.length - index}
              canManage={Boolean(profile?.permission)}
              onApprove={handleApproveFeedComment}
              onDelete={handleDeleteFeedComment}
              highlighted={highlightedId === comment.id}
            />
          ))}
        </div>
      )}

      <AlertUI />
    </section>
  );
}
