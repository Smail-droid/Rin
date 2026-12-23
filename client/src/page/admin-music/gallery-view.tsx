import { useState, useEffect, useMemo, type Dispatch, type SetStateAction } from "react";
import type { R2MusicFileItem } from "../../services/music-api";
import type { MusicTrack } from "../../components/music-player/types";
import { VinylDiscArt } from "../../components/music-player/vinyl-disc-art";
import { buildTrackFromR2File, cleanDisplayTitle, findTrackForR2File } from "./types";

interface GalleryViewProps {
  displayLayout: "grid" | "list";
  setDisplayLayout: (layout: "grid" | "list") => void;
  gridColumns: 6 | 8 | 10;
  setGridColumns: (cols: 6 | 8 | 10) => void;
  r2Files: R2MusicFileItem[];
  filteredR2Files: R2MusicFileItem[];
  searchR2Query: string;
  setSearchR2Query: (q: string) => void;
  sortR2By: "newest" | "largest" | "name";
  setSortR2By: (sort: "newest" | "largest" | "name") => void;
  selectedR2Keys: Set<string>;
  setSelectedR2Keys: Dispatch<SetStateAction<Set<string>>>;
  editingR2Key: string | null;
  setEditingR2Key: (k: string | null) => void;
  editingR2Name: string;
  setEditingR2Name: (n: string) => void;
  onSaveRenameR2: (key: string) => void;
  autoFetchingAllCovers: boolean;
  onAutoFetchAllMissingCovers: () => void;
  onBatchImportR2Selected: () => void;
  onImportAllR2ToQueue: () => void;
  onImportR2ToQueue: (file: R2MusicFileItem) => void;
  onDeleteR2PhysicalFile: (file: R2MusicFileItem) => void;
  onOpenCoverModal: (file: R2MusicFileItem) => void;
  onOpenLyricModal?: (track: MusicTrack) => void;
  onTriggerUploadClick?: () => void;
  onRefreshR2?: () => void;
  loadingR2?: boolean;
  playlist: MusicTrack[];
  currentTrack: MusicTrack | null;
  isPlaying: boolean;
  onPlayTrack: (track: MusicTrack) => void;
  onPauseTrack: () => void;
}

