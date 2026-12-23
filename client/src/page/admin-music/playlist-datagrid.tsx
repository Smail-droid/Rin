import { useMemo, useState } from "react";
import type { MusicTrack } from "../../components/music-player/types";
import { SegmentedTabs } from "../../components/segmented-tabs";
import {
  TrackCoverImage,
  formatTrackDuration,
  isSameTrack,
  resolveTrackAlbumTitle,
  resolveTrackArtist,
} from "./album-wall-view";
import { formatCleanSourceName } from "./types";

interface CustomGroupItem {
  name: string;
  count: number;
}

interface PlaylistDataGridProps {
  isAdmin?: boolean;
  displayedPlaylist: MusicTrack[];
  fullPlaylist: MusicTrack[];
  currentTrack: MusicTrack | null;
  isPlaying: boolean;
  selectedTrackIds: Set<string | number>;
  onSelectTrack: (id: string | number, selected: boolean) => void;
  onToggleSelectAll: () => void;
  onInvertSelect: () => void;
  playlistFilterMode: "all" | "group" | "artist" | "album";
  setPlaylistFilterMode: (mode: "all" | "group" | "artist" | "album") => void;
  selectedGroupTag: string;
  setSelectedGroupTag: (tag: string) => void;
  customGroups: CustomGroupItem[];
  showNewGroupInput: boolean;
  setShowNewGroupInput: (show: boolean) => void;
  newGroupName: string;
  setNewGroupName: (name: string) => void;
  onAssignGroup: (name: string) => void;
  onBatchMoveToTop: () => void;
  onBatchPersistR2: () => void;
  onBatchDelete: () => void;
  onResetPlaylist: () => void;
  persistR2Status: "idle" | "saving" | "done";
  persistingTrackId: string | number | null;
  onSingleTrackPersist: (track: MusicTrack) => void;
  onMoveTrackToIndex: (fromIdx: number, targetNumStr: string) => void;
  onMoveToTop: (id: string | number) => void;
  onPlay: (track: MusicTrack) => void;
  onPause: () => void;
  onDeleteTrack: (track: MusicTrack) => void;
  onOpenLyricModal?: (track: MusicTrack) => void;
  onBatchAutoMatchLyrics?: () => void;
  autoMatchingLyrics?: boolean;
}

