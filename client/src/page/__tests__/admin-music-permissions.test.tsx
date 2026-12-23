import "../../test/setup";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, mock } from "bun:test";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { AdminMusicPage } from "../admin-music";
import { PlaylistDataGrid } from "../admin-music/playlist-datagrid";
import { ExploreView } from "../admin-music/explore-view";
import { AlbumWallView } from "../admin-music/album-wall-view";
import { MusicShowcaseView } from "../admin-music/music-showcase-view";
import { MusicSettingsDrawer } from "../admin-music/settings-drawer";
import { GalleryView } from "../admin-music/gallery-view";
import { formatCleanSourceName } from "../admin-music/types";
import { HairlineIcon } from "../../components/hairline-icons";
import { SidebarNav } from "../../components/sidebar-nav";
import { MusicPlayerProvider, useMusicPlayer } from "../../components/music-player/music-player-context";
import { ClientConfigContext, ConfigWrapper, defaultClientConfig } from "../../state/config";
import { ProfileContext } from "../../state/profile";
import { persistTrackToR2, syncOpenListFiles } from "../../services/music-api";
import type { MusicTrack } from "../../components/music-player/types";

const originalFetch = globalThis.fetch;
const originalLocalStorage = (globalThis as Record<string, unknown>).localStorage;
const originalAudioPlay = globalThis.window?.HTMLMediaElement?.prototype?.play;
const originalAudioPause = globalThis.window?.HTMLMediaElement?.prototype?.pause;
const originalAudioLoad = globalThis.window?.HTMLMediaElement?.prototype?.load;

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

afterEach(() => {
  cleanup();
  globalThis.fetch = originalFetch;
  if (originalLocalStorage === undefined) {
    delete (globalThis as Record<string, unknown>).localStorage;
  } else {
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      writable: true,
      value: originalLocalStorage,
    });
  }
  if (globalThis.window?.HTMLMediaElement?.prototype) {
    if (originalAudioPlay) globalThis.window.HTMLMediaElement.prototype.play = originalAudioPlay;
    if (originalAudioPause) globalThis.window.HTMLMediaElement.prototype.pause = originalAudioPause;
    if (originalAudioLoad) globalThis.window.HTMLMediaElement.prototype.load = originalAudioLoad;
  }
});

const sampleTracks: MusicTrack[] = [
  {
    id: "track-1",
    name: "夜曲",
    artist: "周杰伦",
    album: "十一月的萧邦",
    url: "https://example.com/api/blob/music/1.mp3",
    source: "r2",
    sourceName: "音廊",
    group: "默认",
  },
];

function renderPlaylistGrid(isAdmin: boolean) {
  return render(
    <PlaylistDataGrid
      isAdmin={isAdmin}
      displayedPlaylist={sampleTracks}
      fullPlaylist={sampleTracks}
      currentTrack={null}
      isPlaying={false}
      selectedTrackIds={new Set()}
      onSelectTrack={mock()}
      onToggleSelectAll={mock()}
      onInvertSelect={mock()}
      playlistFilterMode="all"
      setPlaylistFilterMode={mock()}
      selectedGroupTag=""
      setSelectedGroupTag={mock()}
      customGroups={[{ name: "默认", count: 1 }]}
      showNewGroupInput={false}
      setShowNewGroupInput={mock()}
      newGroupName=""
      setNewGroupName={mock()}
      onAssignGroup={mock()}
      onBatchMoveToTop={mock()}
      onBatchPersistR2={mock()}
      onBatchDelete={mock()}
      onResetPlaylist={mock()}
      persistR2Status="idle"
      persistingTrackId={null}
      onSingleTrackPersist={mock()}
      onMoveTrackToIndex={mock()}
      onMoveToTop={mock()}
      onPlay={mock()}
      onPause={mock()}
      onDeleteTrack={mock()}
    />,
  );
}

