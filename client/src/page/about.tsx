import type { Feed } from "@rin/api";
import { Suspense, lazy, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Helmet } from "react-helmet";
import { Link } from "wouter";
import { client } from "../app/runtime";
import { ImageWithFallback } from "../components/image-with-fallback";
import { GALLERY_CONTAINER_CLASS } from "../components/page-header";
import { SITE_CONFIG_KEYS, useSiteConfig } from "../hooks/useSiteConfig";
import { ProfileContext } from "../state/profile";
import { emitToast } from "../utils/toast";
import { safeHttpUrl } from "../utils/url";
import type { FriendItem } from "./friends";

const LazyMarkdown = lazy(() =>
  import("../components/markdown").then((m) => ({ default: m.Markdown }))
);

export interface AboutSocialLink {
  label: string;
  url: string;
  icon?: string;
}

export interface AboutProfileConfig {
  displayName: string;
  headline: string;
  bio: string;
  location: string;
  status: string;
  focusTitle: string;
  focusContent: string;
  skills: string[];
  socials: AboutSocialLink[];
}

const ME_TAG_TONES = [
  "me-tag--blue",
  "me-tag--rose",
  "me-tag--terracotta",
  "me-tag--sage",
  "me-tag--lilac",
  "me-tag--ochre",
] as const;

function getMeTagToneClass(label: string): string {
  let hash = 0;
  for (let i = 0; i < label.length; i++) {
    hash = (hash * 31 + label.charCodeAt(i)) | 0;
  }
  return ME_TAG_TONES[Math.abs(hash) % ME_TAG_TONES.length];
}

function inferSocialIcon(link: AboutSocialLink): string {
  if (link.icon && link.icon.startsWith("ri-")) {
    return link.icon;
  }
  const combined = `${link.label} ${link.url}`.toLowerCase();
  if (combined.includes("github")) return "ri-github-line";
  if (combined.includes("mailto:") || combined.includes("email") || combined.includes("邮箱")) {
    return "ri-mail-line";
  }
  if (combined.includes("rss") || combined.includes("atom") || combined.includes("订阅")) {
    return "ri-rss-line";
  }
  if (combined.includes("nodeseek")) return "ri-compass-3-line";
  if (combined.includes("twitter") || combined.includes("x.com")) return "ri-twitter-x-line";
  if (combined.includes("t.me") || combined.includes("telegram")) return "ri-telegram-line";
  if (combined.includes("bilibili")) return "ri-video-line";
  if (combined.includes("music") || combined.includes("spotify")) return "ri-disc-line";
  return "ri-links-line";
}

function resolveSafeSocialHref(rawUrl: string): { href: string; external: boolean } | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/")) {
    return { href: trimmed, external: trimmed.endsWith(".xml") };
  }
  if (/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/i.test(trimmed)) {
    return { href: trimmed, external: false };
  }
  const safe = safeHttpUrl(trimmed);
  if (safe) {
    return { href: safe, external: true };
  }
  return null;
}

function buildDefaultAboutProfile(siteName: string, siteDesc: string): AboutProfileConfig {
  return {
    displayName: siteName || "画廊主理人",
    headline: "在代码、光影与文字之间，构筑一座静谧的数字画廊。",
    bio:
      siteDesc ||
      "偏爱克制的秩序、温润的排版与有温度的独立创作。这里收录了长文思考、日常微光、光影切片与私藏唱片。",
    location: "数字漫游中",
    status: "持续写作与构建中",
    focusTitle: "当下与所爱",
    focusContent:
      "专注于边缘全栈工程、界面微交互美学与长期主义内容沉淀。\n相信好的数字空间应当像一间安静的独立画廊——留白克制、光线柔和，让每一次停留都从容自在。",
    skills: [
      "TypeScript",
      "React",
      "Cloudflare Workers",
      "设计系统",
      "独立博客",
      "摄影与光影",
      "黑胶声景",
      "极简排版",
    ],
    socials: [
      { label: "RSS 订阅", url: "/sub/rss.xml", icon: "ri-rss-line" },
      { label: "星邻", url: "/friends", icon: "ri-compass-3-line" },
    ],
  };
}