export function PlaylistDataGrid({
  isAdmin = false,
  displayedPlaylist,
  fullPlaylist,
  currentTrack,
  isPlaying,
  selectedTrackIds,
  onSelectTrack,
  onToggleSelectAll,
  onInvertSelect,
  playlistFilterMode,
  setPlaylistFilterMode,
  selectedGroupTag,
  setSelectedGroupTag,
  customGroups,
  showNewGroupInput,
  setShowNewGroupInput,
  newGroupName,
  setNewGroupName,
  onAssignGroup,
  onBatchMoveToTop,
  onBatchPersistR2,
  onBatchDelete,
  onResetPlaylist,
  persistR2Status,
  persistingTrackId,
  onSingleTrackPersist,
  onMoveTrackToIndex,
  onMoveToTop,
  onPlay,
  onPause,
  onDeleteTrack,
  onOpenLyricModal,
  onBatchAutoMatchLyrics,
  autoMatchingLyrics = false,
}: PlaylistDataGridProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const missingLyricsCount = useMemo(
    () => fullPlaylist.filter((t) => !t.lyric?.trim()).length,
    [fullPlaylist],
  );

  const filterChips = useMemo<CustomGroupItem[]>(() => {
    if (playlistFilterMode === "artist") {
      const map = new Map<string, number>();
      fullPlaylist.forEach((t) => {
        const artistName = resolveTrackArtist(t);
        map.set(artistName, (map.get(artistName) || 0) + 1);
      });
      return Array.from(map.entries()).map(([name, count]) => ({ name, count }));
    }
    if (playlistFilterMode === "album") {
      const map = new Map<string, number>();
      fullPlaylist.forEach((t) => {
        const albumTitle = resolveTrackAlbumTitle(t);
        map.set(albumTitle, (map.get(albumTitle) || 0) + 1);
      });
      return Array.from(map.entries()).map(([name, count]) => ({ name, count }));
    }
    return customGroups;
  }, [customGroups, fullPlaylist, playlistFilterMode]);

  const finalPlaylist = useMemo(() => {
    if (!searchQuery.trim()) return displayedPlaylist;
    const q = searchQuery.trim().toLowerCase();
    return displayedPlaylist.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        (t.artist && t.artist.toLowerCase().includes(q)) ||
        (t.album && t.album.toLowerCase().includes(q)) ||
        (t.group && t.group.toLowerCase().includes(q)),
    );
  }, [displayedPlaylist, searchQuery]);

  return (
    <div className="flex flex-col gap-4 ani-show">
      {/* 分组与过滤条 */}
      <div className="rounded-2xl border border-hairline bg-surface p-3.5 shadow-sm flex flex-col gap-3">
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap flex-1 min-w-0">
            <span className="font-semibold text-xs text-ink shrink-0">分类：</span>
            <SegmentedTabs
              ariaLabel="曲目筛选维度"
              value={playlistFilterMode}
              onChange={(mode) => {
                setPlaylistFilterMode(mode);
                setSelectedGroupTag("");
              }}
              items={[
                { id: "all", label: "全部" },
                { id: "group", label: "分组" },
                { id: "artist", label: "歌手" },
                { id: "album", label: "专辑" },
              ]}
            />

            {/* 歌单即时搜索框 */}
            <div className="relative w-full sm:w-52">
              <i
                className="ri-search-line pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-ink-muted"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜索歌名/歌手/专辑..."
                className="w-full rounded-xl border border-hairline bg-canvas/60 pl-7 pr-6 py-1.5 text-xs text-ink placeholder:text-ink-muted outline-none focus:border-theme transition"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="清空搜索"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-ink-muted hover:text-ink cursor-pointer"
                >
                  <i className="ri-close-line" aria-hidden="true" />
                </button>
              ) : null}
            </div>
          </div>

          {isAdmin ? (
            <div className="flex items-center gap-2 flex-wrap justify-between md:justify-end">
              <button
                type="button"
                onClick={onToggleSelectAll}
                className="px-2.5 py-1 rounded-lg border border-hairline bg-elevated text-xs font-semibold text-ink hover:border-theme/50 hover:text-theme transition cursor-pointer"
              >
                全选
              </button>
              <button
                type="button"
                onClick={onInvertSelect}
                className="px-2.5 py-1 rounded-lg border border-hairline bg-elevated text-xs font-semibold text-ink hover:border-theme/50 hover:text-theme transition cursor-pointer"
              >
                反选
              </button>
              <button
                type="button"
                onClick={onBatchMoveToTop}
                disabled={!selectedTrackIds.size}
                className="px-2.5 py-1 rounded-lg border border-hairline bg-elevated text-xs font-semibold text-ink hover:border-theme/50 hover:text-theme transition disabled:opacity-35 cursor-pointer"
                title="将已选曲目置顶至第 1 位"
              >
                置顶
              </button>
              <button
                type="button"
                onClick={onBatchPersistR2}
                disabled={persistR2Status === "saving"}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition flex items-center gap-1 cursor-pointer ${
                  persistR2Status === "done"
                    ? "bg-emerald-600 text-white"
                    : "bg-theme/10 hover:bg-theme/20 text-theme"
                }`}
              >
                {persistR2Status === "saving" ? <i className="ri-loader-4-line animate-spin" aria-hidden="true" /> : null}
                {persistR2Status === "done" ? <i className="ri-check-line" aria-hidden="true" /> : null}
                <span>
                  {persistR2Status === "saving"
                    ? "转存中..."
                    : persistR2Status === "done"
                    ? "已转存 ✓"
                    : "全部转存音廊"}
                </span>
              </button>
              {onBatchAutoMatchLyrics ? (
                <button
                  type="button"
                  onClick={onBatchAutoMatchLyrics}
                  disabled={autoMatchingLyrics || missingLyricsCount === 0}
                  className="px-2.5 py-1 rounded-lg border border-theme/25 bg-theme/[0.06] text-xs font-semibold text-theme hover:bg-theme/[0.12] disabled:opacity-45 transition flex items-center gap-1 cursor-pointer"
                  title={
                    missingLyricsCount === 0
                      ? "所有曲目均已有歌词"
                      : `为缺少歌词的 ${missingLyricsCount} 首曲目自动匹配歌词`
                  }
                >
                  {autoMatchingLyrics ? (
                    <i className="ri-loader-4-line animate-spin" aria-hidden="true" />
                  ) : (
                    <i className="ri-file-music-line" aria-hidden="true" />
                  )}
                  <span>
                    {autoMatchingLyrics
                      ? "匹配歌词中..."
                      : missingLyricsCount === 0
                      ? "歌词已完备"
                      : `自动补全缺失歌词 (${missingLyricsCount})`}
                  </span>
                </button>
              ) : null}
              <button
                type="button"
                onClick={onBatchDelete}
                disabled={!selectedTrackIds.size}
                className="px-2.5 py-1 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 disabled:opacity-35 transition flex items-center gap-1 text-xs font-semibold cursor-pointer"
              >
                <i className="ri-delete-bin-line" aria-hidden="true" />
                <span>删除</span>
              </button>
              <button
                type="button"
                onClick={onResetPlaylist}
                className="px-2.5 py-1 rounded-lg text-ink-muted hover:text-theme text-xs transition cursor-pointer"
              >
                重置
              </button>
            </div>
          ) : null}
        </div>

        {/* 快捷标签筛选行 */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => setSelectedGroupTag("")}
            className={`px-2.5 py-1 rounded-full text-xs font-medium transition cursor-pointer ${
              selectedGroupTag === ""
                ? "bg-theme text-white font-semibold shadow-sm"
                : "border border-hairline bg-canvas/70 text-ink-muted hover:border-theme/45 hover:text-ink"
            }`}
          >
            全部 ({fullPlaylist.length})
          </button>

          {filterChips.map((g) => {
            const isChipActive = selectedGroupTag === g.name;
            return (
              <button
                key={g.name}
                type="button"
                onClick={() => {
                  if (playlistFilterMode === "all") {
                    setPlaylistFilterMode("group");
                  }
                  setSelectedGroupTag(isChipActive ? "" : g.name);
                }}
                className={`px-2.5 py-1 rounded-full text-xs font-medium transition cursor-pointer ${
                  isChipActive
                    ? "bg-theme text-white font-semibold shadow-sm"
                    : "border border-hairline bg-canvas/70 text-ink-muted hover:border-theme/45 hover:text-ink"
                }`}
              >
                <span>{g.name}</span>
                <span className="opacity-70 text-xs ml-1">({g.count})</span>
              </button>
            );
          })}

          {isAdmin ? (
            <button
              type="button"
              onClick={() => setShowNewGroupInput(!showNewGroupInput)}
              className="px-2.5 py-1 rounded-full text-theme hover:bg-theme/10 transition text-xs font-semibold cursor-pointer"
            >
              + 新建分组
            </button>
          ) : null}
        </div>
      </div>

      {/* 新建分组快速输入框（仅管理员） */}
      {isAdmin && showNewGroupInput ? (
        <div className="flex items-center gap-2 p-3 rounded-2xl bg-theme/[0.06] border border-theme/25 text-xs ani-show max-w-md">
          <input
            type="text"
            value={newGroupName}
            onChange={(e) => setNewGroupName(e.target.value)}
            placeholder="输入新分组名称 (如：车载、深夜、纯音)..."
            className="flex-1 rounded-xl border border-hairline bg-surface px-3 py-1.5 text-xs text-ink placeholder:text-ink-muted outline-none focus:border-theme transition"
          />
          <button
            type="button"
            onClick={() => onAssignGroup(newGroupName)}
            disabled={!selectedTrackIds.size || !newGroupName.trim()}
            className="px-3.5 py-1.5 rounded-xl bg-theme text-white font-semibold disabled:opacity-40 shadow-sm cursor-pointer"
          >
            将已选项归入此组
          </button>
        </div>
      ) : null}

      {/* 访客只读精致唱片内页曲目清单（无表格边框堆砌） */}
      {!isAdmin ? (
        finalPlaylist.length === 0 ? (
          <div className="rounded-2xl border border-hairline bg-surface py-16 px-4 text-center space-y-2.5">
            <i className="ri-disc-line text-3xl text-ink-muted opacity-50" aria-hidden="true" />
            <p className="text-xs font-medium text-ink-muted">
              {searchQuery ? `未找到匹配 “${searchQuery}” 的曲目` : "播放列表暂无曲目"}
            </p>
            {searchQuery ? (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="inline-flex items-center gap-1 rounded-xl border border-hairline bg-elevated px-3 py-1.5 text-xs font-medium text-ink hover:border-theme/50 hover:text-theme transition cursor-pointer"
              >
                清空搜索条件
              </button>
            ) : null}
          </div>
        ) : (
          <div className="rounded-2xl border border-hairline bg-surface overflow-hidden shadow-sm">
            <div className="flex items-center justify-between px-4 sm:px-5 py-2.5 border-b border-hairline/70 bg-canvas/50 text-xs font-mono text-ink-muted">
              <span>曲目清单 · {finalPlaylist.length} 首</span>
              <span className="hidden sm:inline">专辑 · 音源</span>
            </div>
            <ul className="divide-y divide-hairline/70">
              {finalPlaylist.map((track, idx) => {
                const isCur = currentTrack ? isSameTrack(currentTrack, track) : false;
                const isPlayingThis = isCur && isPlaying;
                const durationText = formatTrackDuration(track);
                const albumTitle = resolveTrackAlbumTitle(track);

                return (
                  <li
                    key={`${track.id ?? "track"}-${idx}`}
                    className={`group flex items-center justify-between gap-3 sm:gap-4 px-3.5 sm:px-5 py-3 transition-colors ${
                      isCur ? "bg-theme/[0.05]" : "hover:bg-ink/[0.025]"
                    }`}
                  >
                    <div className="flex items-center gap-3 sm:gap-3.5 min-w-0 flex-1">
                      <span
                        className={`w-6 text-center font-mono text-xs tabular-nums shrink-0 ${
                          isCur ? "text-theme font-semibold" : "text-ink-muted"
                        }`}
                      >
                        {isPlayingThis ? (
                          <i className="ri-volume-up-line text-sm text-theme" aria-hidden="true" />
                        ) : (
                          String(idx + 1).padStart(2, "0")
                        )}
                      </span>

                      <div
                        className={`relative h-11 w-11 rounded-xl overflow-hidden border bg-canvas shrink-0 flex items-center justify-center ${
                          isCur ? "border-theme/70 ring-1 ring-theme/20" : "border-hairline"
                        }`}
                      >
                        <TrackCoverImage
                          src={track.pic}
                          alt={track.name}
                          isPlaying={isPlayingThis}
                          imgClassName="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                          discWrapperClassName="h-full w-full p-1.5 flex items-center justify-center bg-canvas/70"
                        />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div
                          className={`truncate text-sm font-semibold leading-snug ${
                            isCur ? "text-theme" : "text-ink"
                          }`}
                        >
                          {track.name}
                        </div>
                        <div className="truncate text-xs text-ink-muted">
                          {resolveTrackArtist(track)}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                      <span className="hidden md:inline-flex items-center rounded-lg border border-hairline/80 bg-canvas/60 px-2.5 py-0.5 text-xs text-ink-muted max-w-[180px] truncate">
                        {albumTitle}
                      </span>

                      {durationText ? (
                        <span className="hidden sm:inline font-mono text-xs text-ink-muted tabular-nums">
                          {durationText}
                        </span>
                      ) : null}

                      <span className="hidden sm:inline-flex rounded-md border border-hairline bg-canvas/70 px-2 py-0.5 font-mono text-xs text-ink-muted">
                        {formatCleanSourceName(track)}
                      </span>

                      <button
                        type="button"
                        onClick={() => {
                          if (isPlayingThis) onPause();
                          else onPlay(track);
                        }}
                        title={isPlayingThis ? "暂停" : "播放"}
                        aria-label={isPlayingThis ? `暂停 ${track.name}` : `播放 ${track.name}`}
                        className={`h-8 w-8 rounded-full flex items-center justify-center shrink-0 transition active:scale-95 cursor-pointer ${
                          isPlayingThis
                            ? "bg-theme text-white shadow-sm"
                            : "bg-theme/10 text-theme opacity-90 sm:opacity-75 group-hover:opacity-100 hover:bg-theme hover:text-white"
                        }`}
                      >
                        <i
                          className={
                            isPlayingThis
                              ? "ri-pause-fill text-sm"
                              : "ri-play-fill text-sm translate-x-0.5"
                          }
                          aria-hidden="true"
                        />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )
      ) : (
        /* 管理员播放队列管理表格 */
        <div className="overflow-x-auto rounded-2xl border border-hairline bg-surface max-h-[60vh] overflow-y-auto shadow-sm">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-hairline bg-canvas/60 text-ink-muted font-mono text-xs">
                <th className="py-2.5 px-2.5 w-8 text-center">
                  <input
                    type="checkbox"
                    checked={
                      selectedTrackIds.size === displayedPlaylist.length &&
                      displayedPlaylist.length > 0
                    }
                    onChange={onToggleSelectAll}
                    className="accent-theme cursor-pointer"
                  />
                </th>
                <th className="py-2.5 px-2 w-14 text-center">序号(跳位)</th>
                <th className="py-2.5 px-2">曲目 / 歌手</th>
                <th className="py-2.5 px-2 w-24">分组</th>
                <th className="py-2.5 px-2 w-24">音源</th>
                <th className="py-2.5 px-2 w-16 text-center">状态</th>
                <th className="py-2.5 px-2 text-right pr-4 w-36">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline/70">
              {finalPlaylist.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-16 text-center text-ink-muted">
                    {searchQuery
                      ? `未找到匹配 “${searchQuery}” 的曲目`
                      : "播放列表为空，请在上方「音廊资产」或「曲库探索」中收录"}
                  </td>
                </tr>
              ) : (
                finalPlaylist.map((track, idx) => {
                  const isCur = currentTrack ? isSameTrack(currentTrack, track) : false;
                  const isPlayingThis = isCur && isPlaying;
                  const isSel = selectedTrackIds.has(track.id);
                  const isR2 = track.source === "r2" || track.url.includes("/api/blob/music/");
                  const hasLyric = Boolean(track.lyric?.trim());

                  return (
                    <tr
                      key={track.id || idx}
                      className={`transition ${
                        isSel
                          ? "bg-theme/[0.05]"
                          : isCur
                          ? "bg-theme/[0.03]"
                          : "hover:bg-ink/[0.025]"
                      }`}
                    >
                      <td className="py-2 px-2.5 text-center">
                        <input
                          type="checkbox"
                          checked={isSel}
                          onChange={(e) => onSelectTrack(track.id, e.target.checked)}
                          className="accent-theme cursor-pointer"
                        />
                      </td>

                      <td className="py-2 px-2 text-center">
                        <div className="flex items-center justify-center gap-1">
                          {isPlayingThis ? (
                            <i className="ri-volume-up-line text-theme text-xs" aria-hidden="true" />
                          ) : null}
                          <div className="flex items-center gap-0.5">
                            <input
                              type="number"
                              min={1}
                              max={fullPlaylist.length}
                              defaultValue={idx + 1}
                              key={`${track.id}_${idx}`}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  onMoveTrackToIndex(idx, e.currentTarget.value);
                                }
                              }}
                              onBlur={(e) => {
                                onMoveTrackToIndex(idx, e.currentTarget.value);
                              }}
                              className="w-10 text-center rounded-md bg-canvas/80 border border-hairline hover:border-theme/40 focus:border-theme focus:bg-surface text-xs font-mono font-bold text-ink outline-none transition py-0.5"
                              title="输入数字后敲回车，直接调整到该序号并顺延"
                            />
                            <div className="flex flex-col">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => onMoveTrackToIndex(idx, String(idx))}
                                className="text-ink-muted hover:text-theme disabled:opacity-25 leading-none cursor-pointer"
                                title="上移一位"
                              >
                                <i className="ri-arrow-up-s-fill text-xs" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === fullPlaylist.length - 1}
                                onClick={() => onMoveTrackToIndex(idx, String(idx + 2))}
                                className="text-ink-muted hover:text-theme disabled:opacity-25 leading-none cursor-pointer"
                                title="下移一位"
                              >
                                <i className="ri-arrow-down-s-fill text-xs" aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-2 px-2">
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => {
                              if (isPlayingThis) onPause();
                              else onPlay(track);
                            }}
                            className={`h-7 w-7 rounded-full flex items-center justify-center shrink-0 transition-transform active:scale-90 shadow-sm cursor-pointer ${
                              isPlayingThis
                                ? "bg-theme text-white scale-105"
                                : "bg-theme/10 hover:bg-theme text-theme hover:text-white"
                            }`}
                            title={isPlayingThis ? "暂停" : "播放"}
                          >
                            <i
                              className={
                                isPlayingThis
                                  ? "ri-pause-fill text-xs"
                                  : "ri-play-fill text-xs translate-x-0.5"
                              }
                              aria-hidden="true"
                            />
                          </button>

                          <div className="h-8 w-8 rounded-lg overflow-hidden border border-hairline bg-canvas shrink-0">
                            <TrackCoverImage
                              src={track.pic}
                              alt={track.name}
                              isPlaying={isPlayingThis}
                              discWrapperClassName="h-full w-full p-1 flex items-center justify-center bg-canvas/70"
                            />
                          </div>

                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className={`font-semibold truncate ${
                                  isCur ? "text-theme" : "text-ink"
                                }`}
                              >
                                {track.name}
                              </span>
                              <span
                                className={`inline-flex shrink-0 items-center rounded px-1.5 py-0.5 font-mono text-xs ${
                                  hasLyric
                                    ? "bg-theme/10 text-theme font-medium"
                                    : "border border-hairline bg-canvas/70 text-ink-muted"
                                }`}
                                title={hasLyric ? "已有歌词" : "暂无歌词"}
                              >
                                {hasLyric ? "有词" : "无词"}
                              </span>
                            </div>
                            <span className="text-xs text-ink-muted block truncate">
                              {resolveTrackArtist(track)}
                            </span>
                          </div>
                        </div>
                      </td>

                      <td className="py-2 px-2">
                        <span className="text-xs font-mono px-2 py-0.5 rounded-md bg-theme/10 text-theme font-semibold">
                          {track.group || "默认"}
                        </span>
                      </td>

                      <td className="py-2 px-2">
                        <span className="text-xs font-mono px-2 py-0.5 rounded-md border border-hairline bg-canvas/70 text-ink-muted">
                          {formatCleanSourceName(track)}
                        </span>
                      </td>

                      <td className="py-2 px-2 text-center">
                        {isR2 ? (
                          <span
                            title="已永久转存至云端音廊"
                            className="inline-flex items-center justify-center text-emerald-500 select-none"
                          >
                            <i className="ri-checkbox-circle-fill text-sm" aria-hidden="true" />
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onSingleTrackPersist(track)}
                            disabled={persistingTrackId === track.id}
                            className="p-1 rounded-md text-ink-muted hover:text-theme hover:bg-ink/[0.05] transition inline-flex items-center justify-center select-none cursor-pointer"
                            title="下载并永久固化至云端音廊"
                          >
                            {persistingTrackId === track.id ? (
                              <i className="ri-loader-4-line animate-spin text-xs text-theme" aria-hidden="true" />
                            ) : (
                              <i className="ri-download-cloud-line text-sm" aria-hidden="true" />
                            )}
                          </button>
                        )}
                      </td>

                      <td className="py-2 px-2 text-right pr-4">
                        <div className="inline-flex items-center gap-1.5">
                          {onOpenLyricModal ? (
                            <button
                              type="button"
                              onClick={() => onOpenLyricModal(track)}
                              className={`p-1 rounded-md transition cursor-pointer ${
                                hasLyric
                                  ? "text-theme hover:bg-theme/10"
                                  : "text-ink-muted hover:text-theme hover:bg-ink/[0.05]"
                              }`}
                              title={hasLyric ? "编辑歌词" : "匹配歌词"}
                              aria-label={hasLyric ? `编辑歌词 ${track.name}` : `匹配歌词 ${track.name}`}
                            >
                              <i className="ri-file-music-line text-xs" aria-hidden="true" />
                            </button>
                          ) : null}

                          <button
                            type="button"
                            onClick={() => onMoveToTop(track.id)}
                            className="p-1 rounded-md text-ink-muted hover:text-theme hover:bg-ink/[0.05] transition cursor-pointer"
                            title="置顶至第 1 位"
                          >
                            <i className="ri-vertical-align-top text-xs" aria-hidden="true" />
                          </button>

                          <button
                            type="button"
                            onClick={() => onDeleteTrack(track)}
                            className="p-1 rounded-md text-ink-muted hover:text-rose-500 hover:bg-ink/[0.05] transition cursor-pointer"
                            title="移出播放列表"
                          >
                            <i className="ri-delete-bin-line text-xs" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
