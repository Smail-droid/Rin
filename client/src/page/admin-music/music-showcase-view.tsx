import { useMemo, useState } from "react";
import type { MusicTrack } from "../../components/music-player/types";
import { SegmentedTabs } from "../../components/segmented-tabs";
import {
  TrackCoverImage,
  isSameTrack,
  resolveTrackArtist,
} from "./album-wall-view";

type FilterDimension = "group" | "artist";

export interface MusicShowcaseViewProps {
  tracks: MusicTrack[];
  currentTrack: MusicTrack | null;
  isPlaying: boolean;
  onPlay: (track: MusicTrack) => void;
  onPause: () => void;
  onPlayAll?: (tracks: MusicTrack[]) => void;
}

function buildTrackSubtitle(track: MusicTrack): string {
  const artist = resolveTrackArtist(track);
  const album = track.album?.trim();
  return album ? `${artist} · ${album}` : artist;
}

/**
 * Record-shop vinyl sleeve cover showcase for visitors and curated listening rooms.
 */
export function MusicShowcaseView({
  tracks,
  currentTrack,
  isPlaying,
  onPlay,
  onPause,
  onPlayAll,
}: MusicShowcaseViewProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [filterDimension, setFilterDimension] = useState<FilterDimension>("group");
  const [selectedChip, setSelectedChip] = useState<string>("");

  const groupChips = useMemo(() => {
    const map = new Map<string, number>();
    for (const track of tracks) {
      const groupName = track.group?.trim() || "默认";
      map.set(groupName, (map.get(groupName) || 0) + 1);
    }
    return Array.from(map.entries()).map(([name, count]) => ({ name, count }));
  }, [tracks]);

  const artistChips = useMemo(() => {
    const map = new Map<string, number>();
    for (const track of tracks) {
      const artistName = resolveTrackArtist(track);
      map.set(artistName, (map.get(artistName) || 0) + 1);
    }
    return Array.from(map.entries()).map(([name, count]) => ({ name, count }));
  }, [tracks]);

  const hasMultipleGroups = groupChips.length > 1;
  const hasMultipleArtists = artistChips.length > 1;
  const activeDimension: FilterDimension =
    hasMultipleGroups && hasMultipleArtists
      ? filterDimension
      : hasMultipleGroups
      ? "group"
      : "artist";

  const activeChips = useMemo(() => {
    if (!hasMultipleGroups && !hasMultipleArtists) return [];
    return activeDimension === "group" ? groupChips : artistChips;
  }, [activeDimension, artistChips, groupChips, hasMultipleArtists, hasMultipleGroups]);

  const filteredTracks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tracks.filter((track) => {
      if (selectedChip) {
        if (activeDimension === "group") {
          const groupName = track.group?.trim() || "默认";
          if (groupName !== selectedChip) return false;
        } else {
          if (resolveTrackArtist(track) !== selectedChip) return false;
        }
      }
      if (!q) return true;
      return (
        track.name.toLowerCase().includes(q) ||
        (track.artist && track.artist.toLowerCase().includes(q)) ||
        (track.album && track.album.toLowerCase().includes(q)) ||
        (track.group && track.group.toLowerCase().includes(q))
      );
    });
  }, [activeDimension, searchQuery, selectedChip, tracks]);

  const hasActiveFilter = Boolean(searchQuery.trim() || selectedChip);

  const handlePlayAllClick = () => {
    if (filteredTracks.length === 0) return;
    if (onPlayAll) {
      onPlayAll(filteredTracks);
    } else if (filteredTracks[0]) {
      onPlay(filteredTracks[0]);
    }
  };

  return (
    <div className="flex flex-col gap-5 ani-show">
      {/* 顶部筛选与快捷播放栏 */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-1 flex-wrap items-center gap-2.5 min-w-0">
            <div className="relative w-full sm:w-64">
              <i
                className="ri-search-line pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-ink-muted"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜索曲名、歌手或专辑..."
                className="w-full rounded-xl border border-hairline bg-surface pl-8 pr-7 py-1.5 text-xs text-ink placeholder:text-ink-muted outline-none focus:border-theme transition"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="清空筛选"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-ink-muted hover:text-ink cursor-pointer"
                >
                  <i className="ri-close-line" aria-hidden="true" />
                </button>
              ) : null}
            </div>

            {hasMultipleGroups && hasMultipleArtists ? (
              <SegmentedTabs
                ariaLabel="唱片筛选维度"
                value={filterDimension}
                onChange={(dim) => {
                  setFilterDimension(dim);
                  setSelectedChip("");
                }}
                items={[
                  { id: "group", label: "按分组", icon: "ri-folder-music-line" },
                  { id: "artist", label: "按歌手", icon: "ri-user-voice-line" },
                ]}
              />
            ) : null}
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
            <span className="font-mono text-xs text-ink-muted tabular-nums whitespace-nowrap">
              {hasActiveFilter
                ? `${filteredTracks.length} / ${tracks.length} 首曲目`
                : `${tracks.length} 首曲目`}
            </span>

            <button
              type="button"
              onClick={handlePlayAllClick}
              disabled={filteredTracks.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl bg-theme px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-theme-hover hover:shadow-md active:scale-95 disabled:opacity-40 transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <i className="ri-play-fill text-sm" aria-hidden="true" />
              <span>全部播放</span>
            </button>
          </div>
        </div>

        {/* 分组 / 歌手快捷筛选条 */}
        {activeChips.length > 1 ? (
          <div
            role="group"
            aria-label={activeDimension === "group" ? "分组筛选" : "歌手筛选"}
            className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5"
          >
            <button
              type="button"
              onClick={() => setSelectedChip("")}
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition cursor-pointer whitespace-nowrap shrink-0 ${
                selectedChip === ""
                  ? "bg-theme text-white font-semibold shadow-sm"
                  : "border border-hairline bg-surface text-ink-muted hover:border-theme/45 hover:text-ink"
              }`}
            >
              <span>全部</span>
              <span className="font-mono text-xs opacity-75">{tracks.length}</span>
            </button>

            {activeChips.map((chip) => {
              const isChipActive = selectedChip === chip.name;
              return (
                <button
                  key={chip.name}
                  type="button"
                  onClick={() => setSelectedChip(isChipActive ? "" : chip.name)}
                  className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition cursor-pointer whitespace-nowrap shrink-0 ${
                    isChipActive
                      ? "bg-theme text-white font-semibold shadow-sm"
                      : "border border-hairline bg-surface text-ink-muted hover:border-theme/45 hover:text-ink"
                  }`}
                >
                  <span>{chip.name}</span>
                  <span className="font-mono text-xs opacity-75">{chip.count}</span>
                </button>
              );
            })}
          </div>
        ) : null}
      </div>

      {/* 唱片封套网格 */}
      {filteredTracks.length === 0 ? (
        <div className="rounded-2xl border border-hairline bg-surface py-16 px-4 text-center space-y-2.5">
          <i className="ri-disc-line text-3xl text-ink-muted opacity-50" aria-hidden="true" />
          <p className="text-xs font-medium text-ink-muted">
            {hasActiveFilter
              ? "未找到符合当前筛选条件的曲目"
              : "音廊暂未收录曲目，稍后再来听听吧"}
          </p>
          {hasActiveFilter ? (
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setSelectedChip("");
              }}
              className="mt-1 inline-flex items-center gap-1 rounded-xl border border-hairline bg-elevated px-3 py-1.5 text-xs font-medium text-ink hover:border-theme/50 hover:text-theme transition cursor-pointer"
            >
              清空筛选条件
            </button>
          ) : null}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-5 sm:gap-6">
          {filteredTracks.map((track, idx) => {
            const isCur = currentTrack ? isSameTrack(currentTrack, track) : false;
            const isPlayingThis = isCur && isPlaying;
            const subtitle = buildTrackSubtitle(track);

            const handleToggleTrack = () => {
              if (isPlayingThis) onPause();
              else onPlay(track);
            };

            return (
              <article key={`${track.id ?? "track"}-${idx}`} className="group flex flex-col">
                <div
                  className={`relative aspect-square w-full overflow-hidden rounded-2xl border bg-surface shadow-md transition-all duration-300 group-hover:-translate-y-1 group-hover:shadow-xl ${
                    isCur
                      ? "border-theme ring-2 ring-theme/25 shadow-lg"
                      : "border-hairline group-hover:border-theme/45"
                  }`}
                >
                  <button
                    type="button"
                    onClick={handleToggleTrack}
                    title={isPlayingThis ? "暂停" : "播放"}
                    aria-label={isPlayingThis ? `暂停 ${track.name}` : `播放 ${track.name}`}
                    className="relative block h-full w-full text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-theme focus-visible:ring-inset"
                  >
                    <TrackCoverImage
                      src={track.pic}
                      alt={track.name}
                      isPlaying={isPlayingThis}
                      imgClassName="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
                      discWrapperClassName="h-full w-full p-3 flex items-center justify-center bg-canvas/70"
                    />

                    {/* 封套内缘微光质感描边 */}
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 rounded-2xl ring-1 ring-inset ring-hairline/40"
                    />

                    {/* 播放中动态均衡器指示条 */}
                    {isPlayingThis ? (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute top-2.5 right-2.5 z-20 flex items-center gap-0.5 rounded-full border border-hairline bg-surface/85 px-2 py-1 backdrop-blur-md shadow-sm"
                      >
                        <span className="w-0.5 h-2.5 bg-theme rounded-full animate-bounce [animation-delay:0ms]" />
                        <span className="w-0.5 h-3.5 bg-theme rounded-full animate-bounce [animation-delay:150ms]" />
                        <span className="w-0.5 h-2 bg-theme rounded-full animate-bounce [animation-delay:300ms]" />
                      </span>
                    ) : null}

                    {/* 触感悬浮播放遮罩与圆形按钮 */}
                    <span
                      className={`pointer-events-none absolute inset-0 flex items-center justify-center bg-canvas/25 backdrop-blur-[2px] transition-opacity duration-200 ${
                        isPlayingThis
                          ? "opacity-0 group-hover:opacity-100"
                          : "opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
                      }`}
                    >
                      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-theme text-white shadow-lg transition-transform duration-200 group-hover:scale-105">
                        <i
                          className={
                            isPlayingThis
                              ? "ri-pause-fill text-lg"
                              : "ri-play-fill text-lg translate-x-0.5"
                          }
                          aria-hidden="true"
                        />
                      </span>
                    </span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleToggleTrack}
                  className="mt-3 px-0.5 text-left space-y-0.5 cursor-pointer focus:outline-none"
                >
                  <div
                    className={`truncate text-[13px] font-semibold leading-snug transition-colors ${
                      isCur ? "text-theme" : "text-ink group-hover:text-theme"
                    }`}
                    title={track.name}
                  >
                    {track.name}
                  </div>
                  <div className="truncate text-xs text-ink-muted" title={subtitle}>
                    {subtitle}
                  </div>
                </button>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
