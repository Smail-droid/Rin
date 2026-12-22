import "../../test/setup";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, mock } from "bun:test";
import { PlaylistDataGrid } from "../admin-music/playlist-datagrid";
import { ExploreView } from "../admin-music/explore-view";
import { AlbumWallView } from "../admin-music/album-wall-view";
import { persistTrackToR2 } from "../../services/music-api";
import type { MusicTrack } from "../../components/music-player/types";

const originalFetch = globalThis.fetch;

afterEach(() => {
  cleanup();
  globalThis.fetch = originalFetch;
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