function parseAboutProfileConfig(
  raw: string,
  siteName: string,
  siteDesc: string
): AboutProfileConfig {
  const defaults = buildDefaultAboutProfile(siteName, siteDesc);
  if (!raw || typeof raw !== "string") return defaults;
  try {
    const parsed = JSON.parse(raw) as Partial<AboutProfileConfig> | null;
    if (!parsed || typeof parsed !== "object") return defaults;

    const skills = Array.isArray(parsed.skills)
      ? parsed.skills.map((s) => String(s).trim()).filter(Boolean)
      : defaults.skills;

    const socials = Array.isArray(parsed.socials)
      ? parsed.socials
          .filter(
            (item): item is AboutSocialLink =>
              Boolean(item) &&
              typeof item === "object" &&
              typeof item.label === "string" &&
              typeof item.url === "string" &&
              item.label.trim().length > 0 &&
              item.url.trim().length > 0
          )
          .map((item) => ({
            label: item.label.trim(),
            url: item.url.trim(),
            icon: typeof item.icon === "string" ? item.icon.trim() : undefined,
          }))
      : defaults.socials;

    return {
      displayName:
        typeof parsed.displayName === "string" && parsed.displayName.trim()
          ? parsed.displayName.trim()
          : defaults.displayName,
      headline:
        typeof parsed.headline === "string" && parsed.headline.trim()
          ? parsed.headline.trim()
          : defaults.headline,
      bio:
        typeof parsed.bio === "string" && parsed.bio.trim()
          ? parsed.bio.trim()
          : defaults.bio,
      location:
        typeof parsed.location === "string" && parsed.location.trim()
          ? parsed.location.trim()
          : defaults.location,
      status:
        typeof parsed.status === "string" && parsed.status.trim()
          ? parsed.status.trim()
          : defaults.status,
      focusTitle:
        typeof parsed.focusTitle === "string" && parsed.focusTitle.trim()
          ? parsed.focusTitle.trim()
          : defaults.focusTitle,
      focusContent:
        typeof parsed.focusContent === "string" && parsed.focusContent.trim()
          ? parsed.focusContent.trim()
          : defaults.focusContent,
      skills,
      socials,
    };
  } catch (err) {
    console.warn("[AboutPage] Failed to parse aboutProfileConfig:", err);
    return defaults;
  }
}

