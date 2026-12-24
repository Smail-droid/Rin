import { normalizeCjkForSearch, type GdSearchResultItem } from "../../services/music-api";
import type { MusicTrack } from "../../components/music-player/types";
import { formatQualityTitle, getQualityBadgeClass, resolveTrackQuality } from "./types";

interface ExploreViewProps {
  isAdmin?: boolean;
  autoPersistR2: boolean;
  setAutoPersistR2: (val: boolean) => void;
  searchMode: "song" | "album";
  setSearchMode: (mode: "song" | "album") => void;
  searchKeyword: string;
  setSearchKeyword: (kw: string) => void;
  onSearch: (kw?: string) => void;
  isSearching: boolean;
  deepScanning: boolean;
  onDeepScanAndVerify: (pages?: number) => void;
  scanProgress: { totalFound: number; verified: number; excluded: number } | null;
  deepVerifiedTracks: MusicTrack[];
  onImportAllVerified: () => void;
  searchResults: GdSearchResultItem[];
  onBatchCollect: () => void;
  batchStatus: "idle" | "batching" | "done";
  resolvingId: string | number | null;
  onResolveAndPlay: (item: GdSearchResultItem, playNow: boolean) => void;
  playlist: MusicTrack[];
  feedbackMessage?: { type: "error" | "success" | "info"; text: string } | null;
}

