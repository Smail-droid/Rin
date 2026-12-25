import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { client } from "../app/runtime";
import { ProfileContext } from "../state/profile";
import { useSiteConfig } from "../hooks/useSiteConfig";
import { useMusicPlayer } from "../components/music-player/music-player-context";
import { VinylDiscArt } from "../components/music-player/vinyl-disc-art";
import { HairlineIcon } from "../components/hairline-icons";
import { GALLERY_CONTAINER_CLASS } from "../components/page-header";
import { SeoHead } from "../components/seo-head";
import { R2MediaPickerModal } from "../components/r2-media-picker-modal";
import { emitToast } from "../utils/toast";
import {
  gdMusicService,
  syncOpenListFiles,
  persistTrackToR2,
  deleteR2Track,
  fetchR2MusicFiles,
  fetchR2StorageStats,
  renameR2Track,
  updateR2TrackCover,
  sniffR2AudioCover,
  type GdSearchResultItem,
  type R2MusicFileItem,
  type R2StorageStats,
} from "../services/music-api";
import type { MusicTrack } from "../components/music-player/types";
import {
  buildTrackFromR2File,
  cleanDisplayTitle,
  sortSearchResultsByRelevance,
  useAudioUploadQueue,
  AudioUploadCenter,
  CoverEditModal,
  MusicSettingsDrawer,
  PlaylistDataGrid,
  GalleryView,
  ExploreView,
  AlbumWallView,
  MusicShowcaseView,
  TrackCoverImage,
  resolveTrackAlbumTitle,
} from "./admin-music/index";