function parseSkillsInput(text: string): string[] {
  return text
    .split(/[,，\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

interface TelemetryMetrics {
  articles: string;
  moments: string;
  tags: string;
  friends: string;
}

export function AboutPage() {
  const siteConfig = useSiteConfig();
  const profile = useContext(ProfileContext);
  const isAdmin = Boolean(profile?.permission);

  const parsedConfig = useMemo(
    () =>
      parseAboutProfileConfig(
        siteConfig.aboutProfileConfig,
        siteConfig.name,
        siteConfig.description
      ),
    [siteConfig.aboutProfileConfig, siteConfig.name, siteConfig.description]
  );

  const [aboutProfile, setAboutProfile] = useState<AboutProfileConfig>(parsedConfig);
  const [telemetry, setTelemetry] = useState<TelemetryMetrics>({
    articles: "—",
    moments: "—",
    tags: "—",
    friends: "—",
  });
  const [aboutFeed, setAboutFeed] = useState<Feed | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  // Draft editor fields
  const [draftName, setDraftName] = useState("");
  const [draftHeadline, setDraftHeadline] = useState("");
  const [draftBio, setDraftBio] = useState("");
  const [draftLocation, setDraftLocation] = useState("");
  const [draftStatus, setDraftStatus] = useState("");
  const [draftFocusTitle, setDraftFocusTitle] = useState("");
  const [draftFocusContent, setDraftFocusContent] = useState("");
  const [draftSkillsText, setDraftSkillsText] = useState("");
  const [draftSocials, setDraftSocials] = useState<AboutSocialLink[]>([]);

  useEffect(() => {
    setAboutProfile(parsedConfig);
  }, [parsedConfig]);

  useEffect(() => {
    let active = true;

    Promise.allSettled([
      client.feed.list({ limit: 1 }),
      client.moments.list({ limit: 50 }),
      client.tag.list(),
      client.friend.list(),
      client.feed.get("about"),
    ]).then(([feedRes, momentsRes, tagRes, friendRes, aboutFeedRes]) => {
      if (!active) return;

      const nextMetrics: TelemetryMetrics = {
        articles: "0",
        moments: "0",
        tags: "0",
        friends: "0",
      };

      if (feedRes.status === "fulfilled" && feedRes.value.data) {
        const size = feedRes.value.data.size;
        nextMetrics.articles = typeof size === "number" ? String(size) : "0";
      }

      if (momentsRes.status === "fulfilled" && momentsRes.value.data) {
        const payload = momentsRes.value.data as {
          data?: unknown[];
          hasNext?: boolean;
          size?: number;
          total?: number;
        };
        if (typeof payload.total === "number") {
          nextMetrics.moments = String(payload.total);
        } else if (typeof payload.size === "number") {
          nextMetrics.moments = String(payload.size);
        } else if (Array.isArray(payload.data)) {
          nextMetrics.moments = payload.hasNext
            ? `${payload.data.length}+`
            : String(payload.data.length);
        }
      }

      if (tagRes.status === "fulfilled" && Array.isArray(tagRes.value.data)) {
        nextMetrics.tags = String(tagRes.value.data.length);
      }

      if (friendRes.status === "fulfilled" && friendRes.value.data) {
        const raw = friendRes.value.data as unknown;
        const list: FriendItem[] = Array.isArray(raw)
          ? (raw as FriendItem[])
          : raw &&
              typeof raw === "object" &&
              Array.isArray((raw as { friend_list?: unknown }).friend_list)
            ? (raw as { friend_list: FriendItem[] }).friend_list
            : [];
        const acceptedCount = list.filter(
          (item) => item && (item.accepted === 1 || Boolean(item.accepted))
        ).length;
        nextMetrics.friends = String(acceptedCount);
      }

      setTelemetry(nextMetrics);

      if (
        aboutFeedRes.status === "fulfilled" &&
        aboutFeedRes.value.data &&
        typeof aboutFeedRes.value.data.content === "string" &&
        aboutFeedRes.value.data.content.trim().length > 0
      ) {
        setAboutFeed(aboutFeedRes.value.data);
      } else {
        setAboutFeed(null);
      }
    });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!editorOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) {
        setEditorOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editorOpen, saving]);

  const openEditor = useCallback(() => {
    setDraftName(aboutProfile.displayName);
    setDraftHeadline(aboutProfile.headline);
    setDraftBio(aboutProfile.bio);
    setDraftLocation(aboutProfile.location);
    setDraftStatus(aboutProfile.status);
    setDraftFocusTitle(aboutProfile.focusTitle);
    setDraftFocusContent(aboutProfile.focusContent);
    setDraftSkillsText(aboutProfile.skills.join(", "));
    setDraftSocials(
      aboutProfile.socials.length > 0
        ? aboutProfile.socials.map((s) => ({ ...s }))
        : [{ label: "", url: "" }]
    );
    setEditorOpen(true);
  }, [aboutProfile]);

  const handleSaveProfile = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (saving) return;

      const cleanedSocials = draftSocials
        .map((item) => ({
          label: item.label.trim(),
          url: item.url.trim(),
          icon: item.icon?.trim() || undefined,
        }))
        .filter((item) => item.label && item.url);

      const nextProfile: AboutProfileConfig = {
        displayName: draftName.trim() || siteConfig.name || "画廊主理人",
        headline: draftHeadline.trim() || aboutProfile.headline,
        bio: draftBio.trim(),
        location: draftLocation.trim(),
        status: draftStatus.trim(),
        focusTitle: draftFocusTitle.trim() || "当下与所爱",
        focusContent: draftFocusContent.trim(),
        skills: parseSkillsInput(draftSkillsText),
        socials: cleanedSocials,
      };

      const serialized = JSON.stringify(nextProfile);
      setSaving(true);
      try {
        const res = await client.config.update("client", {
          [SITE_CONFIG_KEYS.aboutProfileConfig]: serialized,
        });
        if (res.error) {
          emitToast(`保存失败：${res.error.value}`, "error");
          return;
        }

        setAboutProfile(nextProfile);

        try {
          const cached = sessionStorage.getItem("config");
          const parsed = cached ? (JSON.parse(cached) as Record<string, unknown>) : {};
          parsed[SITE_CONFIG_KEYS.aboutProfileConfig] = serialized;
          sessionStorage.setItem("config", JSON.stringify(parsed));
          window.dispatchEvent(new Event("rin:config-updated"));
        } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }

        emitToast("自述配置已保存", "success");
        setEditorOpen(false);
      } catch (err) {
        emitToast(
          `保存失败：${err instanceof Error ? err.message : "网络异常"}`,
          "error"
        );
      } finally {
        setSaving(false);
      }
    },
    [
      aboutProfile.headline,
      draftBio,
      draftFocusContent,
      draftFocusTitle,
      draftHeadline,
      draftLocation,
      draftName,
      draftSkillsText,
      draftSocials,
      draftStatus,
      saving,
      siteConfig.name,
    ]
  );

  const previewDraftSkills = useMemo(
    () => parseSkillsInput(draftSkillsText),
    [draftSkillsText]
  );

  const metricItems = useMemo(
    () => [
      {
        key: "articles",
        label: "长文归档",
        value: telemetry.articles,
        href: "/articles",
      },
      {
        key: "moments",
        label: "灵感动态",
        value: telemetry.moments,
        href: "/moments",
      },
      {
        key: "tags",
        label: "话题索引",
        value: telemetry.tags,
        href: "/hashtags",
      },
      {
        key: "friends",
        label: "星邻",
        value: telemetry.friends,
        href: "/friends",
      },
    ],
    [telemetry]
  );

  const essayWriteHref = aboutFeed ? `/writing/${aboutFeed.id}` : "/writing";

  const editorModal =
    editorOpen && typeof document !== "undefined"
      ? createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="about-editor-title"
            className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-6 bg-black/45 backdrop-blur-sm ani-overlay-in"
            onClick={(e) => {
              if (e.target === e.currentTarget && !saving) {
                setEditorOpen(false);
              }
            }}
          >
            <div className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-2xl border border-hairline bg-surface text-ink shadow-2xl overflow-hidden ani-show-fast">
              {/* macOS Window Header */}
              <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-hairline bg-canvas/60">
                <div className="flex items-center gap-2.5 min-w-0">
                  <i className="ri-user-settings-line text-base text-theme" aria-hidden="true" />
                  <h2
                    id="about-editor-title"
                    className="text-sm font-semibold tracking-tight text-ink truncate"
                  >
                    编辑自述名片
                  </h2>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Link
                    href={essayWriteHref}
                    onClick={() => setEditorOpen(false)}
                    className="inline-flex items-center gap-1 rounded-lg border border-hairline bg-surface px-2.5 py-1 text-xs font-medium text-ink-muted hover:text-theme hover:border-theme/40 transition-colors whitespace-nowrap shrink-0"
                  >
                    <i className="ri-quill-pen-line text-xs" aria-hidden="true" />
                    <span>{aboutFeed ? "编辑延伸长文" : "撰写 about 长文"}</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => setEditorOpen(false)}
                    disabled={saving}
                    aria-label="关闭编辑器"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-canvas transition-colors"
                  >
                    <i className="ri-close-line text-base" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <form onSubmit={handleSaveProfile} className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-ink-muted">显示名称</span>
                    <input
                      type="text"
                      value={draftName}
                      onChange={(e) => setDraftName(e.target.value)}
                      placeholder="站长昵称或空间名"
                      className="rin-field text-xs"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-ink-muted">当前状态</span>
                    <input
                      type="text"
                      value={draftStatus}
                      onChange={(e) => setDraftStatus(e.target.value)}
                      placeholder="例如：持续写作与构建中"
                      className="rin-field text-xs"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-ink-muted">所在地 / 坐标</span>
                    <input
                      type="text"
                      value={draftLocation}
                      onChange={(e) => setDraftLocation(e.target.value)}
                      placeholder="例如：上海 / 数字漫游中"
                      className="rin-field text-xs"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-ink-muted">专栏小标题</span>
                    <input
                      type="text"
                      value={draftFocusTitle}
                      onChange={(e) => setDraftFocusTitle(e.target.value)}
                      placeholder="例如：当下与所爱"
                      className="rin-field text-xs"
                    />
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-ink-muted">主标语（一句话宣言）</span>
                  <input
                    type="text"
                    value={draftHeadline}
                    onChange={(e) => setDraftHeadline(e.target.value)}
                    placeholder="简洁诗意的一句话自我定位"
                    className="rin-field text-xs"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-ink-muted">简介自述</span>
                  <textarea
                    rows={3}
                    value={draftBio}
                    onChange={(e) => setDraftBio(e.target.value)}
                    placeholder="介绍这个空间与你的创作方向..."
                    className="rin-field text-xs leading-relaxed resize-y"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-ink-muted">当下与所爱（支持换行分段）</span>
                  <textarea
                    rows={4}
                    value={draftFocusContent}
                    onChange={(e) => setDraftFocusContent(e.target.value)}
                    placeholder="记录近期关注的技术、审美或生活理念..."
                    className="rin-field text-xs leading-relaxed resize-y"
                  />
                </label>

                <div className="space-y-1.5">
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-ink-muted">
                      工具与兴趣标签（使用英文或中文逗号分隔）
                    </span>
                    <input
                      type="text"
                      value={draftSkillsText}
                      onChange={(e) => setDraftSkillsText(e.target.value)}
                      placeholder="TypeScript, React, Cloudflare Workers, 极简排版"
                      className="rin-field text-xs"
                    />
                  </label>
                  {previewDraftSkills.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {previewDraftSkills.map((tag) => (
                        <span
                          key={tag}
                          className={`me-tag ${getMeTagToneClass(tag)}`}
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>

                {/* Social Links Editor */}
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-ink-muted">联络与社交链接</span>
                    <button
                      type="button"
                      onClick={() =>
                        setDraftSocials((prev) => [...prev, { label: "", url: "" }])
                      }
                      className="inline-flex items-center gap-1 text-xs font-medium text-theme hover:text-theme-hover transition-colors whitespace-nowrap shrink-0"
                    >
                      <i className="ri-add-line text-xs" aria-hidden="true" />
                      <span>添加链接</span>
                    </button>
                  </div>

                  <div className="space-y-2">
                    {draftSocials.map((item, idx) => (
                      <div key={idx} className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                        <input
                          type="text"
                          value={item.label}
                          onChange={(e) =>
                            setDraftSocials((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, label: e.target.value } : row
                              )
                            )
                          }
                          placeholder="名称（如 GitHub）"
                          className="rin-field text-xs w-28 sm:w-40 shrink-0"
                        />
                        <input
                          type="text"
                          value={item.url}
                          onChange={(e) =>
                            setDraftSocials((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, url: e.target.value } : row
                              )
                            )
                          }
                          placeholder="https://... 或 mailto:... 或 /sub/rss.xml"
                          className="rin-field text-xs flex-1 min-w-0"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setDraftSocials((prev) => prev.filter((_, i) => i !== idx))
                          }
                          aria-label="移除该链接"
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-hairline text-ink-muted hover:text-rose-500 hover:border-rose-400/40 transition-colors"
                        >
                          <i className="ri-delete-bin-6-line text-xs" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Modal Footer */}
                <div className="flex flex-wrap items-center justify-end gap-2.5 pt-3 border-t border-hairline">
                  <button
                    type="button"
                    onClick={() => setEditorOpen(false)}
                    disabled={saving}
                    className="rounded-lg border border-hairline bg-surface px-3.5 py-1.5 text-xs font-medium text-ink-muted hover:text-ink transition-colors whitespace-nowrap shrink-0"
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-theme hover:bg-theme-hover px-4 py-1.5 text-xs font-medium text-white transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    {saving ? (
                      <>
                        <i className="ri-loader-4-line animate-spin text-xs" aria-hidden="true" />
                        <span>保存中...</span>
                      </>
                    ) : (
                      <>
                        <i className="ri-check-line text-xs" aria-hidden="true" />
                        <span>保存配置</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <Helmet>
        <title>{`自述 · ${siteConfig.name}`}</title>
        <meta name="description" content={aboutProfile.headline || siteConfig.description} />
      </Helmet>

      <main className={`${GALLERY_CONTAINER_CLASS} py-8 sm:py-12 text-ink`}>
        <div className="max-w-5xl mx-auto">
          {/* Editorial Monograph Top Hairline Masthead */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-10 border-b border-hairline">
            <div className="flex items-center gap-3 min-w-0">
              <span className="text-xs font-medium tracking-widest text-ink-muted whitespace-nowrap shrink-0">
                自述
              </span>
              <span aria-hidden="true" className="h-3 w-px bg-hairline shrink-0" />
              <span className="text-xs text-ink-muted truncate">{aboutProfile.displayName}</span>
            </div>

            {isAdmin ? (
              <button
                type="button"
                onClick={openEditor}
                className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-surface hover:border-theme/45 hover:text-theme px-3 py-1.5 text-xs font-medium text-ink-muted transition-colors whitespace-nowrap shrink-0"
              >
                <i className="ri-edit-line text-xs" aria-hidden="true" />
                <span>编辑自述</span>
              </button>
            ) : null}
          </div>

          {/* 1. Asymmetrical Editorial Spread Hero */}
          <section className="grid grid-cols-1 md:grid-cols-12 gap-8 md:gap-12 items-start pb-10 sm:pb-12 border-b border-hairline">
            <div className="md:col-span-4">
              <figure className="relative w-44 sm:w-52 md:w-full max-w-[280px] mx-auto md:mx-0">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-4 rounded-2xl opacity-65 blur-2xl"
                  style={{
                    background:
                      "radial-gradient(circle at 50% 35%, rgb(var(--theme-rgb) / 0.2), rgb(var(--theme-secondary-rgb) / 0.08) 58%, transparent 78%)",
                  }}
                />
                <div className="relative rounded-xl border border-hairline bg-surface/90 p-2 sm:p-2.5 shadow-sm ring-1 ring-inset ring-elevated/60">
                  <ImageWithFallback
                    src={siteConfig.avatar}
                    alt={aboutProfile.displayName}
                    fallbackText={aboutProfile.displayName}
                    surfaceTone="auto"
                    className="w-full aspect-[4/5] rounded-lg"
                    imageClassName="object-cover object-top"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-2 sm:inset-2.5 rounded-lg ring-1 ring-inset ring-ink/5"
                    style={{
                      background:
                        "linear-gradient(180deg, rgb(var(--rin-elevated-rgb) / 0.12) 0%, transparent 25%, transparent 78%, rgb(var(--rin-surface-rgb) / 0.22) 100%)",
                    }}
                  />
                </div>
              </figure>
            </div>

            <div className="md:col-span-8 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 pb-4 border-b border-hairline/75">
                <span className="text-sm sm:text-base font-semibold tracking-tight text-ink">
                  {aboutProfile.displayName}
                </span>

                {aboutProfile.status || aboutProfile.location ? (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
                    {aboutProfile.status ? (
                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0">
                        <span
                          className="h-1.5 w-1.5 rounded-full bg-emerald-500/90 shrink-0"
                          aria-hidden="true"
                        />
                        <span>{aboutProfile.status}</span>
                      </span>
                    ) : null}
                    {aboutProfile.location ? (
                      <span className="inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                        <i className="ri-map-pin-2-line text-xs shrink-0" aria-hidden="true" />
                        <span>{aboutProfile.location}</span>
                      </span>
                    ) : null}
                  </div>
                ) : null}
              </div>

              <h1 className="rin-page-title mt-6 text-2xl sm:text-3xl lg:text-[2.25rem] font-semibold leading-[1.32] tracking-tight text-ink text-balance">
                {aboutProfile.headline || aboutProfile.displayName}
              </h1>

              {aboutProfile.bio ? (
                <div className="mt-7 border-y border-hairline/80 py-5">
                  <p className="max-w-[65ch] border-l-2 border-theme/45 pl-4 sm:pl-5 text-sm sm:text-[15px] leading-8 text-ink-muted whitespace-pre-line">
                    {aboutProfile.bio}
                  </p>
                </div>
              ) : null}
            </div>
          </section>

          {/* 2. Architectural Telemetry Barometer (Pure hairline dividers, zero card chrome) */}
          <section
            data-about-telemetry="true"
            aria-label="站点实时足迹"
            className="grid grid-cols-2 sm:grid-cols-4 border-b border-hairline sm:divide-x sm:divide-hairline"
          >
            {metricItems.map((metric, idx) => {
              const mobileBorders = [
                idx % 2 === 1 ? "border-l border-hairline sm:border-l-0" : "",
                idx >= 2 ? "border-t border-hairline sm:border-t-0" : "",
              ]
                .filter(Boolean)
                .join(" ");

              return (
                <Link
                  key={metric.key}
                  href={metric.href}
                  className={`group block py-6 sm:py-7 px-3 sm:px-6 transition-colors hover:bg-surface/55 ${mobileBorders}`}
                >
                  <div className="flex flex-col gap-1.5">
                    <span className="text-2xl font-light tracking-tight tabular-nums text-ink group-hover:text-theme transition-colors whitespace-nowrap shrink-0">
                      {metric.value}
                    </span>
                    <span className="text-xs text-ink-muted group-hover:text-ink transition-colors whitespace-nowrap shrink-0">
                      {metric.label}
                    </span>
                  </div>
                </Link>
              );
            })}
          </section>

          {/* 3. Two-Column Monograph Body */}
          <section className="grid grid-cols-1 md:grid-cols-12 gap-10 md:gap-12 py-10 sm:py-12 border-b border-hairline">
            <div className="md:col-span-7">
              <div className="max-w-[65ch] space-y-4">
                <h2 className="rin-page-title text-xl sm:text-2xl font-semibold tracking-tight text-ink">
                  {aboutProfile.focusTitle}
                </h2>
                <div className="text-sm sm:text-[15px] leading-8 text-ink/85 whitespace-pre-line">
                  {aboutProfile.focusContent}
                </div>
              </div>
            </div>

            <div className="md:col-span-5 md:border-l md:border-hairline md:pl-10 space-y-8">
              <div className="space-y-3">
                <h2 className="rin-page-title text-base sm:text-lg font-semibold tracking-tight text-ink">
                  工具与标签
                </h2>
                {aboutProfile.skills.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {aboutProfile.skills.map((skill) => (
                      <span
                        key={skill}
                        className={`me-tag ${getMeTagToneClass(skill)}`}
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-ink-muted">暂未配置标签</p>
                )}
              </div>

              {aboutProfile.socials.length > 0 ? (
                <div className="space-y-3 pt-6 border-t border-hairline/75">
                  <h2 className="rin-page-title text-base sm:text-lg font-semibold tracking-tight text-ink">
                    联络与坐标
                  </h2>
                  <div className="flex flex-wrap items-center gap-2">
                    {aboutProfile.socials.map((item, idx) => {
                      const resolved = resolveSafeSocialHref(item.url);
                      if (!resolved) return null;
                      const iconClass = inferSocialIcon(item);
                      const sharedClass =
                        "group inline-flex items-center gap-2 rounded-lg border border-hairline bg-surface/75 hover:border-theme/45 hover:bg-surface hover:text-theme px-3 py-1.5 text-xs font-medium text-ink transition-colors whitespace-nowrap shrink-0";
                      const chipContent = (
                        <>
                          <i
                            className={`${iconClass} text-sm text-ink-muted group-hover:text-theme transition-colors`}
                            aria-hidden="true"
                          />
                          <span>{item.label}</span>
                        </>
                      );

                      if (resolved.href.startsWith("/") && !resolved.external) {
                        return (
                          <Link key={`${item.label}-${idx}`} href={resolved.href} className={sharedClass}>
                            {chipContent}
                          </Link>
                        );
                      }

                      return (
                        <a
                          key={`${item.label}-${idx}`}
                          href={resolved.href}
                          target={resolved.external ? "_blank" : undefined}
                          rel={resolved.external ? "noopener noreferrer" : undefined}
                          className={sharedClass}
                        >
                          {chipContent}
                        </a>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>
          </section>

          {/* 4. Extended Essay Slot (alias = "about") */}
          {aboutFeed ? (
            <section className="py-10 sm:py-12">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
                <div className="min-w-0 flex-1">
                  {aboutFeed.title ? (
                    <h2 className="rin-page-title text-xl sm:text-2xl font-semibold tracking-tight text-ink">
                      {aboutFeed.title}
                    </h2>
                  ) : null}
                </div>

                {isAdmin ? (
                  <Link
                    href={`/writing/${aboutFeed.id}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-hairline bg-surface px-2.5 py-1 text-xs font-medium text-ink-muted hover:text-theme hover:border-theme/40 transition-colors whitespace-nowrap shrink-0"
                  >
                    <i className="ri-quill-pen-line text-xs" aria-hidden="true" />
                    <span>编辑长文</span>
                  </Link>
                ) : null}
              </div>

              <article className="prose prose-neutral dark:prose-invert prose-img:!m-0 max-w-[65ch] leading-8 text-ink">
                <Suspense
                  fallback={
                    <div className="py-6 text-xs text-ink-muted">正在加载延伸自述...</div>
                  }
                >
                  <LazyMarkdown content={aboutFeed.content} />
                </Suspense>
              </article>
            </section>
          ) : isAdmin ? (
            <section className="py-8">
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-ink-muted">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <i className="ri-file-text-line text-sm shrink-0" aria-hidden="true" />
                  <span>
                    可在创作台发布别名为 <code className="px-1.5 py-0.5 rounded bg-code-bg text-code-ink font-mono text-xs">about</code> 的文章，作为此页的延伸自述长文。
                  </span>
                </div>
                <Link
                  href="/writing"
                  className="inline-flex items-center gap-1 font-medium text-theme hover:text-theme-hover transition-colors whitespace-nowrap shrink-0"
                >
                  <i className="ri-quill-pen-line text-xs" aria-hidden="true" />
                  <span>前往撰写</span>
                </Link>
              </div>
            </section>
          ) : null}
        </div>
      </main>

      {editorModal}
    </>
  );
}