export function ExploreView({
  isAdmin = false,
  autoPersistR2,
  setAutoPersistR2,
  searchMode,
  setSearchMode,
  searchKeyword,
  setSearchKeyword,
  onSearch,
  isSearching,
  deepScanning,
  onDeepScanAndVerify,
  scanProgress,
  deepVerifiedTracks,
  onImportAllVerified,
  searchResults,
  onBatchCollect,
  batchStatus,
  resolvingId,
  onResolveAndPlay,
  playlist,
  feedbackMessage = null,
}: ExploreViewProps) {
  return (
    <div className="flex flex-col gap-4 ani-show">
      <div className="rounded-2xl border border-hairline bg-surface p-4 sm:p-5 space-y-4">
        {/* 顶层切换与设置 */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-hairline">
          <div className="flex items-center gap-2">
            <i className="ri-compass-3-line text-theme" aria-hidden="true" />
            <h3 className="text-xs font-semibold text-ink">发现曲目</h3>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            {isAdmin ? (
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none text-[13px] text-ink-muted hover:text-ink transition">
                <input
                  type="checkbox"
                  checked={autoPersistR2}
                  onChange={(e) => setAutoPersistR2(e.target.checked)}
                  className="accent-theme cursor-pointer"
                />
                <span>收录时自动转存音廊</span>
              </label>
            ) : null}

            <div className="inline-flex items-center gap-1 rounded-xl border border-hairline bg-canvas/70 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setSearchMode("song")}
                className={`rounded-lg px-2.5 py-1 font-medium transition cursor-pointer ${
                  searchMode === "song"
                    ? "bg-elevated text-theme font-semibold shadow-sm"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                单曲
              </button>
              <button
                type="button"
                onClick={() => setSearchMode("album")}
                className={`rounded-lg px-2.5 py-1 font-medium transition cursor-pointer ${
                  searchMode === "album"
                    ? "bg-elevated text-theme font-semibold shadow-sm"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                专辑歌单
              </button>
            </div>
          </div>
        </div>

        {/* 搜索框与可用性嗅探 */}
        <div className="flex flex-col sm:flex-row gap-2.5 text-xs">
          <input
            type="text"
            value={searchKeyword}
            onChange={(e) => setSearchKeyword(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && onSearch()}
            placeholder={searchMode === "album" ? "输入专辑或歌单名称检索..." : "输入曲名或歌手名称检索..."}
            className="flex-1 rounded-xl border border-hairline bg-canvas/60 px-3.5 py-2 text-xs text-ink placeholder:text-ink-muted outline-none focus:border-theme transition"
          />
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onSearch()}
              disabled={isSearching || deepScanning}
              className="inline-flex items-center gap-1.5 rounded-xl border border-hairline bg-elevated px-4 py-2 text-xs font-semibold text-ink hover:border-theme/50 hover:text-theme disabled:opacity-50 transition cursor-pointer select-none"
            >
              {isSearching ? (
                <i className="ri-loader-4-line animate-spin" aria-hidden="true" />
              ) : (
                <i className="ri-search-line" aria-hidden="true" />
              )}
              <span>{isSearching ? "检索中…" : "搜索"}</span>
            </button>
            <button
              type="button"
              onClick={() => onDeepScanAndVerify(3)}
              disabled={deepScanning || isSearching}
              className="inline-flex items-center gap-1.5 rounded-xl bg-theme px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-theme-hover active:scale-95 disabled:opacity-50 transition cursor-pointer select-none"
              title="跨平台聚合搜索并核验音源可用性，自动剔除失效或翻唱杂源"
            >
              {deepScanning ? (
                <i className="ri-loader-4-line animate-spin" aria-hidden="true" />
              ) : (
                <i className="ri-shield-check-line" aria-hidden="true" />
              )}
              <span>{deepScanning ? "精选中…" : "多源精选"}</span>
            </button>
          </div>
        </div>

        {/* 操作状态反馈提示 */}
        {feedbackMessage ? (
          <div
            role={feedbackMessage.type === "error" ? "alert" : "status"}
            className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs ani-show ${
              feedbackMessage.type === "error"
                ? "border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400"
                : feedbackMessage.type === "success"
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                : "border-theme/25 bg-theme/[0.06] text-ink"
            }`}
          >
            <i
              className={
                feedbackMessage.type === "error"
                  ? "ri-error-warning-line text-sm shrink-0"
                  : feedbackMessage.type === "success"
                  ? "ri-checkbox-circle-line text-sm shrink-0"
                  : "ri-information-line text-sm shrink-0 text-theme"
              }
              aria-hidden="true"
            />
            <span className="min-w-0 break-words">{feedbackMessage.text}</span>
          </div>
        ) : null}

        {/* 校验进度与一键导入栏 */}
        {scanProgress ? (
          <div className="rounded-xl border border-theme/25 bg-theme/[0.06] p-3 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ani-show">
            <div className="flex items-center gap-2">
              {deepScanning ? (
                <i className="ri-loader-4-line animate-spin text-theme text-sm" aria-hidden="true" />
              ) : (
                <i className="ri-checkbox-circle-fill text-emerald-500 text-sm" aria-hidden="true" />
              )}
              <span className="text-ink">
                共探测 {scanProgress.totalFound} 首候选 ·{" "}
                <strong className="text-emerald-600 dark:text-emerald-400">{scanProgress.verified} 首可播</strong> ·{" "}
                <span className="text-ink-muted">已排除 {scanProgress.excluded} 首受限</span>
              </span>
            </div>
            {isAdmin && deepVerifiedTracks.length > 0 && !deepScanning ? (
              <button
                type="button"
                onClick={onImportAllVerified}
                className="inline-flex items-center gap-1.5 self-end sm:self-auto shrink-0 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 transition cursor-pointer"
              >
                <i className="ri-play-list-add-line" aria-hidden="true" />
                <span>全部加入清单 ({deepVerifiedTracks.length})</span>
              </button>
            ) : null}
          </div>
        ) : null}

        {/* 搜索结果列表 */}
        <div className="overflow-hidden rounded-xl border border-hairline bg-surface text-xs">
          <div className="flex items-center justify-between border-b border-hairline bg-canvas/50 px-3.5 py-2.5 text-ink-muted">
            <span className="font-mono text-xs">
              {searchResults.length > 0 ? `${searchResults.length} 条匹配` : "检索结果"}
            </span>
            {isAdmin && searchResults.length > 0 ? (
              <button
                type="button"
                onClick={onBatchCollect}
                disabled={batchStatus === "batching"}
                className="inline-flex items-center gap-1 text-xs font-semibold text-theme hover:underline cursor-pointer"
              >
                {batchStatus === "batching" ? <i className="ri-loader-4-line animate-spin" aria-hidden="true" /> : null}
                <span>
                  {batchStatus === "batching"
                    ? "正在收录…"
                    : batchStatus === "done"
                    ? "已收录"
                    : "批量收录前8首"}
                </span>
              </button>
            ) : null}
          </div>

          <div className="divide-y divide-hairline/70 max-h-[54vh] overflow-y-auto">
            {searchResults.length === 0 ? (
              <div className="py-16 text-center text-ink-muted flex flex-col items-center gap-2">
                <i className="ri-music-2-line text-2xl opacity-45" aria-hidden="true" />
                <span>输入曲名或歌手名称开始检索</span>
              </div>
            ) : (
              searchResults.map((item) => {
                const artistStr = Array.isArray(item.artist) ? item.artist.join(" / ") : item.artist;
                const isResolving = resolvingId === item.id;
                const normItemName = normalizeCjkForSearch(item.name);
                const normItemArtist = normalizeCjkForSearch(artistStr);
                const matchedTrack = playlist.find(
                  (t) =>
                    String(t.id) === `gd_${item.source}_${item.id}` ||
                    String(t.id) === String(item.id) ||
                    (normalizeCjkForSearch(t.name) === normItemName &&
                      normalizeCjkForSearch(t.artist) === normItemArtist),
                );
                const isQueued = Boolean(matchedTrack);
                const displayQuality =
                  item.quality || (matchedTrack ? resolveTrackQuality(matchedTrack) : null);

                return (
                  <div
                    key={`${item.source}-${item.id}`}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-ink/[0.025] transition"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {(item as any).pic ? (
                        <img src={(item as any).pic} alt="" className="h-9 w-9 rounded-lg object-cover shrink-0 border border-hairline" />
                      ) : (
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-theme/10 text-theme text-xs">
                          <i className="ri-music-fill" aria-hidden="true" />
                        </span>
                      )}
                      <div className="min-w-0 truncate">
                        <span className="block truncate text-xs font-semibold text-ink">{item.name}</span>
                        <span className="block truncate text-xs text-ink-muted">{artistStr}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {displayQuality ? (
                        <span
                          className={`rounded-md border px-1.5 py-0.5 font-mono text-xs font-semibold uppercase ${getQualityBadgeClass(displayQuality)}`}
                          title={formatQualityTitle(displayQuality)}
                        >
                          {displayQuality}
                        </span>
                      ) : null}
                      <span className="rounded-md border border-hairline bg-canvas/70 px-1.5 py-0.5 font-mono text-xs text-ink-muted">
                        {item.source}
                      </span>
                      <button
                        type="button"
                        onClick={() => onResolveAndPlay(item, true)}
                        disabled={isResolving}
                        className="inline-flex items-center gap-1 rounded-lg bg-theme/10 px-2.5 py-1 text-xs font-semibold text-theme hover:bg-theme/20 transition cursor-pointer"
                      >
                        {isResolving ? (
                          <i className="ri-loader-4-line animate-spin" aria-hidden="true" />
                        ) : (
                          <i className="ri-play-fill" aria-hidden="true" />
                        )}
                        <span>试听</span>
                      </button>
                      {isAdmin ? (
                        <button
                          type="button"
                          onClick={() => onResolveAndPlay(item, false)}
                          disabled={isResolving}
                          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                            isQueued
                              ? "bg-emerald-600 text-white"
                              : "border border-hairline bg-elevated text-ink hover:border-theme hover:text-theme"
                          }`}
                        >
                          <i className={isQueued ? "ri-check-line" : "ri-add-line"} aria-hidden="true" />
                          <span>{isQueued ? "已收录" : "收录"}</span>
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