export function AdminMusicPage() {
  const siteConfig = useSiteConfig();
  const player = useMusicPlayer();
  const profile = useContext(ProfileContext);
  const isAdmin = Boolean(profile?.permission);

  const [activeTab, setActiveTab] = useState<
    "showcase" | "albums" | "playlist" | "explore" | "gallery"
  >(() => (isAdmin ? "gallery" : "showcase"));
  const hasUserSelectedTabRef = useRef(false);

  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [batchStatus, setBatchStatus] = useState<"idle" | "batching" | "done">("idle");
  const [customStatus, setCustomStatus] = useState<"idle" | "done">("idle");
  const [openListSyncStatus, setOpenListSyncStatus] = useState<"idle" | "syncing" | "done">("idle");
  const [syncCount, setSyncCount] = useState<number>(0);
  const [autoPersistR2, setAutoPersistR2State] = useState<boolean>(() => {
    try {
      return localStorage.getItem("rin_music_auto_persist_r2") !== "false";
    } catch (err) {
      console.warn("[AdminMusic] Failed to read autoPersistR2 preference:", err);
      return true;
    }
  });

  const setAutoPersistR2 = (val: boolean) => {
    setAutoPersistR2State(val);
    try {
      localStorage.setItem("rin_music_auto_persist_r2", String(val));
    } catch (err) {
      console.warn("[AdminMusic] Failed to save autoPersistR2 preference:", err);
    }
  };
  const [persistR2Status, setPersistR2Status] = useState<"idle" | "saving" | "done">("idle");

  // 资产库状态（仅管理员加载）
  const [displayLayout, setDisplayLayout] = useState<"grid" | "list">("grid");
  const [gridColumns, setGridColumns] = useState<6 | 8 | 10>(() => {
    try {
      return (Number(localStorage.getItem("rin_music_grid_cols")) || 6) as 6 | 8 | 10;
    } catch (err) {
      console.warn("[AdminMusic] Failed to read gridColumns preference:", err);
      return 6;
    }
  });
  const [r2Files, setR2Files] = useState<R2MusicFileItem[]>([]);
  const [r2Stats, setR2Stats] = useState<R2StorageStats | null>(null);
  const [loadingR2, setLoadingR2] = useState<boolean>(false);
  const [selectedR2Keys, setSelectedR2Keys] = useState<Set<string>>(new Set());
  const [searchR2Query, setSearchR2Query] = useState<string>("");
  const [sortR2By, setSortR2By] = useState<"newest" | "largest" | "name">("newest");
  const [editingR2Key, setEditingR2Key] = useState<string | null>(null);
  const [editingR2Name, setEditingR2Name] = useState<string>("");

  // 封面模态与媒体库
  const [autoFetchingAllCovers, setAutoFetchingAllCovers] = useState<boolean>(false);
  const [coverTargetFile, setCoverTargetFile] = useState<R2MusicFileItem | null>(null);
  const [coverInputUrl, setCoverInputUrl] = useState<string>("");
  const [isR2MediaPickerOpen, setIsR2MediaPickerOpen] = useState<boolean>(false);

  // 播放清单状态
  const [selectedTrackIds, setSelectedTrackIds] = useState<Set<string | number>>(new Set());
  const [playlistFilterMode, setPlaylistFilterMode] = useState<"all" | "group" | "artist" | "album">("all");
  const [selectedGroupTag, setSelectedGroupTag] = useState<string>("");
  const [newGroupName, setNewGroupName] = useState<string>("");
  const [showNewGroupInput, setShowNewGroupInput] = useState<boolean>(false);
  const [persistingTrackId, setPersistingTrackId] = useState<string | number | null>(null);
  const [customTrackExpanded, setCustomTrackExpanded] = useState<boolean>(false);

  // 设置抽屉
  const [settingsExpanded, setSettingsExpanded] = useState<boolean>(false);
  const [musicEnabled, setMusicEnabled] = useState(() => siteConfig.musicEnabled);
  const [musicAutoPlay, setMusicAutoPlay] = useState(() => siteConfig.musicAutoPlay);
  const [musicPosition, setMusicPosition] = useState(() => siteConfig.musicPosition || "bottom-left");
  const [musicSourceType] = useState(() => siteConfig.musicSourceType || "gdstudio");
  const [gdApi] = useState(() => siteConfig.musicGdApi || "https://music-api.gdstudio.xyz/api.php");
  const [gdSource, setGdSource] = useState(() => siteConfig.musicGdSource || "all");
  const [openlistMusicUrl, setOpenlistMusicUrl] = useState(() => siteConfig.musicOpenlistUrl || "");

  // 发现检索状态
  const [searchKeyword, setSearchKeyword] = useState("");
  const [searchMode, setSearchMode] = useState<"song" | "album">("song");
  const [isSearching, setIsSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<GdSearchResultItem[]>([]);
  const [resolvingId, setResolvingId] = useState<string | number | null>(null);
  const [deepScanning, setDeepScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState<{ totalFound: number; verified: number; excluded: number } | null>(null);
  const [deepVerifiedTracks, setDeepVerifiedTracks] = useState<MusicTrack[]>([]);
  const [exploreFeedback, setExploreFeedback] = useState<{
    type: "error" | "success" | "info";
    text: string;
  } | null>(null);

  // 直链导入
  const [customName, setCustomName] = useState("");
  const [customArtist, setCustomArtist] = useState("");
  const [customUrl, setCustomUrl] = useState("");

  // 仅管理员加载 R2 资产列表与容量统计
  const loadR2Files = async () => {
    if (!isAdmin) return;
    setLoadingR2(true);
    try {
      const [files, stats] = await Promise.all([
        fetchR2MusicFiles(),
        fetchR2StorageStats(),
      ]);
      setR2Files(files);
      setR2Stats(stats);
    } catch (e) {
      console.warn("Load R2 files failed:", e);
    } finally {
      setLoadingR2(false);
    }
  };

  useEffect(() => {
    if (!isAdmin) {
      setActiveTab((prev) =>
        !hasUserSelectedTabRef.current || prev === "gallery" ? "showcase" : prev
      );
      return;
    }
    if (!hasUserSelectedTabRef.current) {
      setActiveTab("gallery");
    }
    void loadR2Files();
  }, [isAdmin]);

  const uploadQueue = useAudioUploadQueue(r2Files, loadR2Files);

  const filteredR2Files = useMemo(() => {
    let list = [...r2Files];
    if (searchR2Query.trim()) {
      const q = searchR2Query.trim().toLowerCase();
      list = list.filter(
        (f) =>
          f.displayName.toLowerCase().includes(q) ||
          f.fileName.toLowerCase().includes(q) ||
          (f.artist && f.artist.toLowerCase().includes(q))
      );
    }

    if (sortR2By === "newest") {
      list.sort((a, b) => new Date(b.uploaded).getTime() - new Date(a.uploaded).getTime());
    } else if (sortR2By === "largest") {
      list.sort((a, b) => b.size - a.size);
    } else if (sortR2By === "name") {
      list.sort((a, b) => a.displayName.localeCompare(b.displayName, "zh-CN"));
    }

    return list;
  }, [r2Files, searchR2Query, sortR2By]);

  const albumCount = useMemo(() => {
    const set = new Set<string>();
    player.playlist.forEach((t) => set.add(resolveTrackAlbumTitle(t)));
    return set.size;
  }, [player.playlist]);

  const customGroups = useMemo(() => {
    const map = new Map<string, number>();
    player.playlist.forEach((t) => {
      const g = t.group || "默认";
      map.set(g, (map.get(g) || 0) + 1);
    });
    return Array.from(map.entries()).map(([name, count]) => ({ name, count }));
  }, [player.playlist]);

  const displayedPlaylist = useMemo(() => {
    if (playlistFilterMode === "all" || !selectedGroupTag) return player.playlist;
    if (playlistFilterMode === "group") {
      return player.playlist.filter((t) => (t.group || "默认") === selectedGroupTag);
    }
    if (playlistFilterMode === "artist") {
      return player.playlist.filter((t) => (t.artist?.trim() || "未知歌手") === selectedGroupTag);
    }
    if (playlistFilterMode === "album") {
      return player.playlist.filter((t) => resolveTrackAlbumTitle(t) === selectedGroupTag);
    }
    return player.playlist;
  }, [player.playlist, playlistFilterMode, selectedGroupTag]);

  const handleSave = async () => {
    setSaveStatus("saving");
    try {
      const { error } = await client.config.update("client", {
        "music.enabled": musicEnabled ? "true" : "false",
        "music.auto_play": musicAutoPlay ? "true" : "false",
        "music.position": musicPosition,
        "music.source_type": musicSourceType,
        "music.gd_api": gdApi.trim(),
        "music.gd_source": gdSource,
        "music.openlist_url": openlistMusicUrl.trim(),
        "music.playlist": JSON.stringify(player.playlist),
      });
      if (error) {
        throw new Error(typeof error.value === "string" ? error.value : "保存音廊配置失败");
      }
      setSaveStatus("saved");
      setTimeout(() => setSaveStatus("idle"), 2500);
    } catch (err) {
      console.warn("[AdminMusic] Save music config failed:", err);
      setSaveStatus("error");
      emitToast(err instanceof Error ? err.message : "保存音廊配置失败", "error");
      setTimeout(() => setSaveStatus("idle"), 3000);
    }
  };

  const isTrackInList = (list: MusicTrack[], track: MusicTrack) =>
    list.some(
      (t) =>
        String(t.id) === String(track.id) ||
        (t.name.trim().toLowerCase() === track.name.trim().toLowerCase() &&
          t.artist.trim().toLowerCase() === track.artist.trim().toLowerCase())
    );

  const persistPlaylistConfig = async (list: MusicTrack[]): Promise<string | null> => {
    try {
      const { error } = await client.config.update("client", {
        "music.playlist": JSON.stringify(list),
      });
      if (error) {
        const message = typeof error.value === "string" ? error.value : "保存播放清单失败";
        console.warn("[AdminMusic] Persist music.playlist failed:", message);
        return message;
      }
      return null;
    } catch (err) {
      const message = err instanceof Error && err.message ? err.message : "保存播放清单失败";
      console.warn("[AdminMusic] Persist music.playlist exception:", err);
      return message;
    }
  };

  const handleMoveTrackToIndex = (fromIdx: number, targetNumStr: string) => {
    const targetNum = parseInt(targetNumStr.trim(), 10);
    if (Number.isNaN(targetNum) || targetNum < 1) return;
    const targetIdx = Math.min(player.playlist.length, targetNum) - 1;
    if (targetIdx === fromIdx) return;

    const list = [...player.playlist];
    const [moved] = list.splice(fromIdx, 1);
    list.splice(targetIdx, 0, moved);
    player.setPlaylist(list);

    void persistPlaylistConfig(list).then((errMsg) => {
      if (errMsg) emitToast(`排序已更新，但同步服务端失败: ${errMsg}`, "error");
    });
  };

  const handleMoveToTop = (trackId: string | number) => {
    const list = [...player.playlist];
    const idx = list.findIndex((t) => t.id === trackId);
    if (idx > 0) {
      const [moved] = list.splice(idx, 1);
      list.unshift(moved);
      player.setPlaylist(list);
      void persistPlaylistConfig(list).then((errMsg) => {
        if (errMsg) emitToast(`置顶已生效，但同步服务端失败: ${errMsg}`, "error");
      });
    }
  };

  const handleBatchMoveToTop = () => {
    if (!selectedTrackIds.size) return;
    const selected = player.playlist.filter((t) => selectedTrackIds.has(t.id));
    const unselected = player.playlist.filter((t) => !selectedTrackIds.has(t.id));
    const updated = [...selected, ...unselected];
    player.setPlaylist(updated);
    void persistPlaylistConfig(updated).then((errMsg) => {
      if (errMsg) emitToast(`批量置顶已生效，但同步服务端失败: ${errMsg}`, "error");
    });
  };

  const handleSingleTrackPersist = async (track: MusicTrack) => {
    if (track.source === "r2" || track.url.includes("/api/blob/music/")) return;
    setPersistingTrackId(track.id);
    try {
      const res = await persistTrackToR2({
        url: track.url,
        trackId: track.id,
        name: `${track.artist} - ${track.name}`,
        pic: track.pic,
        artist: track.artist,
      });
      if (!res.ok) {
        emitToast(`转存 R2 失败 (${res.status || "网络"}): ${res.message}`, "error");
        return;
      }

      const permanentUrl = res.url;
      const updated = player.playlist.map((t) =>
        t.id === track.id ? { ...t, url: permanentUrl, pic: res.pic || t.pic, source: "r2", sourceName: "音廊" } : t
      );
      player.setPlaylist(updated);
      const saveErr = await persistPlaylistConfig(updated);
      if (saveErr) {
        emitToast(`音频已转存 R2，但更新歌单配置失败: ${saveErr}`, "error");
      } else {
        emitToast(`「${track.name}」已转存至音廊 R2`, "success");
      }
      await loadR2Files();
    } catch (err) {
      console.warn("Single persist failed:", err);
      emitToast(`转存 R2 失败: ${err instanceof Error ? err.message : "网络请求异常"}`, "error");
    } finally {
      setPersistingTrackId(null);
    }
  };

  const handleBatchPersistR2 = async () => {
    const list = [...player.playlist];
    const targets = list.filter((t) => t.source !== "r2" && !t.url.includes("/api/blob/"));
    if (targets.length === 0) return;

    setPersistR2Status("saving");
    let okCount = 0;
    let failCount = 0;
    let lastError = "";

    try {
      for (let i = 0; i < list.length; i++) {
        const t = list[i];
        if (t.source !== "r2" && !t.url.includes("/api/blob/")) {
          const res = await persistTrackToR2({
            url: t.url,
            trackId: t.id,
            name: `${t.artist} - ${t.name}`,
            pic: t.pic,
            artist: t.artist,
          });
          if (!res.ok) {
            failCount++;
            lastError = `(${res.status || "网络"}) ${res.message}`;
            continue;
          }
          list[i] = {
            ...t,
            url: res.url,
            pic: res.pic || t.pic,
            source: "r2",
            sourceName: "音廊",
          };
          okCount++;
        }
      }

      if (okCount === 0) {
        setPersistR2Status("idle");
        emitToast(`批量转存 R2 失败: ${lastError || "未成功转存任何曲目"}`, "error");
        return;
      }

      player.setPlaylist(list);
      const saveErr = await persistPlaylistConfig(list);
      await loadR2Files();
      setPersistR2Status("done");
      setTimeout(() => setPersistR2Status("idle"), 2500);

      if (saveErr) {
        emitToast(`已转存 ${okCount} 首，但同步歌单配置失败: ${saveErr}`, "error");
      } else if (failCount > 0) {
        emitToast(`转存完成：成功 ${okCount} 首，失败 ${failCount} 首 (${lastError})`, "info");
      } else {
        emitToast(`成功转存 ${okCount} 首至音廊 R2`, "success");
      }
    } catch (err) {
      console.warn("Batch persist R2 failed:", err);
      setPersistR2Status("idle");
      emitToast(`批量转存 R2 异常: ${err instanceof Error ? err.message : "未知错误"}`, "error");
    }
  };

  const handleSaveRenameR2 = async (key: string) => {
    if (!editingR2Name.trim()) {
      setEditingR2Key(null);
      return;
    }
    const success = await renameR2Track(key, editingR2Name.trim());
    if (success) {
      setR2Files((prev) =>
        prev.map((f) => (f.key === key ? { ...f, displayName: editingR2Name.trim() } : f))
      );
    }
    setEditingR2Key(null);
  };

  const handleSaveCover = async (file: R2MusicFileItem, newCoverUrl: string) => {
    if (!newCoverUrl.trim()) return;
    const ok = await updateR2TrackCover(file.key, newCoverUrl.trim());
    if (ok) {
      setR2Files((prev) =>
        prev.map((f) => (f.key === file.key ? { ...f, pic: newCoverUrl.trim() } : f))
      );
      const updated = player.playlist.map((t) =>
        t.url.includes(file.key) ? { ...t, pic: newCoverUrl.trim() } : t
      );
      player.setPlaylist(updated);
    }
    setCoverTargetFile(null);
    setCoverInputUrl("");
  };

  const handleAutoFetchSingleCover = async (file: R2MusicFileItem) => {
    try {
      const metaRes = await sniffR2AudioCover(file.key);
      if (metaRes.found && metaRes.pic) {
        setR2Files((prev) =>
          prev.map((f) => (f.key === file.key ? { ...f, pic: metaRes.pic } : f))
        );
        const updated = player.playlist.map((t) =>
          t.url.includes(file.key) ? { ...t, pic: metaRes.pic } : t
        );
        player.setPlaylist(updated);
        setCoverTargetFile(null);
        setCoverInputUrl("");
        return;
      }

      const cleanTitle = cleanDisplayTitle(file.displayName);
      const cleanArtist = cleanDisplayTitle(file.artist || "");
      const q = `${cleanTitle} ${cleanArtist}`.trim();
      const items = await gdMusicService.search(q, "all", 1, 3);
      for (const item of items) {
        const { track } = await gdMusicService.resolveTrackWithFallback(item, 128);
        if (track?.pic) {
          await handleSaveCover(file, track.pic);
          break;
        }
      }
    } catch (err) {
      console.warn("[AdminMusic] Auto fetch single cover failed:", err);
      emitToast("自动匹配封面失败，请稍后重试", "error");
    }
  };

  const handleAutoFetchAllMissingCovers = async () => {
    const missing = r2Files.filter((f) => !f.pic);
    if (!missing.length) return;
    setAutoFetchingAllCovers(true);
    for (const f of missing) {
      await handleAutoFetchSingleCover(f);
    }
    setAutoFetchingAllCovers(false);
  };

  const handleDeleteR2PhysicalFile = async (file: R2MusicFileItem) => {
    const success = await deleteR2Track(file.key);
    if (success) {
      setR2Files((prev) => prev.filter((f) => f.key !== file.key));
      const remaining = player.playlist.filter((t) => !t.url.includes(file.key));
      if (remaining.length !== player.playlist.length) {
        player.setPlaylist(remaining);
      }
    }
  };

  const handleImportR2ToQueue = (file: R2MusicFileItem) => {
    player.addTrack(buildTrackFromR2File(file), false);
  };

  const handleImportAllR2ToQueue = () => {
    if (r2Files.length === 0) return;
    const newTracks: MusicTrack[] = r2Files.map((file) => buildTrackFromR2File(file));
    player.setPlaylist([...player.playlist, ...newTracks]);
  };

  const handleBatchImportR2Selected = () => {
    if (!selectedR2Keys.size) return;
    r2Files
      .filter((f) => selectedR2Keys.has(f.key))
      .forEach((file) => handleImportR2ToQueue(file));
    setSelectedR2Keys(new Set());
  };

  const handleSearch = async (kwOverride?: string, srcOverride?: string) => {
    const kw = (kwOverride ?? searchKeyword).trim();
    if (!kw) return;
    setIsSearching(true);
    setExploreFeedback(null);
    gdMusicService.setEndpoint(gdApi.trim());
    try {
      const src = srcOverride ?? gdSource;
      const finalSource = searchMode === "album" && src !== "all" ? `${src}_album` : src;
      const items = await gdMusicService.search(kw, finalSource, 1, 30);
      setSearchResults(sortSearchResultsByRelevance(items, kw));
      if (items.length === 0) {
        setExploreFeedback({ type: "info", text: `未检索到与「${kw}」匹配的曲目，可尝试更换关键词或音源` });
      }
    } catch (err) {
      console.warn("Search error:", err);
      const msg = "曲目检索失败，请检查网络或切换音源重试";
      emitToast(msg, "error");
      setExploreFeedback({ type: "error", text: msg });
    } finally {
      setIsSearching(false);
    }
  };

  const handleDeepScanAndVerify = async (pages = 3) => {
    const kw = searchKeyword.trim();
    if (!kw) return;
    setDeepScanning(true);
    setExploreFeedback(null);
    setScanProgress({ totalFound: 0, verified: 0, excluded: 0 });
    setDeepVerifiedTracks([]);
    gdMusicService.setEndpoint(gdApi.trim());

    try {
      const { validTracks, excludedCount } = await gdMusicService.deepScanAndVerify(
        kw,
        gdSource,
        pages,
        (totalFound, verified, excluded) => {
          setScanProgress({ totalFound, verified, excluded });
        }
      );
      setDeepVerifiedTracks(validTracks);
      setScanProgress({
        totalFound: validTracks.length + excludedCount,
        verified: validTracks.length,
        excluded: excludedCount,
      });
    } catch (err) {
      console.warn("[AdminMusic] Deep scan failed:", err);
      const msg = "多源精选失败，请稍后重试";
      emitToast(msg, "error");
      setExploreFeedback({ type: "error", text: msg });
    } finally {
      setDeepScanning(false);
    }
  };

  const handleImportAllVerified = () => {
    if (deepVerifiedTracks.length === 0) return;
    player.setPlaylist([...player.playlist, ...deepVerifiedTracks]);
    setDeepVerifiedTracks([]);
    setScanProgress(null);
  };

  const handleResolveAndPlay = async (item: GdSearchResultItem, playNow = true) => {
    setResolvingId(item.id);
    setExploreFeedback(null);
    gdMusicService.setEndpoint(gdApi.trim());
    try {
      const { track } = await gdMusicService.resolveTrackWithFallback(item, 999);
      if (!track || !track.url) {
        const msg = "未能解析到可用音源，请尝试切换音源或重试";
        emitToast(msg, "error");
        setExploreFeedback({ type: "error", text: msg });
        return;
      }

      if (track.quality) {
        setSearchResults((prev) =>
          prev.map((r) =>
            r.id === item.id && r.source === item.source ? { ...r, quality: track.quality } : r,
          ),
        );
      }

      if (playNow) {
        player.playTemporaryTrack(track);
        return;
      }

      if (autoPersistR2 && track.url && !track.url.includes("/api/blob/")) {
        const res = await persistTrackToR2({
          url: track.url,
          trackId: track.id,
          name: `${track.artist} - ${track.name}`,
          pic: track.pic,
          artist: track.artist,
        });
        if (!res.ok) {
          const msg = `转存 R2 失败 (${res.status || "网络"}): ${res.message}`;
          emitToast(msg, "error");
          setExploreFeedback({ type: "error", text: msg });
          return;
        }
        track.url = res.url;
        track.pic = res.pic || track.pic;
        track.source = "r2";
        track.sourceName = "音廊";
      }

      const nextList = isTrackInList(player.playlist, track) ? player.playlist : [track, ...player.playlist];
      player.setPlaylist(nextList);
      const saveErr = await persistPlaylistConfig(nextList);
      if (saveErr) {
        const msg = `同步播放清单失败: ${saveErr}`;
        emitToast(msg, "error");
        setExploreFeedback({ type: "error", text: msg });
        return;
      }
      if (track.source === "r2" && isAdmin) {
        void loadR2Files();
      }
      emitToast("已收录至播放清单", "success");
      setExploreFeedback({ type: "success", text: `已收录「${track.name}」至播放清单` });
    } catch (err) {
      console.warn("[AdminMusic] Resolve/collect track failed:", err);
      const msg = err instanceof Error && err.message ? err.message : "解析或收录曲目失败";
      emitToast(msg, "error");
      setExploreFeedback({ type: "error", text: msg });
    } finally {
      setResolvingId(null);
    }
  };

  const handleBatchCollect = async () => {
    if (!searchResults.length) return;
    setBatchStatus("batching");
    setExploreFeedback(null);
    gdMusicService.setEndpoint(gdApi.trim());

    let okCount = 0;
    let failCount = 0;
    let lastError = "";
    let persistedAnyToR2 = false;
    let nextList = [...player.playlist];
    const resolvedQualities = new Map<string, string>();

    try {
      for (const item of searchResults.slice(0, 8)) {
        try {
          const { track } = await gdMusicService.resolveTrackWithFallback(item, 999);
          if (!track || !track.url) {
            failCount++;
            lastError = `「${item.name}」未能解析到可用音源`;
            continue;
          }
          if (track.quality) {
            resolvedQualities.set(`${item.source}:${item.id}`, track.quality);
          }

          if (autoPersistR2 && !track.url.includes("/api/blob/")) {
            const res = await persistTrackToR2({
              url: track.url,
              trackId: track.id,
              name: `${track.artist} - ${track.name}`,
              pic: track.pic,
              artist: track.artist,
            });
            if (!res.ok) {
              failCount++;
              lastError = `转存 R2 失败 (${res.status || "网络"}): ${res.message}`;
              continue;
            }
            track.url = res.url;
            track.pic = res.pic || track.pic;
            track.source = "r2";
            track.sourceName = "音廊";
            persistedAnyToR2 = true;
          }

          if (!isTrackInList(nextList, track)) {
            nextList = [track, ...nextList];
          }
          okCount++;
        } catch (err) {
          console.warn(`[AdminMusic] Batch collect failed for ${item.name}:`, err);
          failCount++;
          lastError = err instanceof Error && err.message ? err.message : "曲目收录异常";
        }
      }

      if (resolvedQualities.size > 0) {
        setSearchResults((prev) =>
          prev.map((r) => {
            const q = resolvedQualities.get(`${r.source}:${r.id}`);
            return q ? { ...r, quality: q } : r;
          }),
        );
      }

      if (okCount === 0) {
        setBatchStatus("idle");
        const msg = lastError ? `批量收录失败：${lastError}` : "批量收录失败：未能解析到可用音源";
        emitToast(msg, "error");
        setExploreFeedback({ type: "error", text: msg });
        return;
      }

      player.setPlaylist(nextList);
      const saveErr = await persistPlaylistConfig(nextList);
      if (persistedAnyToR2 && isAdmin) {
        void loadR2Files();
      }
      setBatchStatus("done");
      setTimeout(() => setBatchStatus("idle"), 2500);

      if (saveErr) {
        const msg = `已加入本地清单 ${okCount} 首，但同步服务端失败：${saveErr}`;
        emitToast(msg, "error");
        setExploreFeedback({ type: "error", text: msg });
      } else if (failCount > 0) {
        const msg = `收录完成：成功 ${okCount} 首，失败 ${failCount} 首`;
        emitToast(msg, "info");
        setExploreFeedback({
          type: "info",
          text: lastError ? `${msg}（${lastError}）` : msg,
        });
      } else {
        const msg = `成功收录 ${okCount} 首`;
        emitToast(msg, "success");
        setExploreFeedback({ type: "success", text: msg });
      }
    } catch (err) {
      console.warn("[AdminMusic] Batch collect unexpected failure:", err);
      setBatchStatus("idle");
      const msg = err instanceof Error && err.message ? `批量收录异常：${err.message}` : "批量收录异常";
      emitToast(msg, "error");
      setExploreFeedback({ type: "error", text: msg });
    }
  };

  const handleSyncOpenList = async () => {
    const targetUrl = openlistMusicUrl.trim();
    if (!targetUrl) return;
    setOpenListSyncStatus("syncing");
    try {
      const tracks = await syncOpenListFiles(targetUrl);
      if (tracks.length > 0) {
        player.setPlaylist([...player.playlist, ...tracks]);
        setSyncCount(tracks.length);
        setOpenListSyncStatus("done");
        setTimeout(() => setOpenListSyncStatus("idle"), 3000);
      } else {
        setOpenListSyncStatus("idle");
      }
    } catch (err) {
      console.warn("[AdminMusic] Sync OpenList failed:", err);
      emitToast("同步外部曲库失败", "error");
      setOpenListSyncStatus("idle");
    }
  };

  const handleToggleSelectAll = () => {
    if (selectedTrackIds.size === displayedPlaylist.length && displayedPlaylist.length > 0) setSelectedTrackIds(new Set());
    else setSelectedTrackIds(new Set(displayedPlaylist.map((t) => t.id)));
  };

  const handleInvertSelect = () => {
    const s = new Set<string | number>();
    displayedPlaylist.forEach((t) => {
      if (!selectedTrackIds.has(t.id)) s.add(t.id);
    });
    setSelectedTrackIds(s);
  };

  const handleBatchDelete = async () => {
    if (!selectedTrackIds.size) return;
    const remaining = player.playlist.filter((t) => !selectedTrackIds.has(t.id));
    player.setPlaylist(remaining);
    setSelectedTrackIds(new Set());
    const saveErr = await persistPlaylistConfig(remaining);
    if (saveErr) {
      emitToast(`已从清单移除，但同步服务端失败: ${saveErr}`, "error");
    }
  };

  const handleDeleteTrack = async (track: MusicTrack) => {
    const remaining = player.playlist.filter((t) => t.id !== track.id);
    player.removeTrack(track.id);
    const saveErr = await persistPlaylistConfig(remaining);
    if (saveErr) {
      emitToast(`已从清单移除，但同步服务端失败: ${saveErr}`, "error");
    }
  };

  const handleAssignGroup = (groupName: string) => {
    if (!selectedTrackIds.size || !groupName.trim()) return;
    const targetGroup = groupName.trim();
    const updated = player.playlist.map((t) => {
      if (selectedTrackIds.has(t.id)) return { ...t, group: targetGroup };
      return t;
    });
    player.setPlaylist(updated);
    void persistPlaylistConfig(updated).then((errMsg) => {
      if (errMsg) emitToast(`分组已更新，但同步服务端失败: ${errMsg}`, "error");
    });
    setNewGroupName("");
    setShowNewGroupInput(false);
  };

  const handleAddCustomTrack = () => {
    if (!customName.trim() || !customUrl.trim()) return;
    const t: MusicTrack = {
      id: `custom_${Date.now()}`,
      name: customName.trim(),
      artist: customArtist.trim() || "未知歌手",
      url: customUrl.trim(),
      pic: "",
      lyric: "",
      source: "custom",
      sourceName: "直链",
      group: selectedGroupTag || "默认",
    };
    player.addTrack(t, true);
    setCustomName("");
    setCustomArtist("");
    setCustomUrl("");
    setCustomStatus("done");
    setTimeout(() => setCustomStatus("idle"), 2500);
  };

  const handleShufflePlay = () => {
    if (player.playlist.length > 0) {
      const randomTrack = player.playlist[Math.floor(Math.random() * player.playlist.length)];
      if (randomTrack) player.play(randomTrack);
      return;
    }
    if (isAdmin && r2Files.length > 0) {
      const randomFile = r2Files[Math.floor(Math.random() * r2Files.length)];
      handleImportR2ToQueue(randomFile);
    }
  };

  const tabs: Array<{
    id: "showcase" | "albums" | "playlist" | "explore" | "gallery";
    label: string;
    icon: string;
    count?: number;
  }> = isAdmin
    ? [
        { id: "gallery", label: "音乐", icon: "ri-music-2-line", count: r2Files.length },
        { id: "albums", label: "专辑", icon: "ri-album-line", count: albumCount },
        { id: "playlist", label: "播放清单", icon: "ri-play-list-line", count: player.playlist.length },
        { id: "explore", label: "发现", icon: "ri-compass-3-line" },
      ]
    : [
        { id: "showcase", label: "音乐", icon: "ri-disc-line", count: player.playlist.length },
        { id: "albums", label: "专辑", icon: "ri-album-line", count: albumCount },
        { id: "playlist", label: "曲目", icon: "ri-play-list-line", count: player.playlist.length },
        { id: "explore", label: "发现", icon: "ri-compass-3-line" },
      ];

  const activeTrack = player.currentTrack;
  const activeTrackHasLyric = Boolean(activeTrack?.lyric?.trim());
  const activeLyricLine = useMemo(() => {
    if (!activeTrackHasLyric) return "";
    if (player.currentLyricText) return player.currentLyricText;
    const firstRaw = activeTrack?.lyric
      ?.split(/\r?\n/)
      .map((line) => line.replace(/\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\]/g, "").trim())
      .find(Boolean);
    return firstRaw || "";
  }, [activeTrack?.lyric, activeTrackHasLyric, player.currentLyricText]);

  return (
    <div className={`${GALLERY_CONTAINER_CLASS} flex flex-col gap-6 py-6 sm:py-8 pb-24 ani-show`}>
      <SeoHead
        title={`音廊 - ${siteConfig.name}`}
        description="站点音乐收藏与电台列表"
        canonicalPath="/music"
      />

      {/* 隐藏的音频文件与目录选择器（仅管理员使用） */}
      {isAdmin ? (
        <>
          <input
            ref={uploadQueue.audioFilesInputRef}
            type="file"
            accept="audio/*, .mp3, .flac, .wav, .m4a"
            multiple
            onChange={(e) => {
              if (e.target.files) uploadQueue.handleEnqueueFiles(Array.from(e.target.files));
              if (uploadQueue.audioFilesInputRef.current) uploadQueue.audioFilesInputRef.current.value = "";
            }}
            className="hidden"
          />
          <input
            ref={uploadQueue.audioFolderInputRef}
            type="file"
            // @ts-expect-error webkitdirectory is standard in browser
            webkitdirectory=""
            directory=""
            multiple
            onChange={(e) => {
              if (e.target.files) uploadQueue.handleEnqueueFiles(Array.from(e.target.files));
              if (uploadQueue.audioFolderInputRef.current) uploadQueue.audioFolderInputRef.current.value = "";
            }}
            className="hidden"
          />
        </>
      ) : null}

      {/* Editorial Listening Room Header */}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1 min-w-0">
          <p className="font-mono text-xs uppercase tracking-[0.22em] text-ink-muted whitespace-nowrap">
            LISTENING ROOM
          </p>
          <div className="flex items-baseline gap-3 flex-wrap">
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-ink whitespace-nowrap shrink-0">
              音廊
            </h1>
            <span className="font-mono text-xs text-ink-muted whitespace-nowrap">
              {albumCount} 张专辑 · {player.playlist.length} 首曲目
              {isAdmin && r2Stats
                ? ` · ${(r2Stats.musicBytes / (1024 * 1024)).toFixed(1)} MB`
                : ""}
            </span>
          </div>
        </div>

        {/* Clean Inline Action Toolbar */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleShufflePlay}
            disabled={player.playlist.length === 0 && (!isAdmin || r2Files.length === 0)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-theme px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-theme-hover active:scale-95 disabled:opacity-40 transition cursor-pointer whitespace-nowrap shrink-0"
          >
            <i className="ri-shuffle-line text-sm" aria-hidden="true" />
            <span>随机播放</span>
          </button>

          {isAdmin ? (
            <>
              <button
                type="button"
                onClick={() => uploadQueue.audioFilesInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-hairline bg-surface px-3 py-2 text-xs font-medium text-ink hover:border-theme/50 hover:text-theme transition cursor-pointer whitespace-nowrap shrink-0"
              >
                <i className="ri-upload-cloud-2-line text-sm" aria-hidden="true" />
                <span>上传音频</span>
              </button>

              <button
                type="button"
                onClick={() => uploadQueue.audioFolderInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-hairline bg-surface px-2.5 py-2 text-xs font-medium text-ink-muted hover:border-theme/50 hover:text-ink transition cursor-pointer whitespace-nowrap shrink-0"
                title="批量导入本地音频目录"
              >
                <i className="ri-folder-upload-line text-sm" aria-hidden="true" />
                <span className="hidden md:inline">导入目录</span>
              </button>

              <button
                type="button"
                onClick={() => setCustomTrackExpanded((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition cursor-pointer whitespace-nowrap shrink-0 ${
                  customTrackExpanded
                    ? "border-theme/60 bg-theme/10 text-theme"
                    : "border-hairline bg-surface text-ink hover:border-theme/50 hover:text-theme"
                }`}
              >
                <i className="ri-link text-sm" aria-hidden="true" />
                <span>直链导入</span>
              </button>

              {openlistMusicUrl ? (
                <button
                  type="button"
                  onClick={handleSyncOpenList}
                  disabled={openListSyncStatus === "syncing"}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-hairline bg-surface px-3 py-2 text-xs font-medium text-ink-muted hover:border-theme/50 hover:text-ink transition cursor-pointer whitespace-nowrap shrink-0"
                  title="同步外部存储曲库"
                >
                  <i
                    className={`ri-refresh-line text-sm ${openListSyncStatus === "syncing" ? "animate-spin text-theme" : ""}`}
                    aria-hidden="true"
                  />
                  <span>同步曲库</span>
                  {syncCount > 0 ? <span className="font-mono text-xs text-theme">+{syncCount}</span> : null}
                </button>
              ) : null}

              <button
                type="button"
                onClick={() => setSettingsExpanded((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition cursor-pointer whitespace-nowrap shrink-0 ${
                  settingsExpanded
                    ? "border-theme/60 bg-theme/10 text-theme"
                    : "border-hairline bg-surface text-ink-muted hover:border-theme/50 hover:text-ink"
                }`}
              >
                <i className="ri-settings-4-line text-sm" aria-hidden="true" />
                <span>设置</span>
              </button>

              <button
                type="button"
                onClick={handleSave}
                disabled={saveStatus === "saving"}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
                  saveStatus === "saved"
                    ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                    : saveStatus === "error"
                    ? "border-rose-500/40 bg-rose-500/10 text-rose-500"
                    : "border-hairline bg-surface text-ink hover:border-theme/50 hover:text-theme"
                }`}
              >
                {saveStatus === "saving" ? (
                  <i className="ri-loader-4-line animate-spin text-sm" aria-hidden="true" />
                ) : saveStatus === "saved" ? (
                  <i className="ri-check-line text-sm" aria-hidden="true" />
                ) : (
                  <i className="ri-save-3-line text-sm" aria-hidden="true" />
                )}
                <span>
                  {saveStatus === "saving"
                    ? "保存中…"
                    : saveStatus === "saved"
                    ? "已保存"
                    : saveStatus === "error"
                    ? "保存失败"
                    : "保存"}
                </span>
              </button>
            </>
          ) : null}
        </div>
      </header>

      {/* Expandable Inline Custom URL Bar (Admin-only) */}
      {isAdmin && customTrackExpanded ? (
        <section className="rounded-2xl border border-hairline bg-surface p-4 ani-show">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-semibold text-ink flex items-center gap-1.5">
              <i className="ri-link text-theme" aria-hidden="true" />
              <span>导入外部音频直链</span>
            </span>
            <button
              type="button"
              onClick={() => setCustomTrackExpanded(false)}
              aria-label="收起直链导入"
              className="rounded-md p-1 text-ink-muted hover:text-ink transition cursor-pointer"
            >
              <i className="ri-close-line text-sm" aria-hidden="true" />
            </button>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
            <input
              type="text"
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder="曲名（必填）"
              className="sm:col-span-3 rounded-xl border border-hairline bg-canvas/60 px-3 py-2 text-xs text-ink placeholder:text-ink-muted outline-none focus:border-theme transition"
            />
            <input
              type="text"
              value={customArtist}
              onChange={(e) => setCustomArtist(e.target.value)}
              placeholder="歌手（选填）"
              className="sm:col-span-3 rounded-xl border border-hairline bg-canvas/60 px-3 py-2 text-xs text-ink placeholder:text-ink-muted outline-none focus:border-theme transition"
            />
            <input
              type="url"
              value={customUrl}
              onChange={(e) => setCustomUrl(e.target.value)}
              placeholder="音频直链 URL（必填）"
              className="sm:col-span-4 rounded-xl border border-hairline bg-canvas/60 px-3 py-2 font-mono text-xs text-ink placeholder:text-ink-muted outline-none focus:border-theme transition"
            />
            <button
              type="button"
              onClick={handleAddCustomTrack}
              className={`sm:col-span-2 inline-flex items-center justify-center gap-1 rounded-xl px-3 py-2 text-xs font-semibold text-white transition cursor-pointer whitespace-nowrap shrink-0 ${
                customStatus === "done"
                  ? "bg-emerald-600"
                  : "bg-theme hover:bg-theme-hover"
              }`}
            >
              <i className={customStatus === "done" ? "ri-check-line" : "ri-add-line"} aria-hidden="true" />
              <span>{customStatus === "done" ? "已加入清单" : "加入清单"}</span>
            </button>
          </div>
        </section>
      ) : null}

      {/* Settings Drawer (Admin-only) */}
      {isAdmin ? (
        <MusicSettingsDrawer
          expanded={settingsExpanded}
          onClose={() => setSettingsExpanded(false)}
          musicEnabled={musicEnabled}
          setMusicEnabled={setMusicEnabled}
          musicAutoPlay={musicAutoPlay}
          setMusicAutoPlay={setMusicAutoPlay}
          musicPosition={musicPosition}
          setMusicPosition={setMusicPosition}
          openlistMusicUrl={openlistMusicUrl}
          setOpenlistMusicUrl={setOpenlistMusicUrl}
          gdSource={gdSource}
          setGdSource={setGdSource}
          onSyncOpenList={handleSyncOpenList}
          openListSyncStatus={openListSyncStatus}
          syncCount={syncCount}
        />
      ) : null}

      {/* Ambient Listening Room Hero Stage (shown when a track is active) */}
      {activeTrack ? (
        <section
          aria-label="当前播放"
          className="relative overflow-hidden rounded-2xl border border-hairline bg-surface/90 px-5 py-5 sm:px-7 sm:py-6 shadow-md"
        >
          {/* Softly diffused artwork ambient backdrop */}
          {activeTrack.pic ? (
            <>
              <img
                src={activeTrack.pic}
                alt=""
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 h-full w-full scale-125 object-cover opacity-20 blur-3xl saturate-150"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-r from-surface/90 via-surface/75 to-surface/60"
              />
            </>
          ) : (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-br from-theme/[0.12] via-surface/50 to-theme-secondary/[0.08]"
            />
          )}

          <div className="relative z-10 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-4 sm:gap-5">
              {/* Paired vinyl sleeve + spinning disc centerpiece */}
              {activeTrack.pic ? (
                <div className="relative flex items-center shrink-0 pr-5 sm:pr-7">
                  <div
                    aria-hidden="true"
                    className={`absolute right-0 top-1/2 -translate-y-1/2 h-16 w-16 sm:h-20 sm:w-20 transition-transform duration-500 ${
                      player.isPlaying ? "translate-x-0.5" : "-translate-x-1"
                    }`}
                  >
                    <VinylDiscArt isPlaying={player.isPlaying} className="h-full w-full shadow-md" />
                  </div>
                  <div className="relative z-10 h-20 w-20 sm:h-24 sm:w-24 overflow-hidden rounded-2xl border border-hairline bg-canvas shadow-lg">
                    <TrackCoverImage
                      src={activeTrack.pic}
                      alt={activeTrack.name}
                      isPlaying={player.isPlaying}
                      imgClassName="h-full w-full object-cover"
                      discWrapperClassName="h-full w-full p-2 flex items-center justify-center bg-canvas/80"
                    />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 rounded-2xl ring-1 ring-inset ring-hairline/40"
                    />
                  </div>
                </div>
              ) : (
                <div className="relative h-20 w-20 sm:h-24 sm:w-24 shrink-0 rounded-2xl border border-hairline bg-canvas/80 p-2 shadow-lg flex items-center justify-center">
                  <VinylDiscArt isPlaying={player.isPlaying} className="h-full w-full" />
                </div>
              )}

              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <span
                    className={`inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-[0.2em] ${
                      player.isPlaying ? "text-theme" : "text-ink-muted"
                    }`}
                  >
                    {player.isPlaying ? (
                      <span aria-hidden="true" className="inline-flex items-end gap-0.5 h-3">
                        <span className="w-0.5 h-2 rounded-full bg-theme animate-bounce [animation-delay:0ms]" />
                        <span className="w-0.5 h-3 rounded-full bg-theme animate-bounce [animation-delay:150ms]" />
                        <span className="w-0.5 h-1.5 rounded-full bg-theme animate-bounce [animation-delay:300ms]" />
                      </span>
                    ) : (
                      <span className="h-1.5 w-1.5 rounded-full bg-ink-muted/60" aria-hidden="true" />
                    )}
                    <span>{player.isPlaying ? "NOW PLAYING" : "PAUSED"}</span>
                  </span>

                  {activeTrack.album ? (
                    <span className="hidden sm:inline-flex items-center rounded-md border border-hairline/80 bg-canvas/60 px-2 py-0.5 text-xs text-ink-muted truncate max-w-[200px]">
                      {activeTrack.album}
                    </span>
                  ) : null}
                </div>

                <h2 className="truncate text-lg sm:text-2xl font-semibold tracking-tight text-ink">
                  {activeTrack.name}
                </h2>
                <p className="truncate text-xs sm:text-sm text-ink-muted">
                  {activeTrack.artist || "未知歌手"}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
              {activeTrackHasLyric ? (
                <button
                  type="button"
                  onClick={() => player.setShowLyrics(!player.showLyrics)}
                  aria-pressed={player.showLyrics}
                  aria-label={player.showLyrics ? "关闭悬浮歌词" : "开启悬浮歌词"}
                  title={player.showLyrics ? "关闭悬浮歌词" : "开启悬浮歌词"}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-mono font-semibold tracking-wide transition cursor-pointer backdrop-blur-md focus:outline-none focus-visible:ring-2 focus-visible:ring-theme/40 ${
                    player.showLyrics
                      ? "border-theme/50 bg-theme/15 text-theme shadow-sm"
                      : "border-hairline bg-elevated/85 text-ink-muted hover:border-theme/50 hover:text-ink"
                  }`}
                >
                  <HairlineIcon name="lyrics" size={14} strokeWidth={1.45} />
                  <span>LRC</span>
                </button>
              ) : null}

              <button
                type="button"
                onClick={player.prev}
                aria-label="上一曲"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-hairline bg-elevated/85 text-ink-muted hover:border-theme/50 hover:text-ink transition cursor-pointer backdrop-blur-md focus:outline-none focus-visible:ring-2 focus-visible:ring-theme/40"
              >
                <i className="ri-skip-back-fill text-sm" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={player.togglePlay}
                aria-label={player.isPlaying ? "暂停" : "播放"}
                className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-theme text-white shadow-md hover:bg-theme-hover active:scale-95 transition cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-theme/50"
              >
                <i
                  className={player.isPlaying ? "ri-pause-fill text-lg" : "ri-play-fill text-lg translate-x-0.5"}
                  aria-hidden="true"
                />
              </button>
              <button
                type="button"
                onClick={player.next}
                aria-label="下一曲"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-hairline bg-elevated/85 text-ink-muted hover:border-theme/50 hover:text-ink transition cursor-pointer backdrop-blur-md focus:outline-none focus-visible:ring-2 focus-visible:ring-theme/40"
              >
                <i className="ri-skip-forward-fill text-sm" aria-hidden="true" />
              </button>
            </div>
          </div>

          {activeTrackHasLyric && player.showLyrics && activeLyricLine ? (
            <div
              role="status"
              aria-live="polite"
              className="relative z-10 mt-3.5 inline-flex max-w-full items-center gap-2 rounded-full border border-hairline/80 bg-elevated/85 px-3.5 py-1.5 text-xs text-ink backdrop-blur-md shadow-sm ani-show-fast"
            >
              <HairlineIcon name="lyrics" size={13} strokeWidth={1.45} className="text-theme shrink-0" />
              <span className="truncate font-medium">{activeLyricLine}</span>
            </div>
          ) : null}
        </section>
      ) : null}

      {/* Hairline Horizontal Tab Bar */}
      <nav
        aria-label="音廊视图切换"
        className="flex items-center gap-2 sm:gap-7 overflow-x-auto scrollbar-none border-b border-hairline"
      >
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                hasUserSelectedTabRef.current = true;
                setActiveTab(tab.id);
              }}
              className={`relative inline-flex whitespace-nowrap shrink-0 items-center gap-1.5 px-2.5 sm:px-1 pb-3 pt-1 text-xs sm:text-sm font-medium transition cursor-pointer ${
                isActive ? "text-ink font-semibold" : "text-ink-muted hover:text-ink"
              }`}
            >
              <i className={`${tab.icon} text-sm ${isActive ? "text-theme" : ""}`} aria-hidden="true" />
              <span>{tab.label}</span>
              {typeof tab.count === "number" ? (
                <span className="font-mono text-xs text-ink-muted tabular-nums">
                  {tab.count}
                </span>
              ) : null}
              {isActive ? (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-theme"
                />
              ) : null}
            </button>
          );
        })}
      </nav>

      {/* Spacious Full-Width Stage */}
      <main className="w-full min-w-0">
        {activeTab === "showcase" ? (
          <MusicShowcaseView
            tracks={player.playlist}
            currentTrack={player.currentTrack}
            isPlaying={player.isPlaying}
            onPlay={(t: MusicTrack) => player.play(t)}
            onPause={() => player.pause()}
            onPlayAll={(tracks: MusicTrack[]) => {
              if (tracks[0]) player.play(tracks[0]);
            }}
          />
        ) : null}
        {activeTab === "albums" ? (
          <AlbumWallView
            tracks={player.playlist}
            currentTrack={player.currentTrack}
            isPlaying={player.isPlaying}
            onPlay={(t: MusicTrack) => player.play(t)}
            onPause={() => player.pause()}
            onPlayAlbum={(tracks: MusicTrack[]) => {
              if (tracks[0]) player.play(tracks[0]);
            }}
          />
        ) : null}

        {activeTab === "playlist" ? (
          <div className="flex flex-col gap-4 ani-show">
            <PlaylistDataGrid
              isAdmin={isAdmin}
              displayedPlaylist={displayedPlaylist}
              fullPlaylist={player.playlist}
              currentTrack={player.currentTrack}
              isPlaying={player.isPlaying}
              selectedTrackIds={selectedTrackIds}
              onSelectTrack={(id: string | number, selected: boolean) => {
                const s = new Set(selectedTrackIds);
                if (selected) s.add(id);
                else s.delete(id);
                setSelectedTrackIds(s);
              }}
              onToggleSelectAll={handleToggleSelectAll}
              onInvertSelect={handleInvertSelect}
              playlistFilterMode={playlistFilterMode}
              setPlaylistFilterMode={setPlaylistFilterMode}
              selectedGroupTag={selectedGroupTag}
              setSelectedGroupTag={setSelectedGroupTag}
              customGroups={customGroups}
              showNewGroupInput={showNewGroupInput}
              setShowNewGroupInput={setShowNewGroupInput}
              newGroupName={newGroupName}
              setNewGroupName={setNewGroupName}
              onAssignGroup={handleAssignGroup}
              onBatchMoveToTop={handleBatchMoveToTop}
              onBatchPersistR2={handleBatchPersistR2}
              onBatchDelete={handleBatchDelete}
              onResetPlaylist={async () => {
                player.clearPlaylist();
                const saveErr = await persistPlaylistConfig([]);
                if (saveErr) {
                  emitToast(`播放清单已清空，但同步服务端失败: ${saveErr}`, "error");
                }
              }}
              persistR2Status={persistR2Status}
              persistingTrackId={persistingTrackId}
              onSingleTrackPersist={handleSingleTrackPersist}
              onMoveTrackToIndex={handleMoveTrackToIndex}
              onMoveToTop={handleMoveToTop}
              onPlay={(t: MusicTrack) => player.play(t)}
              onPause={() => player.pause()}
              onDeleteTrack={handleDeleteTrack}
            />
          </div>
        ) : null}

        {activeTab === "explore" ? (
          <ExploreView
            isAdmin={isAdmin}
            autoPersistR2={autoPersistR2}
            setAutoPersistR2={setAutoPersistR2}
            searchMode={searchMode}
            setSearchMode={setSearchMode}
            searchKeyword={searchKeyword}
            setSearchKeyword={setSearchKeyword}
            onSearch={handleSearch}
            isSearching={isSearching}
            deepScanning={deepScanning}
            onDeepScanAndVerify={handleDeepScanAndVerify}
            scanProgress={scanProgress}
            deepVerifiedTracks={deepVerifiedTracks}
            onImportAllVerified={handleImportAllVerified}
            searchResults={searchResults}
            onBatchCollect={handleBatchCollect}
            batchStatus={batchStatus}
            resolvingId={resolvingId}
            onResolveAndPlay={handleResolveAndPlay}
            playlist={player.playlist}
            feedbackMessage={exploreFeedback}
          />
        ) : null}

        {isAdmin && activeTab === "gallery" ? (
          <div
            onDragEnter={uploadQueue.handleDragEnter}
            onDragOver={uploadQueue.handleDragOver}
            onDragLeave={uploadQueue.handleDragLeave}
            onDrop={uploadQueue.handleDrop}
            className={`relative flex flex-col gap-4 ani-show ${
              uploadQueue.isDragOverGallery ? "rounded-2xl bg-theme/5 ring-2 ring-theme/40" : ""
            }`}
          >
            {uploadQueue.isDragOverGallery ? (
              <div className="pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-theme bg-elevated/85 backdrop-blur-md ani-show">
                <i className="ri-folder-music-line text-4xl text-theme" aria-hidden="true" />
                <p className="mt-2 text-sm font-semibold text-ink">松开以导入音频文件与目录</p>
                <p className="mt-1 text-xs text-ink-muted">自动解析子目录并过滤重复曲目</p>
              </div>
            ) : null}

            {uploadQueue.showUploadPanel || uploadQueue.uploadTasks.length > 0 ? (
              <AudioUploadCenter
                uploadTasks={uploadQueue.uploadTasks}
                filteredUploadTasks={uploadQueue.filteredUploadTasks}
                uploadStats={uploadQueue.uploadStats}
                uploadFilterTab={uploadQueue.uploadFilterTab}
                setUploadFilterTab={uploadQueue.setUploadFilterTab}
                onStartAll={uploadQueue.handleStartAllUploads}
                onPauseAll={uploadQueue.handlePauseAllUploads}
                onRetryFailed={uploadQueue.handleRetryAllFailed}
                onClearPanel={uploadQueue.handleClearTaskPanel}
                onClosePanel={() => uploadQueue.setShowUploadPanel(false)}
                onPauseTask={uploadQueue.handlePauseTask}
                onResumeTask={uploadQueue.handleResumeTask}
                onCancelTask={uploadQueue.handleCancelTask}
              />
            ) : null}

            <GalleryView
              displayLayout={displayLayout}
              setDisplayLayout={setDisplayLayout}
              gridColumns={gridColumns}
              setGridColumns={setGridColumns}
              r2Files={r2Files}
              filteredR2Files={filteredR2Files}
              searchR2Query={searchR2Query}
              setSearchR2Query={setSearchR2Query}
              sortR2By={sortR2By}
              setSortR2By={setSortR2By}
              selectedR2Keys={selectedR2Keys}
              setSelectedR2Keys={setSelectedR2Keys}
              editingR2Key={editingR2Key}
              setEditingR2Key={setEditingR2Key}
              editingR2Name={editingR2Name}
              setEditingR2Name={setEditingR2Name}
              onSaveRenameR2={handleSaveRenameR2}
              autoFetchingAllCovers={autoFetchingAllCovers}
              onAutoFetchAllMissingCovers={handleAutoFetchAllMissingCovers}
              onBatchImportR2Selected={handleBatchImportR2Selected}
              onImportAllR2ToQueue={handleImportAllR2ToQueue}
              onImportR2ToQueue={handleImportR2ToQueue}
              onDeleteR2PhysicalFile={handleDeleteR2PhysicalFile}
              onOpenCoverModal={(file: R2MusicFileItem) => {
                setCoverTargetFile(file);
                setCoverInputUrl(file.pic || "");
              }}
              onTriggerUploadClick={() => uploadQueue.audioFilesInputRef.current?.click()}
              onRefreshR2={loadR2Files}
              loadingR2={loadingR2}
              playlist={player.playlist}
              currentTrack={player.currentTrack}
              isPlaying={player.isPlaying}
              onPlayTrack={(t: MusicTrack) => player.play(t)}
              onPauseTrack={() => player.pause()}
            />
          </div>
        ) : null}
      </main>

      {/* 封面编辑弹窗（仅管理员） */}
      {isAdmin ? (
        <CoverEditModal
          coverTargetFile={coverTargetFile}
          coverInputUrl={coverInputUrl}
          setCoverInputUrl={setCoverInputUrl}
          onClose={() => setCoverTargetFile(null)}
          onSave={handleSaveCover}
          onAutoSniff={handleAutoFetchSingleCover}
          onOpenMediaPicker={() => setIsR2MediaPickerOpen(true)}
        />
      ) : null}

      {isAdmin && isR2MediaPickerOpen ? (
        <R2MediaPickerModal
          isOpen={isR2MediaPickerOpen}
          onClose={() => setIsR2MediaPickerOpen(false)}
          onSelect={(url) => {
            setCoverInputUrl(url);
            setIsR2MediaPickerOpen(false);
          }}
          title="选择唱片封面"
        />
      ) : null}
    </div>
  );
}
