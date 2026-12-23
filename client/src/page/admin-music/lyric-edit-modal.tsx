import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { MusicTrack } from "../../components/music-player/types";
import {
  autoMatchLyricForTrack,
  countLrcTimestampLines,
  extractLyricSearchTarget,
  gdMusicService,
  type GdSearchResultItem,
} from "../../services/music-api";

export interface LyricEditModalProps {
  targetTrack: MusicTrack | null;
  onClose: () => void;
  onSave: (track: MusicTrack, nextLyric: string) => void | Promise<void>;
}

const LYRIC_SEARCH_SOURCES = [
  { id: "all", label: "全网聚合" },
  { id: "netease", label: "网易云" },
  { id: "tencent", label: "QQ音乐" },
  { id: "kugou", label: "酷狗" },
  { id: "kuwo", label: "酷我" },
  { id: "joox", label: "JOOX" },
] as const;

function formatCandidateArtist(artist: string[] | string): string {
  return Array.isArray(artist) ? artist.join(" / ") : String(artist || "群星");
}

function buildDefaultKeyword(track: MusicTrack): string {
  const { cleanName, cleanArtist } = extractLyricSearchTarget(track);
  return [cleanName || track.name, cleanArtist].filter(Boolean).join(" ").trim();
}

export function LyricEditModal({ targetTrack, onClose, onSave }: LyricEditModalProps) {
  const [keyword, setKeyword] = useState("");
  const [source, setSource] = useState<string>("all");
  const [candidates, setCandidates] = useState<GdSearchResultItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [autoMatching, setAutoMatching] = useState(false);
  const [selectedCandidate, setSelectedCandidate] = useState<GdSearchResultItem | null>(null);
  const [candidateLyric, setCandidateLyric] = useState("");
  const [loadingCandidate, setLoadingCandidate] = useState(false);
  const [editorLyric, setEditorLyric] = useState("");
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const candidateSeqRef = useRef(0);
  const targetTrackId = targetTrack?.id;
  const targetTrackName = targetTrack?.name || "";
  const targetTrackArtist = targetTrack?.artist || "";
  const targetTrackLyric = targetTrack?.lyric || "";

  useEffect(() => {
    if (!targetTrack) return;
    candidateSeqRef.current += 1;
    setKeyword(buildDefaultKeyword(targetTrack));
    setSource("all");
    setCandidates([]);
    setSelectedCandidate(null);
    setCandidateLyric("");
    setLoadingCandidate(false);
    setSearching(false);
    setAutoMatching(false);
    setEditorLyric(targetTrack.lyric || "");
    setStatusNotice(null);
    setSaving(false);
  }, [targetTrackId, targetTrackName, targetTrackArtist, targetTrackLyric]);

  useEffect(() => {
    if (!targetTrack) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [targetTrack, onClose]);

  const currentLrcCount = useMemo(
    () => countLrcTimestampLines(targetTrack?.lyric || ""),
    [targetTrack?.lyric],
  );

  const editorLrcCount = useMemo(() => countLrcTimestampLines(editorLyric), [editorLyric]);

  const candidateLrcCount = useMemo(
    () => countLrcTimestampLines(candidateLyric),
    [candidateLyric],
  );

  if (!targetTrack || typeof document === "undefined") return null;

  const handleSearchCandidates = async () => {
    const q = keyword.trim();
    if (!q) return;
    setSearching(true);
    setStatusNotice(null);
    try {
      const items = await gdMusicService.search(q, source, 1, 12);
      setCandidates(items);
      if (items.length === 0) {
        setStatusNotice(`未检索到与「${q}」匹配的候选曲目`);
      }
    } catch (err) {
      console.warn("[LyricEditModal] Search candidates failed:", err);
      setStatusNotice("检索歌词候选失败，请稍后重试");
    } finally {
      setSearching(false);
    }
  };

  const handleSelectCandidate = async (item: GdSearchResultItem) => {
    setSelectedCandidate(item);
    setCandidateLyric("");
    setStatusNotice(null);
    const lyricId = item.lyric_id || item.id;
    if (!lyricId) {
      setLoadingCandidate(false);
      setStatusNotice("该候选曲目暂无歌词 ID");
      return;
    }

    const seq = ++candidateSeqRef.current;
    setLoadingCandidate(true);
    try {
      const lyric = await gdMusicService.getSongLyric(lyricId, item.source);
      if (candidateSeqRef.current !== seq) return;
      setCandidateLyric(lyric || "");
      if (!lyric?.trim()) {
        setStatusNotice(`「${item.name}」暂未返回可用歌词`);
      }
    } catch (err) {
      if (candidateSeqRef.current !== seq) return;
      console.warn("[LyricEditModal] Fetch candidate lyric failed:", err);
      setStatusNotice("拉取候选歌词失败，请尝试切换其他候选");
    } finally {
      if (candidateSeqRef.current === seq) {
        setLoadingCandidate(false);
      }
    }
  };

  const handleAutoMatch = async () => {
    setAutoMatching(true);
    setStatusNotice(null);
    const defaultKw = buildDefaultKeyword(targetTrack);
    const trimmedKw = keyword.trim();
    const matchTarget =
      trimmedKw && trimmedKw !== defaultKw
        ? { ...targetTrack, name: trimmedKw, artist: "" }
        : targetTrack;

    try {
      const result = await autoMatchLyricForTrack(matchTarget);
      if (result?.lyric) {
        setCandidateLyric(result.lyric);
        setEditorLyric(result.lyric);
        const infoParts = [result.matchedTitle, result.matchedArtist, result.matchedSource?.toUpperCase()]
          .filter(Boolean)
          .join(" · ");
        setStatusNotice(infoParts ? `已自动匹配：${infoParts}` : "已自动匹配到可用歌词");
      } else {
        setStatusNotice("未自动匹配到可用歌词，可调整关键词后手动搜索候选");
      }
    } catch (err) {
      console.warn("[LyricEditModal] Auto match failed:", err);
      setStatusNotice("自动匹配歌词失败，请稍后重试");
    } finally {
      setAutoMatching(false);
    }
  };

  const handleApplyCandidateToEditor = () => {
    if (!candidateLyric.trim()) return;
    setEditorLyric(candidateLyric);
    setStatusNotice("已将候选歌词填入编辑区");
  };

  const handleClearEditor = () => {
    setEditorLyric("");
    setStatusNotice("已清空编辑区，点击「保存并应用」即可生效");
  };

  const handleSaveClick = () => {
    const result = onSave(targetTrack, editorLyric);
    if (result && typeof (result as Promise<void>).then === "function") {
      setSaving(true);
      void (result as Promise<void>).finally(() => {
        setSaving(false);
      });
    }
  };

  return createPortal(
    <div
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="搜索与编辑歌词"
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 ani-show"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden rounded-2xl border border-hairline bg-surface text-ink shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-hairline px-5 py-3.5">
          <div className="min-w-0">
            <h4 className="flex items-center gap-2 text-sm font-semibold text-ink truncate">
              <i className="ri-file-music-line text-theme shrink-0" aria-hidden="true" />
              <span className="truncate">
                歌词匹配与编辑 · {targetTrack.name}
                {targetTrack.artist ? ` - ${targetTrack.artist}` : ""}
              </span>
            </h4>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭歌词编辑弹窗"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:bg-ink/[0.06] hover:text-ink transition cursor-pointer"
          >
            <i className="ri-close-line text-lg" aria-hidden="true" />
          </button>
        </div>

        {/* Top search bar */}
        <div className="border-b border-hairline bg-canvas/50 px-5 py-3 space-y-2">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <i
                className="ri-search-line pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-ink-muted"
                aria-hidden="true"
              />
              <input
                type="text"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void handleSearchCandidates();
                  }
                }}
                aria-label="搜索歌词关键词"
                placeholder="输入歌名、歌手搜索歌词..."
                className="w-full rounded-xl border border-hairline bg-surface pl-8 pr-3 py-2 text-xs text-ink placeholder:text-ink-muted outline-none focus:border-theme transition"
              />
            </div>

            <select
              value={source}
              onChange={(e) => setSource(e.target.value)}
              aria-label="选择歌词音源"
              className="rounded-xl border border-hairline bg-surface px-3 py-2 text-xs text-ink outline-none focus:border-theme cursor-pointer shrink-0"
            >
              {LYRIC_SEARCH_SOURCES.map((src) => (
                <option key={src.id} value={src.id}>
                  {src.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => void handleSearchCandidates()}
              disabled={searching || !keyword.trim()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-theme px-3.5 py-2 text-xs font-semibold text-white hover:bg-theme-hover disabled:opacity-45 transition cursor-pointer whitespace-nowrap shrink-0"
            >
              {searching ? (
                <i className="ri-loader-4-line animate-spin text-xs" aria-hidden="true" />
              ) : (
                <i className="ri-search-line text-xs" aria-hidden="true" />
              )}
              <span>{searching ? "搜索中..." : "搜索候选"}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleAutoMatch()}
              disabled={autoMatching}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-theme/30 bg-theme/[0.08] px-3.5 py-2 text-xs font-semibold text-theme hover:bg-theme/[0.14] disabled:opacity-45 transition cursor-pointer whitespace-nowrap shrink-0"
            >
              {autoMatching ? (
                <i className="ri-loader-4-line animate-spin text-xs" aria-hidden="true" />
              ) : (
                <i className="ri-sparkling-line text-xs" aria-hidden="true" />
              )}
              <span>{autoMatching ? "匹配中..." : "自动匹配"}</span>
            </button>
          </div>

          {statusNotice ? (
            <p className="text-xs text-theme font-medium" role="status">
              {statusNotice}
            </p>
          ) : null}
        </div>

        {/* Body: Candidate list + Compare & Edit area */}
        <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left: Candidate List */}
          <div className="lg:col-span-4 flex flex-col gap-2 min-h-0">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-ink">候选歌曲列表</span>
              <span className="font-mono text-xs text-ink-muted">{candidates.length} 首</span>
            </div>

            <div className="flex-1 max-h-60 lg:max-h-[380px] overflow-y-auto rounded-xl border border-hairline bg-canvas/50 p-1.5 space-y-1">
              {candidates.length === 0 ? (
                <div className="py-10 px-3 text-center text-xs text-ink-muted">
                  点击上方「搜索候选」或「自动匹配」查找可用歌词版本
                </div>
              ) : (
                candidates.map((item, idx) => {
                  const isSelected =
                    selectedCandidate &&
                    selectedCandidate.id === item.id &&
                    selectedCandidate.source === item.source;
                  const artistStr = formatCandidateArtist(item.artist);
                  const metaLine = [
                    item.name,
                    artistStr,
                    item.album || "未知专辑",
                    item.source.toUpperCase(),
                  ].join(" · ");

                  return (
                    <button
                      key={`${item.source}-${item.id}-${idx}`}
                      type="button"
                      onClick={() => void handleSelectCandidate(item)}
                      className={`w-full rounded-lg border px-2.5 py-2 text-left transition cursor-pointer ${
                        isSelected
                          ? "border-theme bg-theme/[0.08] text-ink"
                          : "border-transparent hover:border-hairline hover:bg-surface text-ink"
                      }`}
                    >
                      <span className="block truncate text-xs font-semibold text-ink">
                        {item.name}
                      </span>
                      <span className="mt-0.5 block truncate text-xs text-ink-muted">
                        {metaLine}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right: Side-by-side Compare & Editor */}
          <div className="lg:col-span-8 flex flex-col gap-3 min-w-0">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {/* Current track lyric preview */}
              <div className="flex flex-col rounded-xl border border-hairline bg-canvas/50 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-ink">当前曲目歌词</span>
                  <span className="rounded-md border border-hairline bg-surface px-2 py-0.5 font-mono text-xs text-ink-muted">
                    {targetTrack.lyric?.trim()
                      ? `${currentLrcCount} 行带时间轴 LRC`
                      : "暂无歌词"}
                  </span>
                </div>
                <pre className="h-32 overflow-y-auto whitespace-pre-wrap break-words rounded-lg border border-hairline bg-surface p-2.5 font-mono text-xs text-ink-muted">
                  {targetTrack.lyric?.trim() || "当前曲目暂无歌词，可在右侧匹配并编辑保存。"}
                </pre>
              </div>

              {/* Candidate lyric preview */}
              <div className="flex flex-col rounded-xl border border-hairline bg-canvas/50 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-ink truncate">
                    {selectedCandidate ? `候选预览 · ${selectedCandidate.name}` : "候选预览"}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {candidateLyric.trim() ? (
                      <span className="rounded-md bg-theme/10 px-2 py-0.5 font-mono text-xs text-theme">
                        {candidateLrcCount} 行 LRC
                      </span>
                    ) : null}
                    <button
                      type="button"
                      onClick={handleApplyCandidateToEditor}
                      disabled={!candidateLyric.trim() || loadingCandidate}
                      className="rounded-lg bg-theme px-2.5 py-1 text-xs font-semibold text-white hover:bg-theme-hover disabled:opacity-40 transition cursor-pointer"
                    >
                      使用此候选
                    </button>
                  </div>
                </div>
                <div className="h-32 overflow-y-auto rounded-lg border border-hairline bg-surface p-2.5 font-mono text-xs text-ink">
                  {loadingCandidate ? (
                    <div className="flex h-full items-center justify-center gap-1.5 text-ink-muted">
                      <i className="ri-loader-4-line animate-spin" aria-hidden="true" />
                      <span>正在加载候选歌词...</span>
                    </div>
                  ) : candidateLyric.trim() ? (
                    <pre className="whitespace-pre-wrap break-words font-mono text-xs text-ink">
                      {candidateLyric}
                    </pre>
                  ) : (
                    <div className="flex h-full items-center justify-center text-center text-ink-muted">
                      点击左侧候选曲目即可在此对比歌词内容
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Lyric Editor */}
            <div className="flex flex-col space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="lyric-editor-textarea" className="text-xs font-semibold text-ink">
                  歌词编辑区
                </label>
                <span className="rounded-md bg-theme/10 px-2 py-0.5 font-mono text-xs font-medium text-theme">
                  {editorLrcCount} 行带时间轴 LRC
                </span>
              </div>
              <textarea
                id="lyric-editor-textarea"
                value={editorLyric}
                onChange={(e) => setEditorLyric(e.target.value)}
                rows={7}
                placeholder="支持标准 LRC 格式，例如：[00:12.34] 晚风轻踩着云朵"
                className="w-full rounded-xl border border-hairline bg-canvas/60 px-3 py-2.5 font-mono text-xs text-ink placeholder:text-ink-muted outline-none focus:border-theme transition resize-y"
              />
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 border-t border-hairline px-5 py-3.5 text-xs">
          <button
            type="button"
            onClick={handleClearEditor}
            className="inline-flex items-center gap-1 rounded-xl border border-hairline bg-canvas px-3 py-1.5 font-medium text-ink-muted hover:border-rose-500/40 hover:text-rose-500 transition cursor-pointer"
          >
            <i className="ri-delete-bin-line" aria-hidden="true" />
            <span>清空歌词</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-hairline bg-surface px-3.5 py-1.5 font-medium text-ink-muted hover:text-ink transition cursor-pointer"
            >
              取消
            </button>
            <button
              type="button"
              onClick={handleSaveClick}
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-theme px-4 py-1.5 font-semibold text-white shadow-sm hover:bg-theme-hover disabled:opacity-45 transition cursor-pointer"
            >
              {saving ? <i className="ri-loader-4-line animate-spin" aria-hidden="true" /> : null}
              <span>保存并应用</span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