describe("Music studio visitor vs admin permission isolation", () => {
  it("hides playlist mutation controls and checkboxes for unauthenticated visitors while allowing playback", () => {
    const { queryByText, queryByRole, getByTitle } = renderPlaylistGrid(false);

    expect(queryByText("全选")).toBeNull();
    expect(queryByText("反选")).toBeNull();
    expect(queryByText("全部转存音廊")).toBeNull();
    expect(queryByText("删除")).toBeNull();
    expect(queryByText("重置")).toBeNull();
    expect(queryByText("+ 新建分组")).toBeNull();
    expect(queryByRole("checkbox")).toBeNull();
    expect(queryByRole("spinbutton")).toBeNull();
    expect(getByTitle("播放")).toBeDefined();
  });

  it("shows full playlist management controls for admins", () => {
    const { getByText, getAllByRole } = renderPlaylistGrid(true);

    expect(getByText("全选")).toBeDefined();
    expect(getByText("全部转存音廊")).toBeDefined();
    expect(getByText("删除")).toBeDefined();
    expect(getByText("+ 新建分组")).toBeDefined();
    expect(getAllByRole("checkbox").length).toBeGreaterThan(0);
  });

  it("hides R2 persistence and collection actions from guests in ExploreView while keeping audition", () => {
    const { queryByText, getByText } = render(
      <ExploreView
        isAdmin={false}
        autoPersistR2={true}
        setAutoPersistR2={mock()}
        searchMode="song"
        setSearchMode={mock()}
        searchKeyword="夜曲"
        setSearchKeyword={mock()}
        onSearch={mock()}
        isSearching={false}
        deepScanning={false}
        onDeepScanAndVerify={mock()}
        scanProgress={null}
        deepVerifiedTracks={[]}
        onImportAllVerified={mock()}
        searchResults={[{ id: "1", name: "夜曲", artist: "周杰伦", source: "netease" }]}
        onBatchCollect={mock()}
        batchStatus="idle"
        resolvingId={null}
        onResolveAndPlay={mock()}
        playlist={[]}
      />,
    );

    expect(queryByText("收录时自动转存音廊")).toBeNull();
    expect(queryByText("批量收录前8首")).toBeNull();
    expect(queryByText("收录")).toBeNull();
    expect(getByText("试听")).toBeDefined();
  });

  it("renders Navidrome AlbumWallView with album/artist aggregation, inline tracklist, and read-only playback", () => {
    const onPlay = mock();
    const onPlayAlbum = mock();
    const { getByText, getByLabelText, queryByText } = render(
      <AlbumWallView
        tracks={sampleTracks}
        currentTrack={null}
        isPlaying={false}
        onPlay={onPlay}
        onPause={mock()}
        onPlayAlbum={onPlayAlbum}
      />,
    );

    expect(getByText("十一月的萧邦")).toBeDefined();
    expect(queryByText("删除")).toBeNull();

    fireEvent.click(getByLabelText("查看 十一月的萧邦"));
    expect(getByText("夜曲")).toBeDefined();
    fireEvent.click(getByText("全部播放"));
    expect(onPlayAlbum).toHaveBeenCalledTimes(1);

    fireEvent.click(getByText("按歌手聚合"));
    expect(getByText("周杰伦")).toBeDefined();
  });

  it("renders visitor PlaylistDataGrid as a clean liner-note tracklist without a table element", () => {
    const onPlay = mock();
    const onPause = mock();
    const { container, queryByRole, getByText, getByTitle } = render(
      <PlaylistDataGrid
        isAdmin={false}
        displayedPlaylist={sampleTracks}
        fullPlaylist={sampleTracks}
        currentTrack={null}
        isPlaying={false}
        selectedTrackIds={new Set()}
        onSelectTrack={mock()}
        onToggleSelectAll={mock()}
        onInvertSelect={mock()}
        playlistFilterMode="all"
        setPlaylistFilterMode={mock()}
        selectedGroupTag=""
        setSelectedGroupTag={mock()}
        customGroups={[{ name: "默认", count: 1 }]}
        showNewGroupInput={false}
        setShowNewGroupInput={mock()}
        newGroupName=""
        setNewGroupName={mock()}
        onAssignGroup={mock()}
        onBatchMoveToTop={mock()}
        onBatchPersistR2={mock()}
        onBatchDelete={mock()}
        onResetPlaylist={mock()}
        persistR2Status="idle"
        persistingTrackId={null}
        onSingleTrackPersist={mock()}
        onMoveTrackToIndex={mock()}
        onMoveToTop={mock()}
        onPlay={onPlay}
        onPause={onPause}
        onDeleteTrack={mock()}
      />,
    );

    expect(container.querySelector("table")).toBeNull();
    expect(queryByRole("table")).toBeNull();
    expect(getByText("01")).toBeDefined();
    expect(getByText("夜曲")).toBeDefined();
    expect(getByText("周杰伦")).toBeDefined();
    expect(getByText("十一月的萧邦")).toBeDefined();

    fireEvent.click(getByTitle("播放"));
    expect(onPlay).toHaveBeenCalledTimes(1);
    expect(onPlay).toHaveBeenCalledWith(sampleTracks[0]);
  });

  it("renders MusicShowcaseView cover grid with artwork and VinylDiscArt fallback, playback, and filters", async () => {
    const showcaseTracks: MusicTrack[] = [
      {
        id: "track-art",
        name: "七里香",
        artist: "周杰伦",
        album: "七里香",
        url: "https://example.com/api/blob/music/qilixiang.mp3",
        pic: "https://example.com/covers/qilixiang.jpg",
        source: "r2",
        group: "华语",
      },
      {
        id: "track-vinyl",
        name: "Summer",
        artist: "久石让",
        album: "菊次郎的夏天",
        url: "https://example.com/api/blob/music/summer.mp3",
        source: "r2",
        group: "纯音",
      },
    ];

    const onPlay = mock();
    const onPause = mock();
    const onPlayAll = mock();

    const { container, getByAltText, getByPlaceholderText, getByText, getByLabelText, queryByText, rerender } = render(
      <MusicShowcaseView
        tracks={showcaseTracks}
        currentTrack={null}
        isPlaying={false}
        onPlay={onPlay}
        onPause={onPause}
        onPlayAll={onPlayAll}
      />,
    );

    // Artwork image and SVG vinyl disc fallback both render cleanly
    const coverImg = getByAltText("七里香") as HTMLImageElement;
    expect(coverImg.getAttribute("src")).toBe("https://example.com/covers/qilixiang.jpg");
    expect(container.querySelector("svg")).not.toBeNull();

    // Clicking a cover sleeve plays the track
    fireEvent.click(getByLabelText("播放 七里香"));
    expect(onPlay).toHaveBeenCalledTimes(1);
    expect(onPlay).toHaveBeenCalledWith(showcaseTracks[0]);

    // Quick Play All CTA triggers onPlayAll with visible tracks
    fireEvent.click(getByText("全部播放"));
    expect(onPlayAll).toHaveBeenCalledTimes(1);
    expect(onPlayAll).toHaveBeenCalledWith(showcaseTracks);

    // Group chip filter narrows visible tracks cleanly
    fireEvent.click(getByText("纯音"));
    expect(queryByText("七里香")).toBeNull();
    expect(getByText("Summer")).toBeDefined();

    // Switching to Artist dimension shows artist chips and filters
    fireEvent.click(getByText("按歌手"));
    fireEvent.click(getByText("周杰伦"));
    expect(getByText("七里香")).toBeDefined();
    expect(queryByText("Summer")).toBeNull();

    // Reset chip and filter by search query
    fireEvent.click(getByText("全部"));
    const searchInput = getByPlaceholderText("搜索曲名、歌手或专辑...") as HTMLInputElement;
    const user = userEvent.setup({ document });
    await user.type(searchInput, "菊次郎");
    await waitFor(() => {
      expect(queryByText("七里香")).toBeNull();
    });
    expect(getByText("Summer")).toBeDefined();

    // Clear search via the clear button and verify active playing track triggers onPause
    fireEvent.click(getByLabelText("清空筛选"));
    await waitFor(() => {
      expect(getByText("七里香")).toBeDefined();
    });
    rerender(
      <MusicShowcaseView
        tracks={showcaseTracks}
        currentTrack={showcaseTracks[0]}
        isPlaying={true}
        onPlay={onPlay}
        onPause={onPause}
        onPlayAll={onPlayAll}
      />,
    );
    fireEvent.click(getByLabelText("暂停 七里香"));
    expect(onPause).toHaveBeenCalledTimes(1);
  });

  it("lands unauthenticated visitors on MusicShowcaseView by default and hydrates cleanly to admin gallery", async () => {
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      writable: true,
      value: createMemoryStorage(),
    });
    if (globalThis.window?.HTMLMediaElement?.prototype) {
      globalThis.window.HTMLMediaElement.prototype.play = mock(async () => undefined);
      globalThis.window.HTMLMediaElement.prototype.pause = mock();
      globalThis.window.HTMLMediaElement.prototype.load = mock();
    }
    globalThis.fetch = mock(async () =>
      new Response(JSON.stringify({ files: [], totalCount: 0, musicBytes: 0 }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    ) as unknown as typeof fetch;

    const configWrapper = new ConfigWrapper(
      { "music.playlist": JSON.stringify(sampleTracks) },
      defaultClientConfig,
    );

    const { container, getByText } = render(
      <ClientConfigContext.Provider value={configWrapper}>
        <MusicPlayerProvider>
          <ProfileContext.Provider value={null}>
            <AdminMusicPage />
          </ProfileContext.Provider>
        </MusicPlayerProvider>
      </ClientConfigContext.Provider>,
    );

    // Visitor lands on Cover Showcase ("音乐") with "全部播放" and zero <table>
    expect(getByText("音乐")).toBeDefined();
    expect(getByText("专辑")).toBeDefined();
    expect(getByText("曲目")).toBeDefined();
    expect(getByText("发现")).toBeDefined();
    expect(getByText("全部播放")).toBeDefined();
    expect(container.querySelector("table")).toBeNull();

    // Switching to "曲目" renders visitor clean tracklist (still no <table>)
    fireEvent.click(getByText("曲目"));
    expect(getByText("01")).toBeDefined();
    expect(container.querySelector("table")).toBeNull();

    // Hydrating profile to admin switches untouched tab to admin gallery; first mount a fresh visitor
    cleanup();
    const adminRender = render(
      <ClientConfigContext.Provider value={configWrapper}>
        <MusicPlayerProvider>
          <ProfileContext.Provider value={null}>
            <AdminMusicPage />
          </ProfileContext.Provider>
        </MusicPlayerProvider>
      </ClientConfigContext.Provider>,
    );
    expect(adminRender.queryByText("上传音频")).toBeNull();

    await act(async () => {
      adminRender.rerender(
        <ClientConfigContext.Provider value={configWrapper}>
          <MusicPlayerProvider>
            <ProfileContext.Provider
              value={{ id: 1, name: "admin", avatar: "", permission: true }}
            >
              <AdminMusicPage />
            </ProfileContext.Provider>
          </MusicPlayerProvider>
        </ClientConfigContext.Provider>,
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(adminRender.getByText("上传音频")).toBeDefined();
    expect(adminRender.getByText("队列")).toBeDefined();
    expect(adminRender.queryByText("曲目")).toBeNull();
  });
});

describe("persistTrackToR2 structured error propagation", () => {
  const samplePayload = {
    url: "https://cdn.example.com/song.mp3",
    trackId: "gd_netease_123",
    name: "周杰伦 - 夜曲",
    pic: "https://cdn.example.com/cover.jpg",
    artist: "周杰伦",
  };

  it("returns { ok: true, url, pic } when server responds with permanentUrl", async () => {
    globalThis.fetch = mock(async () =>
      new Response(
        JSON.stringify({
          permanentUrl: "https://blog.example.com/api/blob/music/123.mp3",
          pic: "https://blog.example.com/api/blob/music/123.jpg",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    ) as unknown as typeof fetch;

    const result = await persistTrackToR2(samplePayload);
    expect(result).toEqual({
      ok: true,
      url: "https://blog.example.com/api/blob/music/123.mp3",
      pic: "https://blog.example.com/api/blob/music/123.jpg",
    });
  });

  it("returns { ok: false, status: 400, message } when server rejects with 400 JSON error", async () => {
    globalThis.fetch = mock(async () =>
      new Response(JSON.stringify({ error: "不支持的音频源地址" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      }),
    ) as unknown as typeof fetch;

    const result = await persistTrackToR2(samplePayload);
    expect(result).toEqual({
      ok: false,
      status: 400,
      message: "不支持的音频源地址",
    });
  });

  it("returns { ok: false, status: 403, message } when server rejects unauthorized persist request", async () => {
    globalThis.fetch = mock(async () =>
      new Response(JSON.stringify({ message: "需要管理员权限" }), {
        status: 403,
        headers: { "Content-Type": "application/json" },
      }),
    ) as unknown as typeof fetch;

    const result = await persistTrackToR2(samplePayload);
    expect(result).toEqual({
      ok: false,
      status: 403,
      message: "需要管理员权限",
    });
  });

  it("returns { ok: false, status: 502, message } with plain text body when upstream fails", async () => {
    globalThis.fetch = mock(async () =>
      new Response("Upstream audio fetch timed out", {
        status: 502,
        headers: { "Content-Type": "text/plain" },
      }),
    ) as unknown as typeof fetch;

    const result = await persistTrackToR2(samplePayload);
    expect(result).toEqual({
      ok: false,
      status: 502,
      message: "Upstream audio fetch timed out",
    });
  });

  it("returns { ok: false } when server responds 200 without permanentUrl", async () => {
    globalThis.fetch = mock(async () =>
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    ) as unknown as typeof fetch;

    const result = await persistTrackToR2(samplePayload);
    expect(result).toEqual({
      ok: false,
      status: 200,
      message: "服务端未返回永久音频地址",
    });
  });

  it("returns { ok: false, status: 0, message } on network exception", async () => {
    globalThis.fetch = mock(async () => {
      throw new Error("Network disconnected");
    }) as unknown as typeof fetch;

    const result = await persistTrackToR2(samplePayload);
    expect(result).toEqual({
      ok: false,
      status: 0,
      message: "Network disconnected",
    });
  });
});

describe("OpenList copy cleanup, LRC icon, sidebar floating lyrics & zero background lyric matching", () => {
  it("removes all 5T and yourdomain.com copy from MusicSettingsDrawer, music-api, and formatCleanSourceName", async () => {
    const { container, getByText, getByPlaceholderText } = render(
      <MusicSettingsDrawer
        expanded={true}
        onClose={mock()}
        musicEnabled={true}
        setMusicEnabled={mock()}
        musicAutoPlay={false}
        setMusicAutoPlay={mock()}
        musicPosition="bottom-left"
        setMusicPosition={mock()}
        openlistMusicUrl=""
        setOpenlistMusicUrl={mock()}
        gdSource="all"
        setGdSource={mock()}
        onSyncOpenList={mock()}
        openListSyncStatus="idle"
        syncCount={0}
      />,
    );

    expect(getByText("OpenList 音频目录直链路径")).toBeDefined();
    expect(getByText("扫描并同步音频")).toBeDefined();
    expect(getByPlaceholderText("https://openlist.example.com/Music/")).toBeDefined();
    expect(container.textContent).not.toContain("5T");
    expect(container.textContent).not.toContain("yourdomain.com");

    globalThis.fetch = mock(async () =>
      new Response(
        JSON.stringify({
          code: 200,
          data: {
            content: [{ is_dir: false, name: "晴天.mp3", size: 4096 }],
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    ) as unknown as typeof fetch;

    const synced = await syncOpenListFiles("https://openlist.example.com/Music/");
    expect(synced.length).toBe(1);
    expect(synced[0].artist).toBe("音廊原声");
    expect(synced[0].album).toBe("OpenList 音频库");
    expect(synced[0].sourceName).toBe("OpenList");
    expect(synced[0].group).toBe("OpenList 曲库");
    expect(JSON.stringify(synced)).not.toContain("5T");
    expect(formatCleanSourceName(synced[0])).toBe("OpenList");
  });

  it("HairlineIcon name=\"lyrics\" renders the LRC frame SVG (rect) and NO 3-line list bars", () => {
    const { container } = render(<HairlineIcon name="lyrics" />);
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();

    const rect = svg?.querySelector("rect");
    expect(rect).not.toBeNull();
    expect(rect?.getAttribute("x")).toBe("2.5");
    expect(rect?.getAttribute("y")).toBe("6");
    expect(rect?.getAttribute("width")).toBe("19");
    expect(rect?.getAttribute("height")).toBe("12");
    expect(rect?.getAttribute("rx")).toBe("3");

    // Ensure old 3-line list + note SVG elements are gone
    expect(svg?.querySelector("circle")).toBeNull();
    const paths = Array.from(svg?.querySelectorAll("path") || []);
    expect(paths.length).toBe(3);
    const pathDefs = paths.map((p) => p.getAttribute("d") || "");
    expect(pathDefs).not.toContain("M5 7h14");
    expect(pathDefs).not.toContain("M5 12h10");
    expect(pathDefs).not.toContain("M5 17h7");
  });

  it("SidebarNav does NOT render inline '侧边栏实时歌词' even when parsedLyrics has lines, while retaining floating lyrics toggle", () => {
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      writable: true,
      value: createMemoryStorage(),
    });
    if (globalThis.window?.HTMLMediaElement?.prototype) {
      globalThis.window.HTMLMediaElement.prototype.play = mock(async () => undefined);
      globalThis.window.HTMLMediaElement.prototype.pause = mock();
      globalThis.window.HTMLMediaElement.prototype.load = mock();
    }

    const trackWithLyrics: MusicTrack = {
      ...sampleTracks[0],
      lyric: "[00:00.00] 第一句歌词\n[00:15.00] 第二句歌词\n[00:30.00] 第三句歌词",
    };

    const configWrapper = new ConfigWrapper(
      {
        "nav.sidebar_enabled": "true",
        "music.enabled": "true",
        "music.playlist": JSON.stringify([trackWithLyrics]),
      },
      defaultClientConfig,
    );

    const { hook } = memoryLocation({ path: "/" });
    const { getByRole, queryByRole, queryByText } = render(
      <Router hook={hook}>
        <ClientConfigContext.Provider value={configWrapper}>
          <MusicPlayerProvider>
            <ProfileContext.Provider value={null}>
              <SidebarNav collapsed={false} />
            </ProfileContext.Provider>
          </MusicPlayerProvider>
        </ClientConfigContext.Provider>
      </Router>,
    );

    // Inline sidebar lyrics strip must not render
    expect(queryByRole("region", { name: "侧边栏实时歌词" })).toBeNull();
    expect(queryByText("第二句歌词")).toBeNull();

    // Floating lyrics toggle button remains available and toggles the floating status pill
    const toggleBtn = getByRole("button", { name: "开启悬浮歌词" });
    expect(toggleBtn.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(toggleBtn);
    expect(getByRole("button", { name: "关闭悬浮歌词" }).getAttribute("aria-pressed")).toBe("true");
    expect(getByRole("status").textContent).toContain("第一句歌词");

    fireEvent.click(getByRole("button", { name: "关闭悬浮歌词" }));
    expect(queryByRole("status")).toBeNull();
  });

  it("playing a track without lyrics inside MusicPlayerProvider makes ZERO /api/music/search or /api/music/lyric requests", async () => {
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      writable: true,
      value: createMemoryStorage(),
    });
    if (globalThis.window?.HTMLMediaElement?.prototype) {
      globalThis.window.HTMLMediaElement.prototype.play = mock(async () => undefined);
      globalThis.window.HTMLMediaElement.prototype.pause = mock();
      globalThis.window.HTMLMediaElement.prototype.load = mock();
    }

    const fetchSpy = mock(async (..._args: unknown[]) =>
      new Response(JSON.stringify([]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const trackNoLyric: MusicTrack = {
      id: "gd_netease_999",
      name: "晴天",
      artist: "周杰伦",
      url: "https://example.com/api/blob/music/qingtian.mp3",
      source: "r2",
      lyric: "",
    };

    const configWrapper = new ConfigWrapper(
      { "music.playlist": JSON.stringify([trackNoLyric]) },
      defaultClientConfig,
    );

    function PlayerHarness() {
      const { play, currentTrack } = useMusicPlayer();
      return (
        <div>
          <span data-testid="track-name">{currentTrack?.name ?? "none"}</span>
          <button type="button" onClick={() => play(trackNoLyric)}>
            触发播放
          </button>
        </div>
      );
    }

    const { getByText, getByTestId } = render(
      <ClientConfigContext.Provider value={configWrapper}>
        <MusicPlayerProvider>
          <PlayerHarness />
        </MusicPlayerProvider>
      </ClientConfigContext.Provider>,
    );

    expect(getByTestId("track-name").textContent).toBe("晴天");
    fireEvent.click(getByText("触发播放"));

    await act(async () => {
      await Promise.resolve();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    const requestedUrls = fetchSpy.mock.calls.map((args) => String(args[0] ?? ""));
    expect(requestedUrls.some((u) => u.includes("/api/music/search"))).toBe(false);
    expect(requestedUrls.some((u) => u.includes("/api/music/lyric"))).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("removes lyric matching buttons and lyric status pills from admin PlaylistDataGrid and GalleryView", () => {
    const adminView = render(
      <PlaylistDataGrid
        isAdmin={true}
        displayedPlaylist={sampleTracks}
        fullPlaylist={sampleTracks}
        currentTrack={null}
        isPlaying={false}
        selectedTrackIds={new Set()}
        onSelectTrack={mock()}
        onToggleSelectAll={mock()}
        onInvertSelect={mock()}
        playlistFilterMode="all"
        setPlaylistFilterMode={mock()}
        selectedGroupTag=""
        setSelectedGroupTag={mock()}
        customGroups={[{ name: "默认", count: 1 }]}
        showNewGroupInput={false}
        setShowNewGroupInput={mock()}
        newGroupName=""
        setNewGroupName={mock()}
        onAssignGroup={mock()}
        onBatchMoveToTop={mock()}
        onBatchPersistR2={mock()}
        onBatchDelete={mock()}
        onResetPlaylist={mock()}
        persistR2Status="idle"
        persistingTrackId={null}
        onSingleTrackPersist={mock()}
        onMoveTrackToIndex={mock()}
        onMoveToTop={mock()}
        onPlay={mock()}
        onPause={mock()}
        onDeleteTrack={mock()}
      />,
    );

    expect(adminView.queryByText(/自动补全缺失歌词/)).toBeNull();
    expect(adminView.queryByText(/补全歌词/)).toBeNull();
    expect(adminView.queryByText(/匹配歌词/)).toBeNull();
    expect(adminView.queryByText("有词")).toBeNull();
    expect(adminView.queryByText("无词")).toBeNull();

    cleanup();

    const r2Sample = {
      key: "music/yequ.mp3",
      fileName: "yequ.mp3",
      displayName: "周杰伦 - 夜曲",
      artist: "周杰伦",
      size: 4096000,
      uploaded: "2026-01-01T00:00:00Z",
      url: sampleTracks[0].url,
    };
    const galleryView = render(
      <GalleryView
        displayLayout="grid"
        setDisplayLayout={mock()}
        gridColumns={6}
        setGridColumns={mock()}
        r2Files={[r2Sample]}
        filteredR2Files={[r2Sample]}
        searchR2Query=""
        setSearchR2Query={mock()}
        sortR2By="newest"
        setSortR2By={mock()}
        selectedR2Keys={new Set()}
        setSelectedR2Keys={mock()}
        editingR2Key={null}
        setEditingR2Key={mock()}
        editingR2Name=""
        setEditingR2Name={mock()}
        onSaveRenameR2={mock()}
        autoFetchingAllCovers={false}
        onAutoFetchAllMissingCovers={mock()}
        onBatchImportR2Selected={mock()}
        onImportAllR2ToQueue={mock()}
        onImportR2ToQueue={mock()}
        onDeleteR2PhysicalFile={mock()}
        onOpenCoverModal={mock()}
        playlist={sampleTracks}
        currentTrack={null}
        isPlaying={false}
        onPlayTrack={mock()}
        onPauseTrack={mock()}
      />,
    );

    expect(galleryView.queryByText(/匹配歌词/)).toBeNull();
    expect(galleryView.queryByText("有词")).toBeNull();
    expect(galleryView.queryByText("无词")).toBeNull();
  });

  it("renders Listening Room Hero Stage with LRC toggle when track has lyrics and zero network calls", () => {
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      writable: true,
      value: createMemoryStorage(),
    });
    if (globalThis.window?.HTMLMediaElement?.prototype) {
      globalThis.window.HTMLMediaElement.prototype.play = mock(async () => undefined);
      globalThis.window.HTMLMediaElement.prototype.pause = mock();
      globalThis.window.HTMLMediaElement.prototype.load = mock();
    }

    const fetchSpy = mock(async (..._args: unknown[]) =>
      new Response(JSON.stringify([]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const trackWithArtAndLyric: MusicTrack = {
      id: "track-lrc",
      name: "晴天",
      artist: "周杰伦",
      album: "叶惠美",
      url: "https://example.com/api/blob/music/qingtian.mp3",
      pic: "https://example.com/covers/qingtian.jpg",
      source: "r2",
      lyric: "[00:00.00] 故事的小黄花\n[00:15.00] 从出生那年就飘着",
    };

    const configWrapper = new ConfigWrapper(
      { "music.playlist": JSON.stringify([trackWithArtAndLyric]) },
      defaultClientConfig,
    );

    const { getByRole, queryByRole, container } = render(
      <ClientConfigContext.Provider value={configWrapper}>
        <MusicPlayerProvider>
          <ProfileContext.Provider value={null}>
            <AdminMusicPage />
          </ProfileContext.Provider>
        </MusicPlayerProvider>
      </ClientConfigContext.Provider>,
    );

    // Paired sleeve artwork + blurred backdrop + VinylDiscArt centerpiece render cleanly
    const heroSection = getByRole("region", { name: "当前播放" });
    expect(heroSection.querySelector("svg")).not.toBeNull();
    expect(container.querySelector("img.blur-3xl")).not.toBeNull();

    // LRC floating-lyric toggle pill appears only because track carries lyric
    const lrcBtn = getByRole("button", { name: "开启悬浮歌词" });
    expect(lrcBtn.getAttribute("aria-pressed")).toBe("false");
    expect(queryByRole("status")).toBeNull();

    fireEvent.click(lrcBtn);
    expect(getByRole("button", { name: "关闭悬浮歌词" }).getAttribute("aria-pressed")).toBe("true");
    expect(getByRole("status").textContent).toContain("故事的小黄花");

    fireEvent.click(getByRole("button", { name: "关闭悬浮歌词" }));
    expect(queryByRole("status")).toBeNull();

    // Zero network requests to /api/music/search or /api/music/lyric
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("hides LRC toggle pill in Hero Stage when active track has no lyric", () => {
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      writable: true,
      value: createMemoryStorage(),
    });
    if (globalThis.window?.HTMLMediaElement?.prototype) {
      globalThis.window.HTMLMediaElement.prototype.play = mock(async () => undefined);
      globalThis.window.HTMLMediaElement.prototype.pause = mock();
      globalThis.window.HTMLMediaElement.prototype.load = mock();
    }

    const configWrapper = new ConfigWrapper(
      { "music.playlist": JSON.stringify(sampleTracks) },
      defaultClientConfig,
    );

    const { queryByRole } = render(
      <ClientConfigContext.Provider value={configWrapper}>
        <MusicPlayerProvider>
          <ProfileContext.Provider value={null}>
            <AdminMusicPage />
          </ProfileContext.Provider>
        </MusicPlayerProvider>
      </ClientConfigContext.Provider>,
    );

    expect(queryByRole("button", { name: "开启悬浮歌词" })).toBeNull();
    expect(queryByRole("button", { name: "关闭悬浮歌词" })).toBeNull();
  });
});