export function GalleryView({
  displayLayout,
  setDisplayLayout,
  gridColumns,
  setGridColumns,
  r2Files,
  filteredR2Files,
  searchR2Query,
  setSearchR2Query,
  sortR2By,
  setSortR2By,
  selectedR2Keys,
  setSelectedR2Keys,
  editingR2Key,
  setEditingR2Key,
  editingR2Name,
  setEditingR2Name,
  onSaveRenameR2,
  autoFetchingAllCovers,
  onAutoFetchAllMissingCovers,
  onBatchImportR2Selected,
  onImportAllR2ToQueue,
  onImportR2ToQueue,
  onDeleteR2PhysicalFile,
  onOpenCoverModal,
  onOpenLyricModal,
  onRefreshR2,
  loadingR2 = false,
  playlist,
  currentTrack,
  isPlaying,
  onPlayTrack,
  onPauseTrack,
}: GalleryViewProps) {
  const missingCoversCount = r2Files.filter((f) => !f.pic || f.pic.trim() === "").length;

  const pageSize = useMemo(() => {
    if (displayLayout === "list") return 20;
    if (gridColumns === 10) return 20;
    if (gridColumns === 8) return 16;
    return 18;
  }, [displayLayout, gridColumns]);

  const [currentPage, setCurrentPage] = useState<number>(1);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchR2Query, sortR2By, pageSize]);

  const totalPages = Math.max(1, Math.ceil(filteredR2Files.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const startIndex = (safePage - 1) * pageSize;
  const paginatedR2Files = filteredR2Files.slice(startIndex, startIndex + pageSize);

  const handlePageChange = (page: number) => {
    setCurrentPage(page);
    const container = document.getElementById("gallery-tracks-container");
    if (container) {
      container.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const getPageNumbers = (current: number, total: number): (number | string)[] => {
    if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
    if (current <= 4) return [1, 2, 3, 4, 5, "...", total];
    if (current >= total - 3) return [1, "...", total - 4, total - 3, total - 2, total - 1, total];
    return [1, "...", current - 1, current, current + 1, "...", total];
  };

  return (
    <div className="flex flex-col gap-4">
      {/* 搜索与工具控制栏 */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-hairline bg-surface px-3 py-2">
        <div className="flex flex-1 flex-wrap items-center gap-2 min-w-0">
          {onRefreshR2 ? (
            <button
              type="button"
              onClick={onRefreshR2}
              disabled={loadingR2}
              className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-hairline bg-elevated text-ink-muted hover:border-theme/50 hover:text-theme transition shrink-0 cursor-pointer"
              title="刷新资产库"
              aria-label="刷新资产库"
            >
              <i className={`ri-refresh-line text-sm ${loadingR2 ? "animate-spin text-theme" : ""}`} aria-hidden="true" />
            </button>
          ) : null}

          <div className="relative flex-1 min-w-[160px] max-w-xs">
            <i className="ri-search-line pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted text-xs" aria-hidden="true" />
            <input
              type="text"
              value={searchR2Query}
              onChange={(e) => setSearchR2Query(e.target.value)}
              placeholder="检索曲名、歌手..."
              className="w-full rounded-xl border border-hairline bg-canvas/60 pl-8 pr-7 py-1.5 text-xs text-ink placeholder:text-ink-muted outline-none focus:border-theme transition"
            />
            {searchR2Query ? (
              <button
                type="button"
                onClick={() => setSearchR2Query("")}
                aria-label="清空检索"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink cursor-pointer"
              >
                <i className="ri-close-line text-sm" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <select
            value={sortR2By}
            onChange={(e) => setSortR2By(e.target.value as "newest" | "largest" | "name")}
            className="h-8 rounded-xl border border-hairline bg-elevated px-2.5 py-1 text-xs text-ink outline-none focus:border-theme cursor-pointer shrink-0"
          >
            <option value="newest">最新上传</option>
            <option value="largest">文件大小</option>
            <option value="name">曲名排序</option>
          </select>

          <div className="inline-flex items-center gap-0.5 rounded-xl border border-hairline bg-canvas/70 p-0.5 text-xs shrink-0">
            <button
              type="button"
              onClick={() => setDisplayLayout("grid")}
              className={`rounded-lg p-1.5 transition cursor-pointer ${
                displayLayout === "grid" ? "bg-elevated text-theme shadow-sm" : "text-ink-muted hover:text-ink"
              }`}
              title="封面网格"
              aria-label="封面网格视图"
            >
              <i className="ri-grid-fill text-sm" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setDisplayLayout("list")}
              className={`rounded-lg p-1.5 transition cursor-pointer ${
                displayLayout === "list" ? "bg-elevated text-theme shadow-sm" : "text-ink-muted hover:text-ink"
              }`}
              title="明细表格"
              aria-label="明细表格视图"
            >
              <i className="ri-list-check text-sm" aria-hidden="true" />
            </button>
          </div>

          {displayLayout === "grid" ? (
            <div className="inline-flex items-center gap-0.5 rounded-xl border border-hairline bg-canvas/70 p-0.5 text-xs shrink-0">
              {([6, 8, 10] as const).map((col) => (
                <button
                  key={col}
                  type="button"
                  onClick={() => {
                    setGridColumns(col);
                    try {
                      localStorage.setItem("rin_music_grid_cols", String(col));
                    } catch (err) {
                      console.warn("[GalleryView] Failed to persist gridColumns preference:", err);
                    }
                  }}
                  className={`rounded-lg px-2 py-1 font-mono text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                    gridColumns === col
                      ? "bg-elevated text-theme shadow-sm"
                      : "text-ink-muted hover:text-ink"
                  }`}
                  title={`${col} 列布局`}
                >
                  {col}列
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {totalPages > 1 ? (
            <div className="inline-flex items-center gap-1 rounded-xl border border-hairline bg-canvas/70 px-1.5 py-0.5 text-xs select-none shrink-0">
              <button
                type="button"
                onClick={() => handlePageChange(safePage - 1)}
                disabled={safePage <= 1}
                className="flex h-6 w-6 items-center justify-center rounded-lg text-ink-muted hover:text-theme disabled:opacity-30 disabled:pointer-events-none transition cursor-pointer"
                title="上一页"
              >
                <i className="ri-arrow-left-s-line" aria-hidden="true" />
              </button>
              <span className="px-1 font-mono text-xs text-ink-muted tabular-nums whitespace-nowrap">
                <span className="font-semibold text-ink">{safePage}</span>/{totalPages}
              </span>
              <button
                type="button"
                onClick={() => handlePageChange(safePage + 1)}
                disabled={safePage >= totalPages}
                className="flex h-6 w-6 items-center justify-center rounded-lg text-ink-muted hover:text-theme disabled:opacity-30 disabled:pointer-events-none transition cursor-pointer"
                title="下一页"
              >
                <i className="ri-arrow-right-s-line" aria-hidden="true" />
              </button>
            </div>
          ) : null}

          <button
            type="button"
            onClick={onAutoFetchAllMissingCovers}
            disabled={autoFetchingAllCovers || missingCoversCount === 0}
            className="inline-flex items-center gap-1 rounded-xl border border-theme/25 bg-theme/[0.06] px-2.5 py-1.5 text-xs font-medium text-theme hover:bg-theme/[0.12] disabled:opacity-45 transition cursor-pointer whitespace-nowrap shrink-0"
            title={missingCoversCount === 0 ? "所有曲目均已有封面" : `为缺失封面的 ${missingCoversCount} 首曲目自动匹配封面`}
          >
            {autoFetchingAllCovers ? (
              <i className="ri-loader-4-line animate-spin" aria-hidden="true" />
            ) : missingCoversCount === 0 ? (
              <i className="ri-check-line" aria-hidden="true" />
            ) : (
              <i className="ri-sparkling-line" aria-hidden="true" />
            )}
            <span>
              {autoFetchingAllCovers
                ? "匹配封面中…"
                : missingCoversCount === 0
                ? "封面已完备"
                : `补全封面 (${missingCoversCount})`}
            </span>
          </button>

          {selectedR2Keys.size > 0 ? (
            <button
              type="button"
              onClick={onBatchImportR2Selected}
              className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <i className="ri-play-list-add-line" aria-hidden="true" />
              <span>加入队列 ({selectedR2Keys.size})</span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={onImportAllR2ToQueue}
            disabled={r2Files.length === 0}
            className="inline-flex items-center gap-1 rounded-xl border border-hairline bg-elevated px-2.5 py-1.5 text-xs font-medium text-ink hover:border-theme/50 hover:text-theme disabled:opacity-45 transition cursor-pointer whitespace-nowrap shrink-0"
            title="将资产库全部曲目加入曲目队列"
          >
            <i className="ri-play-list-add-line" aria-hidden="true" />
            <span>全部加入队列</span>
          </button>
        </div>
      </div>

      {/* 封面网格视图 / 明细表格视图 */}
      {displayLayout === "grid" ? (
        <div
          id="gallery-tracks-container"
          className={
            gridColumns === 10
              ? "grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 xl:grid-cols-10 gap-3.5"
              : gridColumns === 8
              ? "grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-4"
              : "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4"
          }
        >
          {paginatedR2Files.map((file) => {
            const isQueued = playlist.some((t) => t.url === file.url);
            const isCur = currentTrack?.url === file.url;
            const isPlayingThis = isCur && isPlaying;
            const matchedTrack = findTrackForR2File(file, playlist);
            const resolvedTrack = matchedTrack || buildTrackFromR2File(file);
            const hasLyric = Boolean(matchedTrack?.lyric?.trim());

            return (
              <div
                key={file.key}
                className={`group relative flex flex-col rounded-2xl border bg-surface p-2.5 transition-all ${
                  isCur
                    ? "border-theme ring-2 ring-theme/25"
                    : "border-hairline hover:border-theme/45"
                }`}
              >
                <div className="relative aspect-square w-full overflow-hidden rounded-xl bg-canvas flex items-center justify-center select-none">
                  {file.pic ? (
                    <img
                      src={file.pic}
                      alt={file.displayName}
                      className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  ) : (
                    <div className="h-full w-full p-2.5">
                      <VinylDiscArt isPlaying={isPlayingThis} className="h-full w-full" />
                    </div>
                  )}

                  {isPlayingThis ? (
                    <div className="absolute top-2 right-2 z-20 flex items-center gap-0.5 rounded-full border border-white/20 bg-black/65 px-2 py-1 backdrop-blur-md">
                      <span className="w-0.5 h-2.5 bg-theme rounded-full animate-bounce [animation-delay:0ms]" />
                      <span className="w-0.5 h-3.5 bg-theme rounded-full animate-bounce [animation-delay:150ms]" />
                      <span className="w-0.5 h-2 bg-theme rounded-full animate-bounce [animation-delay:300ms]" />
                    </div>
                  ) : null}

                  <div className="absolute inset-0 flex flex-col justify-between bg-black/45 p-2 opacity-0 group-hover:opacity-100 transition-opacity">
                    <div className="flex items-center justify-between w-full">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenCoverModal(file);
                          }}
                          className="flex h-7 w-7 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md hover:bg-theme transition cursor-pointer"
                          title="更换封面"
                          aria-label="更换封面"
                        >
                          <i className="ri-image-edit-line text-xs" aria-hidden="true" />
                        </button>
                        {onOpenLyricModal ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenLyricModal(resolvedTrack);
                            }}
                            className={`flex h-7 w-7 items-center justify-center rounded-full backdrop-blur-md transition cursor-pointer ${
                              hasLyric
                                ? "bg-theme text-white hover:bg-theme-hover"
                                : "bg-black/45 text-white hover:bg-theme"
                            }`}
                            title={hasLyric ? "编辑歌词" : "匹配歌词"}
                            aria-label={
                              hasLyric
                                ? `编辑歌词 ${cleanDisplayTitle(file.displayName)}`
                                : `匹配歌词 ${cleanDisplayTitle(file.displayName)}`
                            }
                          >
                            <i className="ri-file-music-line text-xs" aria-hidden="true" />
                          </button>
                        ) : null}
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteR2PhysicalFile(file);
                        }}
                        className="flex h-7 w-7 items-center justify-center rounded-full bg-black/45 text-rose-200 backdrop-blur-md hover:bg-rose-500 hover:text-white transition cursor-pointer"
                        title="永久删除音频资产"
                        aria-label="永久删除音频资产"
                      >
                        <i className="ri-delete-bin-line text-xs" aria-hidden="true" />
                      </button>
                    </div>

                    <div className="flex items-center justify-center w-full">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (isPlayingThis) onPauseTrack();
                          else {
                            onImportR2ToQueue(file);
                            setTimeout(() => {
                              const found = playlist.find((t) => t.url === file.url);
                              if (found) onPlayTrack(found);
                            }, 60);
                          }
                        }}
                        className="flex h-10 w-10 items-center justify-center rounded-full bg-theme text-white shadow-lg hover:scale-105 active:scale-95 transition cursor-pointer"
                        title={isPlayingThis ? "暂停" : "播放"}
                        aria-label={isPlayingThis ? "暂停" : "播放"}
                      >
                        <i
                          className={isPlayingThis ? "ri-pause-fill text-lg" : "ri-play-fill text-lg translate-x-0.5"}
                          aria-hidden="true"
                        />
                      </button>
                    </div>

                    <div className="flex items-center justify-between w-full">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onImportR2ToQueue(file);
                        }}
                        className={`flex h-7 w-7 items-center justify-center rounded-full transition cursor-pointer ${
                          isQueued
                            ? "bg-emerald-500 text-white"
                            : "bg-black/45 text-white backdrop-blur-md hover:bg-white/25"
                        }`}
                        title={isQueued ? "已在曲目队列中" : "加入曲目队列"}
                        aria-label={isQueued ? "已在曲目队列中" : "加入曲目队列"}
                      >
                        <i className={isQueued ? "ri-check-line text-xs" : "ri-add-line text-xs"} aria-hidden="true" />
                      </button>

                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-xs font-bold uppercase tracking-wider backdrop-blur-md select-none ${
                          file.quality === "FLAC" || file.quality === "WAV" || file.quality === "Hi-Res"
                            ? "bg-amber-500 text-white"
                            : file.quality === "320K"
                            ? "bg-violet-600 text-white"
                            : "bg-black/55 text-white/90"
                        }`}
                      >
                        {file.quality || (file.size > 26 * 1024 * 1024 ? "FLAC" : file.size > 8 * 1024 * 1024 ? "320K" : "MP3")}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mt-2.5 select-none">
                  {editingR2Key === file.key ? (
                    <div className="flex items-center gap-1 ani-show" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="text"
                        value={editingR2Name}
                        onChange={(e) => setEditingR2Name(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") onSaveRenameR2(file.key);
                          if (e.key === "Escape") setEditingR2Key(null);
                        }}
                        autoFocus
                        className="flex-1 min-w-0 rounded-lg border border-theme bg-canvas px-2 py-1 text-xs text-ink outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => onSaveRenameR2(file.key)}
                        className="rounded-md bg-theme p-1 text-xs text-white hover:bg-theme-hover shrink-0 cursor-pointer"
                        title="保存"
                      >
                        <i className="ri-check-line" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingR2Key(null)}
                        className="rounded-md bg-canvas p-1 text-xs text-ink-muted hover:text-ink shrink-0 cursor-pointer"
                        title="取消"
                      >
                        <i className="ri-close-line" aria-hidden="true" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center justify-between gap-1">
                        <span className="block flex-1 truncate text-xs font-semibold text-ink" title={cleanDisplayTitle(file.displayName)}>
                          {cleanDisplayTitle(file.displayName)}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingR2Key(file.key);
                            setEditingR2Name(cleanDisplayTitle(file.displayName));
                          }}
                          className="opacity-0 group-hover:opacity-100 text-ink-muted hover:text-theme transition cursor-pointer"
                          title="重命名"
                        >
                          <i className="ri-edit-line text-xs" aria-hidden="true" />
                        </button>
                      </div>
                      <div className="mt-0.5 flex items-center justify-between gap-1 text-xs text-ink-muted">
                        <span className="truncate">{cleanDisplayTitle(file.artist || "未知歌手")}</span>
                        <div className="flex items-center gap-1 shrink-0">
                          {onOpenLyricModal ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenLyricModal(resolvedTrack);
                              }}
                              className={`rounded px-1.5 py-0.5 font-mono text-xs transition cursor-pointer ${
                                hasLyric
                                  ? "bg-theme/10 text-theme font-medium hover:bg-theme/20"
                                  : "border border-hairline bg-canvas text-ink-muted hover:border-theme/40 hover:text-theme"
                              }`}
                              title={hasLyric ? "已有歌词，点击编辑" : "暂无歌词，点击匹配"}
                            >
                              {hasLyric ? "有词" : "无词"}
                            </button>
                          ) : (
                            <span
                              className={`rounded px-1.5 py-0.5 font-mono text-xs ${
                                hasLyric
                                  ? "bg-theme/10 text-theme font-medium"
                                  : "border border-hairline bg-canvas text-ink-muted"
                              }`}
                            >
                              {hasLyric ? "有词" : "无词"}
                            </span>
                          )}
                          <span className="font-mono">{(file.size / (1024 * 1024)).toFixed(1)} MB</span>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-hairline bg-surface max-h-[60vh] overflow-y-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-hairline bg-canvas/60 text-ink-muted font-mono text-xs">
                <th className="py-2.5 px-2.5 w-8 text-center">
                  <input
                    type="checkbox"
                    checked={selectedR2Keys.size === filteredR2Files.length && filteredR2Files.length > 0}
                    onChange={() => {
                      if (selectedR2Keys.size === filteredR2Files.length && filteredR2Files.length > 0) setSelectedR2Keys(new Set());
                      else setSelectedR2Keys(new Set(filteredR2Files.map((f) => f.key)));
                    }}
                    className="accent-theme cursor-pointer"
                  />
                </th>
                <th className="py-2.5 px-2 w-8 text-center">#</th>
                <th className="py-2.5 px-2">曲目名称 / 歌手</th>
                <th className="py-2.5 px-2 w-24">大小</th>
                <th className="py-2.5 px-2 w-28">上传日期</th>
                <th className="py-2.5 px-2 text-right pr-4 w-36">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline/70">
              {paginatedR2Files.map((file, idx) => {
                const globalIndex = startIndex + idx + 1;
                const isQueued = playlist.some((t) => t.url === file.url);
                const isCur = currentTrack?.url === file.url;
                const isPlayingThis = isCur && isPlaying;
                const isSel = selectedR2Keys.has(file.key);
                const matchedTrack = findTrackForR2File(file, playlist);
                const resolvedTrack = matchedTrack || buildTrackFromR2File(file);
                const hasLyric = Boolean(matchedTrack?.lyric?.trim());

                return (
                  <tr
                    key={file.key}
                    className={`transition ${isSel ? "bg-theme/[0.05]" : "hover:bg-ink/[0.025]"}`}
                  >
                    <td className="py-2 px-2.5 text-center">
                      <input
                        type="checkbox"
                        checked={isSel}
                        onChange={(e) => {
                          const next = new Set(selectedR2Keys);
                          if (e.target.checked) next.add(file.key);
                          else next.delete(file.key);
                          setSelectedR2Keys(next);
                        }}
                        className="accent-theme cursor-pointer"
                      />
                    </td>
                    <td className="py-2 px-2 text-center font-mono text-ink-muted">{globalIndex}</td>
                    <td className="py-2 px-2">
                      <div className="flex items-center gap-2.5">
                        {file.pic ? (
                          <img src={file.pic} alt="" className="h-7 w-7 rounded-lg object-cover shrink-0 border border-hairline" />
                        ) : (
                          <VinylDiscArt isPlaying={isPlayingThis} className="h-7 w-7 rounded-lg shrink-0" />
                        )}
                        {editingR2Key === file.key ? (
                          <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="text"
                              value={editingR2Name}
                              onChange={(e) => setEditingR2Name(e.target.value)}
                              onKeyDown={(e) => e.key === "Enter" && onSaveRenameR2(file.key)}
                              className="rounded-lg border border-theme bg-canvas px-2 py-0.5 text-xs font-semibold text-ink outline-none"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={() => onSaveRenameR2(file.key)}
                              className="rounded-md bg-theme px-2 py-0.5 text-xs font-semibold text-white cursor-pointer"
                            >
                              保存
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingR2Key(null)}
                              className="text-xs text-ink-muted hover:text-ink cursor-pointer"
                            >
                              取消
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 truncate group/title">
                            <span className="max-w-sm truncate font-semibold text-ink">{cleanDisplayTitle(file.displayName)}</span>
                            {file.artist ? (
                              <span className="truncate text-xs text-ink-muted">- {cleanDisplayTitle(file.artist)}</span>
                            ) : null}
                            <span
                              className={`inline-flex shrink-0 items-center rounded px-1.5 py-0.5 font-mono text-xs ${
                                hasLyric
                                  ? "bg-theme/10 text-theme font-medium"
                                  : "border border-hairline bg-canvas text-ink-muted"
                              }`}
                              title={hasLyric ? "已有歌词" : "暂无歌词"}
                            >
                              {hasLyric ? "有词" : "无词"}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingR2Key(file.key);
                                setEditingR2Name(cleanDisplayTitle(file.displayName));
                              }}
                              className="p-0.5 text-ink-muted opacity-0 group-hover/title:opacity-100 hover:text-theme transition cursor-pointer"
                              title="重命名"
                            >
                              <i className="ri-edit-line text-xs" aria-hidden="true" />
                            </button>
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="py-2 px-2 font-mono text-ink-muted">{(file.size / (1024 * 1024)).toFixed(2)} MB</td>
                    <td className="py-2 px-2 font-mono text-xs text-ink-muted">
                      {file.uploaded ? new Date(file.uploaded).toLocaleDateString() : "-"}
                    </td>
                    <td className="py-2 px-2 text-right pr-4">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            if (isPlayingThis) onPauseTrack();
                            else {
                              onImportR2ToQueue(file);
                              setTimeout(() => {
                                const found = playlist.find((t) => t.url === file.url);
                                if (found) onPlayTrack(found);
                              }, 60);
                            }
                          }}
                          className={`rounded-md p-1 transition cursor-pointer ${
                            isPlayingThis ? "text-theme bg-theme/10" : "text-ink-muted hover:bg-ink/5 hover:text-theme"
                          }`}
                          title={isPlayingThis ? "暂停" : "播放"}
                        >
                          <i className={isPlayingThis ? "ri-pause-fill text-sm" : "ri-play-fill text-sm"} aria-hidden="true" />
                        </button>

                        <button
                          type="button"
                          onClick={() => onImportR2ToQueue(file)}
                          className={`rounded-md p-1 transition cursor-pointer ${
                            isQueued ? "text-emerald-500" : "text-ink-muted hover:bg-ink/5 hover:text-theme"
                          }`}
                          title={isQueued ? "已在曲目队列中" : "加入曲目队列"}
                        >
                          <i className={isQueued ? "ri-check-line text-sm" : "ri-add-line text-sm"} aria-hidden="true" />
                        </button>

                        <button
                          type="button"
                          onClick={() => onOpenCoverModal(file)}
                          className="rounded-md p-1 text-ink-muted hover:bg-ink/5 hover:text-theme transition cursor-pointer"
                          title="更换封面"
                        >
                          <i className="ri-image-edit-line text-sm" aria-hidden="true" />
                        </button>

                        {onOpenLyricModal ? (
                          <button
                            type="button"
                            onClick={() => onOpenLyricModal(resolvedTrack)}
                            className={`rounded-md p-1 transition cursor-pointer ${
                              hasLyric
                                ? "text-theme bg-theme/10 hover:bg-theme/20"
                                : "text-ink-muted hover:bg-ink/5 hover:text-theme"
                            }`}
                            title={hasLyric ? "编辑歌词" : "匹配歌词"}
                            aria-label={
                              hasLyric
                                ? `编辑歌词 ${cleanDisplayTitle(file.displayName)}`
                                : `匹配歌词 ${cleanDisplayTitle(file.displayName)}`
                            }
                          >
                            <i className="ri-file-music-line text-sm" aria-hidden="true" />
                          </button>
                        ) : null}

                        <button
                          type="button"
                          onClick={() => onDeleteR2PhysicalFile(file)}
                          className="rounded-md p-1 text-ink-muted hover:bg-ink/5 hover:text-rose-500 transition cursor-pointer"
                          title="永久删除"
                        >
                          <i className="ri-delete-bin-line text-sm" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* 分页器 */}
      {totalPages > 1 ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-hairline pt-4 pb-2 select-none ani-show">
          <div className="font-mono text-xs text-ink-muted">
            共 <span className="font-semibold text-ink">{filteredR2Files.length}</span> 首曲目 · 第{" "}
            <span className="font-semibold text-theme">{safePage}</span> / {totalPages} 页
          </div>

          <div className="flex items-center gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => handlePageChange(safePage - 1)}
              disabled={safePage <= 1}
              className="inline-flex items-center gap-1 rounded-xl border border-hairline bg-surface px-2.5 py-1.5 text-ink hover:border-theme hover:text-theme disabled:opacity-30 disabled:pointer-events-none transition cursor-pointer"
              title="上一页"
            >
              <i className="ri-arrow-left-s-line" aria-hidden="true" />
              <span className="hidden sm:inline">上一页</span>
            </button>

            <div className="flex items-center gap-1">
              {getPageNumbers(safePage, totalPages).map((p, idx) => {
                if (p === "...") {
                  return (
                    <span key={`ellipsis-${idx}`} className="px-1.5 font-mono text-ink-muted">
                      …
                    </span>
                  );
                }
                const num = p as number;
                const isCur = num === safePage;
                return (
                  <button
                    key={num}
                    type="button"
                    onClick={() => handlePageChange(num)}
                    className={`flex h-7 min-w-7 items-center justify-center rounded-xl px-1.5 font-mono text-xs transition cursor-pointer ${
                      isCur
                        ? "bg-theme font-semibold text-white"
                        : "border border-hairline bg-surface text-ink hover:border-theme hover:text-theme"
                    }`}
                  >
                    {num}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => handlePageChange(safePage + 1)}
              disabled={safePage >= totalPages}
              className="inline-flex items-center gap-1 rounded-xl border border-hairline bg-surface px-2.5 py-1.5 text-ink hover:border-theme hover:text-theme disabled:opacity-30 disabled:pointer-events-none transition cursor-pointer"
              title="下一页"
            >
              <span className="hidden sm:inline">下一页</span>
              <i className="ri-arrow-right-s-line" aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
