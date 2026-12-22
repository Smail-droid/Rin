import "../../../test/setup";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import { GlobalMusicPlayer } from "../global-music-player";

const storage: Record<string, string> = {};
const mockLocalStorage = {
  getItem: (key: string) => storage[key] ?? null,
  setItem: (key: string, value: string) => {
    storage[key] = String(value);
  },
  removeItem: (key: string) => {
    delete storage[key];
  },
  clear: () => {
    Object.keys(storage).forEach((k) => delete storage[k]);
  },
};
(globalThis as any).localStorage = mockLocalStorage;

if (typeof window !== "undefined" && !(window as any).PointerEvent) {
  (window as any).PointerEvent = class PointerEvent extends (window as any).MouseEvent {
    pointerId: number;
    pointerType: string;
    constructor(type: string, params: any = {}) {
      super(type, params);
      this.pointerId = params.pointerId || 1;
      this.pointerType = params.pointerType || "mouse";
    }
  };
}

mock.module("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { defaultValue?: string }) => opts?.defaultValue || key,
    i18n: { changeLanguage: mock() },
  }),
}));

mock.module("wouter", () => ({
  useLocation: () => ["/", mock()],
}));

const mockMusicContext = {
  currentTrack: {
    id: "test-1",
    name: "测试曲目",
    artist: "测试歌手",
    url: "https://example.com/audio.mp3",
    pic: "https://example.com/pic.jpg",
  },
  playlist: [{ id: "test-1", name: "测试曲目", artist: "测试歌手", url: "https://example.com/audio.mp3" }],
  isPlaying: false,
  currentTime: 10,
  duration: 180,
  playMode: "loop" as const,
  volume: 0.8,
  isMuted: false,
  currentLyricText: "",
  loadError: null,
  togglePlay: mock(),
  next: mock(),
  prev: mock(),
  seek: mock(),
  setVolume: mock(),
  toggleMute: mock(),
  setPlayMode: mock(),
  play: mock(),
  removeTrack: mock(),
  addTrack: mock(),
  playTemporaryTrack: mock(),
  setPlaylist: mock(),
  clearPlaylist: mock(),
};

mock.module("../music-player-context", () => ({
  useMusicPlayer: () => mockMusicContext,
}));

mock.module("../../hooks/useSiteConfig", () => ({
  useSiteConfig: () => ({
    musicEnabled: true,
    musicDockPosition: "bottom",
    musicDefaultExpanded: true,
  }),
}));

describe("GlobalMusicPlayer 停靠展开与音乐盒悬浮球交互", () => {
  beforeEach(() => {
    try {
      window.localStorage?.clear();
    } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
    mockLocalStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it("默认展开为停靠播放器，点击折叠按钮收起为音乐盒悬浮球", () => {
    const { getByRole } = render(<GlobalMusicPlayer />);

    const collapseBtn = getByRole("button", { name: "收起为音乐盒悬浮球" });
    expect(collapseBtn).toBeDefined();

    fireEvent.click(collapseBtn);

    expect(getByRole("button", { name: "展开音乐播放器" })).toBeDefined();
    expect(localStorage.getItem("rin_player_collapsed")).toBe("true");
  });

  it("折叠为音乐盒悬浮球后，轻触（无位移）应重新展开", () => {
    mockLocalStorage.setItem("rin_player_collapsed", "true");
    const { getByRole } = render(<GlobalMusicPlayer />);

    const orbBtn = getByRole("button", { name: "展开音乐播放器" });
    fireEvent.pointerDown(orbBtn, { clientX: 100, clientY: 100, pointerType: "touch", button: 0, buttons: 1 });
    fireEvent.pointerUp(orbBtn, { clientX: 100, clientY: 100, pointerType: "touch", button: 0, buttons: 0 });
    fireEvent.click(orbBtn);

    expect(getByRole("button", { name: "收起为音乐盒悬浮球" })).toBeDefined();
    expect(localStorage.getItem("rin_player_collapsed")).toBe("false");
  });

  it("拖拽音乐盒悬浮球超过阈值时更新位置且不误触展开，松开后悬停不漂移", () => {
    mockLocalStorage.setItem("rin_player_collapsed", "true");
    const { getByRole, queryByRole } = render(<GlobalMusicPlayer />);
    const orbBtn = getByRole("button", { name: "展开音乐播放器" });

    const firePointer = (type: string, clientX: number, clientY: number, buttons = 1) => {
      const event = new (window as any).PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        clientX,
        clientY,
        pointerType: "mouse",
        pointerId: 3,
        button: 0,
        buttons,
      });
      Object.defineProperty(event, "clientX", { value: clientX });
      Object.defineProperty(event, "clientY", { value: clientY });
      Object.defineProperty(event, "pointerType", { value: "mouse" });
      Object.defineProperty(event, "pointerId", { value: 3 });
      Object.defineProperty(event, "button", { value: 0 });
      Object.defineProperty(event, "buttons", { value: buttons });
      fireEvent(orbBtn, event);
    };

    // 未按下鼠标仅移动经过不漂移
    firePointer("pointermove", 240, 240, 0);
    expect(localStorage.getItem("rin_music_orb_pos")).toBeNull();

    // 按住拖拽超过 6px 阈值
    firePointer("pointerdown", 100, 100, 1);
    firePointer("pointermove", 180, 160, 1);
    firePointer("pointerup", 180, 160, 0);

    // 仍处于折叠悬浮球态
    expect(getByRole("button", { name: "展开音乐播放器" })).toBeDefined();
    expect(queryByRole("button", { name: "收起为音乐盒悬浮球" })).toBeNull();
    expect(localStorage.getItem("rin_music_orb_pos")).not.toBeNull();
  });
});
