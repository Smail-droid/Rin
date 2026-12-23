import { useMemo, useState } from "react";
import type { MusicTrack } from "../../components/music-player/types";
import { VinylDiscArt } from "../../components/music-player/vinyl-disc-art";
import { SegmentedTabs } from "../../components/segmented-tabs";
import { formatCleanSourceName } from "./types";

type GroupByMode = "album" | "artist";

interface AlbumGroup {
  key: string;
  title: string;
  subtitle: string;
  coverUrl?: string;
  tracks: MusicTrack[];
}

export interface AlbumWallViewProps {
  tracks: MusicTrack[];
  currentTrack: MusicTrack | null;
  isPlaying: boolean;
  onPlay: (track: MusicTrack) => void;
  onPause: () => void;
  onPlayAlbum?: (tracks: MusicTrack[]) => void;
}

export function resolveTrackAlbumTitle(track: MusicTrack): string {
  const album = track.album?.trim();
  if (album) return album;
  if (track.source === "r2" || (track.url && track.url.includes("/api/blob/"))) {
    return "音廊精选";
  }
  return "精选单曲";
}

export function resolveTrackArtist(track: MusicTrack): string {
  const artist = track.artist?.trim();
  return artist || "未知歌手";
}

export function isSameTrack(a: MusicTrack, b: MusicTrack): boolean {
  if (a.id !== undefined && b.id !== undefined && String(a.id) === String(b.id)) {
    return true;
  }
  return Boolean(a.url && b.url && a.url === b.url);
}

export function formatTrackDuration(track: MusicTrack): string | null {
  const raw = (track as MusicTrack & { duration?: number | string }).duration;
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
    const mins = Math.floor(raw / 60);
    const secs = Math.floor(raw % 60);
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  if (typeof raw === "string" && raw.trim()) {
    return raw.trim();
  }
  return null;
}

/**
 * Square cover artwork with graceful fallback to spinning VinylDiscArt on missing or broken image URLs.
 */
export function TrackCoverImage({
  src,
  alt,
  isPlaying,
  imgClassName = "h-full w-full object-cover",
  discWrapperClassName = "h-full w-full p-3 flex items-center justify-center bg-canvas/70",
}: {
  src?: string;
  alt: string;
  isPlaying: boolean;
  imgClassName?: string;
  discWrapperClassName?: string;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const trimmed = src?.trim() || "";
  const showImage = Boolean(trimmed) && failedSrc !== trimmed;

  if (showImage) {
    return (
      <img
        src={trimmed}
        alt={alt}
        loading="lazy"
        onError={() => setFailedSrc(trimmed)}
        className={imgClassName}
      />
    );
  }

  return (
    <div className={discWrapperClassName}>
      <VinylDiscArt isPlaying={isPlaying} className="h-full w-full" />
    </div>
  );
}

export function AlbumWallView({
  tracks,
  currentTrack,
  isPlaying,
  onPlay,
  onPause,
  onPlayAlbum,
}: AlbumWallViewProps) {
  const [groupBy, setGroupBy] = useState<GroupByMode>("album");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedGroupKey, setSelectedGroupKey] = useState<string | null>(null);

  const allGroups = useMemo<AlbumGroup[]>(() => {
    const map = new Map<
      string,
      {
        title: string;
        tracks: MusicTrack[];
        artists: string[];
        albums: string[];
        coverUrl?: string;
      }
    >();

    for (const track of tracks) {
      const albumTitle = resolveTrackAlbumTitle(track);
      const artistName = resolveTrackArtist(track);
      const key = groupBy === "album" ? albumTitle : artistName;
      let entry = map.get(key);
      if (!entry) {
        entry = {
          title: key,
          tracks: [],
          artists: [],
          albums: [],
          coverUrl: undefined,
        };
        map.set(key, entry);
      }

      entry.tracks.push(track);
      if (!entry.artists.includes(artistName)) {
        entry.artists.push(artistName);
      }
      if (!entry.albums.includes(albumTitle)) {
        entry.albums.push(albumTitle);
      }
      if (!entry.coverUrl && track.pic && track.pic.trim()) {
        entry.coverUrl = track.pic.trim();
      }
    }

    return Array.from(map.entries()).map(([key, entry]) => {
      const subtitle =
        groupBy === "album"
          ? `${
              entry.artists.length > 2
                ? `${entry.artists.slice(0, 2).join(" / ")} 等`
                : entry.artists.join(" / ")
            } · ${entry.tracks.length} 首`
          : `${entry.albums.length} 张唱片 · ${entry.tracks.length} 首`;

      return {
        key,
        title: entry.title,
        subtitle,
        coverUrl: entry.coverUrl,
        tracks: entry.tracks,
      };
    });
  }, [tracks, groupBy]);

  const filteredGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return allGroups;
    return allGroups.filter(
      (group) =>
        group.title.toLowerCase().includes(q) ||
        group.subtitle.toLowerCase().includes(q) ||
        group.tracks.some(
          (t) =>
            t.name.toLowerCase().includes(q) ||
            (t.artist && t.artist.toLowerCase().includes(q)) ||
            (t.album && t.album.toLowerCase().includes(q)),
        ),
    );
  }, [allGroups, searchQuery]);

  const selectedGroup = useMemo(
    () => (selectedGroupKey ? allGroups.find((g) => g.key === selectedGroupKey) || null : null),
    [allGroups, selectedGroupKey],
  );

  const isSelectedGroupPlaying = Boolean(
    selectedGroup &&
      isPlaying &&
      currentTrack &&
      selectedGroup.tracks.some((t) => isSameTrack(t, currentTrack)),
  );

  const handleGroupModeChange = (mode: GroupByMode) => {
    setGroupBy(mode);
    setSelectedGroupKey(null);
  };

  return (
    <div className="flex flex-col gap-5 ani-show">
      {/* 聚合模式与筛选条 */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3 flex-wrap">
          <SegmentedTabs
            ariaLabel="唱片聚合模式"
            value={groupBy}
            onChange={handleGroupModeChange}
            items={[
              { id: "album", label: "按专辑聚合", icon: "ri-album-line" },
              { id: "artist", label: "按歌手聚合", icon: "ri-user-voice-line" },
            ]}
          />

          <span className="font-mono text-xs text-ink-muted">
            {filteredGroups.length} {groupBy === "album" ? "张专辑" : "位歌手"} · {tracks.length} 首曲目
          </span>
        </div>

        <div className="relative w-full sm:w-64">
          <i className="ri-search-line pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-ink-muted" aria-hidden="true" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={groupBy === "album" ? "筛选专辑、歌手或曲名..." : "筛选歌手、专辑或曲名..."}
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
      </div>

      {/* 展开的专辑 / 歌手曲目面板 */}
      {selectedGroup ? (
        <section
          aria-label={`专辑详情：${selectedGroup.title}`}
          className="rounded-2xl border border-hairline bg-surface p-4 sm:p-5 space-y-4 shadow-md ani-show"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-hairline">
            <div className="flex items-center gap-4 min-w-0">
              <div className="h-16 w-16 sm:h-20 sm:w-20 rounded-2xl border border-hairline bg-canvas overflow-hidden shadow-md shrink-0 flex items-center justify-center">
                <TrackCoverImage
                  src={selectedGroup.coverUrl}
                  alt={selectedGroup.title}
                  isPlaying={isSelectedGroupPlaying}
                  discWrapperClassName="h-full w-full p-2 flex items-center justify-center"
                />
              </div>
              <div className="min-w-0 space-y-1">
                <span className="inline-flex items-center gap-1 text-xs font-mono uppercase tracking-wider text-theme">
                  <i className={groupBy === "album" ? "ri-album-line" : "ri-user-voice-line"} aria-hidden="true" />
                  <span>{groupBy === "album" ? "专辑曲目" : "歌手作品集"}</span>
                </span>
                <h3 className="text-sm sm:text-base font-semibold text-ink truncate">
                  {selectedGroup.title}
                </h3>
                <p className="text-xs text-ink-muted truncate">
                  {selectedGroup.subtitle}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  if (onPlayAlbum) {
                    onPlayAlbum(selectedGroup.tracks);
                  } else if (selectedGroup.tracks[0]) {
                    onPlay(selectedGroup.tracks[0]);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-theme px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-theme-hover hover:shadow-md active:scale-95 transition cursor-pointer"
              >
                <i className="ri-play-fill text-sm" aria-hidden="true" />
                <span>全部播放</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedGroupKey(null)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-hairline bg-elevated px-3 py-2 text-xs font-medium text-ink hover:border-theme/50 hover:text-theme transition cursor-pointer"
              >
                <i className="ri-arrow-left-line text-sm" aria-hidden="true" />
                <span>返回唱片墙</span>
              </button>
            </div>
          </div>

          <div className="divide-y divide-hairline/70 rounded-xl border border-hairline overflow-hidden">
            {selectedGroup.tracks.map((track, idx) => {
              const isTrackCurrent = currentTrack ? isSameTrack(currentTrack, track) : false;
              const isTrackPlaying = isTrackCurrent && isPlaying;
              const durationText = formatTrackDuration(track);

              return (
                <div
                  key={`${track.id}-${idx}`}
                  className={`flex items-center justify-between gap-3 px-3 py-2.5 text-xs transition ${
                    isTrackCurrent ? "bg-theme/[0.06]" : "hover:bg-ink/[0.03]"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <span
                      className={`w-5 text-center font-mono text-xs tabular-nums shrink-0 ${
                        isTrackCurrent ? "text-theme font-semibold" : "text-ink-muted"
                      }`}
                    >
                      {isTrackPlaying ? <i className="ri-volume-up-line text-xs" aria-hidden="true" /> : idx + 1}
                    </span>

                    <button
                      type="button"
                      onClick={() => {
                        if (isTrackPlaying) onPause();
                        else onPlay(track);
                      }}
                      aria-label={isTrackPlaying ? `暂停 ${track.name}` : `播放 ${track.name}`}
                      title={isTrackPlaying ? "暂停" : "播放"}
                      className={`h-7 w-7 rounded-full flex items-center justify-center shrink-0 transition cursor-pointer ${
                        isTrackPlaying
                          ? "bg-theme text-white shadow-sm"
                          : "bg-theme/10 text-theme hover:bg-theme hover:text-white"
                      }`}
                    >
                      <i
                        className={isTrackPlaying ? "ri-pause-fill text-xs" : "ri-play-fill text-xs translate-x-0.5"}
                        aria-hidden="true"
                      />
                    </button>

                    <div className="min-w-0 flex-1">
                      <div className={`font-medium truncate ${isTrackCurrent ? "text-theme" : "text-ink"}`}>
                        {track.name}
                      </div>
                      <div className="text-xs text-ink-muted truncate">
                        {resolveTrackArtist(track)}
                        {groupBy === "artist" ? ` · ${resolveTrackAlbumTitle(track)}` : ""}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {durationText ? (
                      <span className="font-mono text-xs text-ink-muted tabular-nums">
                        {durationText}
                      </span>
                    ) : null}
                    <span className="rounded-md border border-hairline bg-canvas/70 px-2 py-0.5 font-mono text-xs text-ink-muted">
                      {formatCleanSourceName(track)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* 唱片封面墙网格 */}
      {filteredGroups.length === 0 ? (
        <div className="rounded-2xl border border-hairline bg-surface py-16 px-4 text-center space-y-2">
          <i className="ri-album-line text-3xl text-ink-muted opacity-50" aria-hidden="true" />
          <p className="text-xs font-medium text-ink-muted">
            {searchQuery.trim()
              ? `未找到匹配 “${searchQuery.trim()}” 的${groupBy === "album" ? "专辑" : "歌手"}`
              : "当前曲库暂无可展示的唱片"}
          </p>
          {searchQuery.trim() ? (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="mt-1 inline-flex items-center gap-1 rounded-lg border border-hairline px-3 py-1 text-xs text-ink hover:border-theme hover:text-theme transition cursor-pointer"
            >
              清空筛选条件
            </button>
          ) : null}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-5 sm:gap-6">
          {filteredGroups.map((group) => {
            const isSelected = selectedGroup?.key === group.key;
            const isGroupCurrent = Boolean(
              currentTrack && group.tracks.some((t) => isSameTrack(t, currentTrack)),
            );
            const isGroupPlaying = isGroupCurrent && isPlaying;

            return (
              <article
                key={group.key}
                className={`group flex flex-col rounded-2xl p-1.5 -m-1.5 transition ${
                  isSelected
                    ? "ring-2 ring-theme/45 bg-theme/[0.04]"
                    : "hover:bg-ink/[0.025]"
                }`}
              >
                <div
                  className={`relative aspect-square rounded-2xl border bg-surface overflow-hidden shadow-md transition-all duration-300 group-hover:-translate-y-1 group-hover:shadow-xl ${
                    isGroupCurrent
                      ? "border-theme ring-2 ring-theme/25 shadow-lg"
                      : "border-hairline group-hover:border-theme/45"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedGroupKey(isSelected ? null : group.key)}
                    aria-label={`查看 ${group.title}`}
                    className="block h-full w-full text-left cursor-pointer focus:outline-none"
                  >
                    <TrackCoverImage
                      src={group.coverUrl}
                      alt={group.title}
                      isPlaying={isGroupPlaying}
                      imgClassName="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
                      discWrapperClassName="h-full w-full p-3 flex items-center justify-center bg-canvas/70"
                    />
                  </button>
                  <div className="pointer-events-none absolute inset-0 rounded-2xl ring-1 ring-inset ring-hairline/40" />

                  {isGroupPlaying ? (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute top-2.5 right-2.5 px-2 py-1 rounded-full bg-surface/85 backdrop-blur-md flex items-center gap-0.5 border border-hairline shadow-sm"
                    >
                      <span className="w-0.5 h-2 bg-theme rounded-full animate-bounce [animation-delay:0ms]" />
                      <span className="w-0.5 h-3 bg-theme rounded-full animate-bounce [animation-delay:150ms]" />
                      <span className="w-0.5 h-2 bg-theme rounded-full animate-bounce [animation-delay:300ms]" />
                    </div>
                  ) : null}

                  <div className="pointer-events-none absolute inset-0 bg-canvas/25 backdrop-blur-[2px] opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex items-center justify-center">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (isGroupPlaying) {
                          onPause();
                        } else if (group.tracks[0]) {
                          onPlay(group.tracks[0]);
                        }
                      }}
                      aria-label={isGroupPlaying ? `暂停 ${group.title}` : `播放 ${group.title}`}
                      title={isGroupPlaying ? "暂停" : "播放"}
                      className="pointer-events-auto h-11 w-11 rounded-full bg-theme text-white shadow-lg flex items-center justify-center hover:scale-105 active:scale-95 transition cursor-pointer"
                    >
                      <i
                        className={
                          isGroupPlaying
                            ? "ri-pause-fill text-lg"
                            : "ri-play-fill text-lg translate-x-0.5"
                        }
                        aria-hidden="true"
                      />
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedGroupKey(isSelected ? null : group.key)}
                  className="mt-3 px-0.5 text-left space-y-0.5 cursor-pointer focus:outline-none"
                >
                  <div
                    className={`truncate font-semibold text-[13px] leading-snug transition-colors ${
                      isGroupCurrent ? "text-theme" : "text-ink group-hover:text-theme"
                    }`}
                    title={group.title}
                  >
                    {group.title}
                  </div>
                  <div
                    className="truncate text-xs text-ink-muted"
                    title={group.subtitle}
                  >
                    {group.subtitle}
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
