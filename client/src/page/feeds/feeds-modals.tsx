import { useEffect, useMemo, useRef, useState } from "react";
import { Modal } from "@rin/ui";
import { client } from "../../app/runtime";
import { useAlert } from "../../components/dialog";
import { R2MediaPickerModal } from "../../components/r2-media-picker-modal";
import { VectorIcon } from "../../components/vector-icon";
import { getTagColorTheme } from "../../components/hashtag";
import { emitToast } from "../../utils/toast";
import { getStreamItemKey, type AtelierStreamItem } from "./atelier-notes";

export type HomepageTagsPalette = "pastel" | "macaron" | "cyber" | "theme" | "mono";

export interface HomepageTagsConfig {
    enabled: boolean;
    hiddenIds: number[];
    customOrder: number[];
    limit: number | "all";
    palette: HomepageTagsPalette;
    aliases: Record<number, string>;
}

const DEFAULT_HOMEPAGE_TAGS_CONFIG: HomepageTagsConfig = {
    enabled: true,
    hiddenIds: [],
    customOrder: [],
    limit: 8,
    palette: "pastel",
    aliases: {},
};

const TAGS_CONFIG_STORAGE_KEY = "rin_gallery_homepage_tags_config";

function parseHomepageTagsConfig(raw: unknown): HomepageTagsConfig | null {
    if (!raw) return null;
    try {
        const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
        if (parsed && typeof parsed === "object") {
            return {
                enabled: parsed.enabled !== false,
                hiddenIds: Array.isArray(parsed.hiddenIds) ? parsed.hiddenIds : [],
                customOrder: Array.isArray(parsed.customOrder) ? parsed.customOrder : [],
                limit: parsed.limit ?? 8,
                palette: parsed.palette || "pastel",
                aliases: parsed.aliases && typeof parsed.aliases === "object" ? parsed.aliases : {},
            };
        }
    } catch (err) {
        console.warn("[app] Suppressed non-fatal error:", err);
    }
    return null;
}

export function useHomepageTagsConfig(
    tags: Array<{ id: number; name: string }>,
    serverRawConfig: unknown,
) {
    const [homepageTagsConfig, setHomepageTagsConfig] = useState<HomepageTagsConfig>(() => {
        const fromServer = parseHomepageTagsConfig(serverRawConfig);
        if (fromServer) return fromServer;
        try {
            const saved = localStorage.getItem(TAGS_CONFIG_STORAGE_KEY);
            const fromStorage = parseHomepageTagsConfig(saved);
            if (fromStorage) return fromStorage;
        } catch (err) {
            console.warn("[app] Suppressed non-fatal error:", err);
        }
        return DEFAULT_HOMEPAGE_TAGS_CONFIG;
    });

    useEffect(() => {
        const parsed = parseHomepageTagsConfig(serverRawConfig);
        if (parsed) {
            setHomepageTagsConfig((prev) => ({ ...prev, ...parsed }));
        }
    }, [serverRawConfig]);

    const updateTagsConfig = (updates: Partial<HomepageTagsConfig>) => {
        const next = { ...homepageTagsConfig, ...updates };
        setHomepageTagsConfig(next);
        try {
            localStorage.setItem(TAGS_CONFIG_STORAGE_KEY, JSON.stringify(next));
        } catch (err) {
            console.warn("[app] Suppressed non-fatal error:", err);
        }

        try {
            const cached = sessionStorage.getItem("config");
            const parsed = cached ? JSON.parse(cached) : {};
            parsed["gallery.homepage_tags_config"] = JSON.stringify(next);
            sessionStorage.setItem("config", JSON.stringify(parsed));
            window.dispatchEvent(new Event("rin:config-updated"));
            void client.config.update("client", {
                "gallery.homepage_tags_config": JSON.stringify(next),
            });
        } catch (e) {
            console.error("Failed to persist homepage tags config:", e);
        }
    };

    const resetTagsConfig = () => {
        setHomepageTagsConfig(DEFAULT_HOMEPAGE_TAGS_CONFIG);
        try {
            localStorage.removeItem(TAGS_CONFIG_STORAGE_KEY);
        } catch (err) {
            console.warn("[app] Suppressed non-fatal error:", err);
        }
    };

    const tagOrderList = useMemo(() => {
        const currentIds = (tags || []).map((t) => t.id);
        const orderList =
            homepageTagsConfig.customOrder.length > 0 ? [...homepageTagsConfig.customOrder] : [...currentIds];
        currentIds.forEach((id) => {
            if (!orderList.includes(id)) orderList.push(id);
        });
        return orderList;
    }, [tags, homepageTagsConfig.customOrder]);

    const orderedTagObjects = useMemo(() => {
        return tagOrderList
            .map((id) => (tags || []).find((t) => t.id === id))
            .filter(Boolean) as Array<{ id: number; name: string }>;
    }, [tagOrderList, tags]);

    const displayTags = useMemo(() => {
        if (homepageTagsConfig.enabled === false || homepageTagsConfig.limit === 0) return [];
        if (!tags || tags.length === 0) return [];
        const list = orderedTagObjects.filter((t) => !homepageTagsConfig.hiddenIds.includes(t.id));
        if (list.length === 0) return [];
        const limitCount = homepageTagsConfig.limit === "all" ? list.length : homepageTagsConfig.limit || 8;
        return list.slice(0, limitCount);
    }, [homepageTagsConfig.enabled, homepageTagsConfig.limit, tags, orderedTagObjects, homepageTagsConfig.hiddenIds]);

    useEffect(() => {
        if (!orderedTagObjects || orderedTagObjects.length === 0) return;
        const currentLimit = homepageTagsConfig.limit;
        if (typeof currentLimit === "number") {
            const enabledCount = orderedTagObjects.filter((t) => !homepageTagsConfig.hiddenIds.includes(t.id)).length;
            if (enabledCount === 3 && currentLimit !== 3) {
                const keepIds = new Set(orderedTagObjects.slice(0, currentLimit).map((t) => t.id));
                const newHidden = orderedTagObjects.filter((t) => !keepIds.has(t.id)).map((t) => t.id);
                updateTagsConfig({ hiddenIds: newHidden });
            }
        }
    }, [orderedTagObjects.length]);

    return {
        homepageTagsConfig,
        tagOrderList,
        orderedTagObjects,
        displayTags,
        updateTagsConfig,
        resetTagsConfig,
    };
}

/**
 * 1. Quick Article Cover Editor Modal
 */
export function FeedCoverEditModal({
    feed,
    onClose,
    onSaved,
}: {
    feed: any | null;
    onClose: () => void;
    onSaved: (feedId: number, coverUrl: string) => void;
}) {
    const [feedCoverUrl, setFeedCoverUrl] = useState("");
    const [isUploading, setIsUploading] = useState(false);
    const [isR2PickerOpen, setIsR2PickerOpen] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const { showAlert, AlertUI } = useAlert();

    useEffect(() => {
        setFeedCoverUrl(feed?.avatar || "");
    }, [feed]);

    if (!feed) return null;

    const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        if (!file.type.startsWith("image/")) {
            showAlert("请选择图片格式文件");
            return;
        }
        setIsUploading(true);
        try {
            const { data, error } = await client.storage.upload(file);
            if (error || !data?.url) {
                showAlert(typeof error === "string" ? error : (error?.value as string) || "图片上传失败");
            } else {
                setFeedCoverUrl(data.url);
            }
        } catch (err: any) {
            showAlert(err.message || "上传异常");
        } finally {
            setIsUploading(false);
            if (fileInputRef.current) fileInputRef.current.value = "";
        }
    };

    const handleSave = async () => {
        const finalUrl = feedCoverUrl.trim();
        if (!finalUrl) {
            showAlert("请输入封面图片链接或上传本地图片");
            return;
        }
        try {
            const { error } = await client.feed.setCover(feed.id, finalUrl);
            if (error) {
                showAlert(typeof error === "string" ? error : (error.value as string) || "更换封面失败");
            } else {
                onSaved(feed.id, finalUrl);
                emitToast(`文章 #${feed.id}「${feed.title}」封面已成功更换！`, "success");
                onClose();
            }
        } catch (err: any) {
            showAlert(err.message || "更新封面异常");
        }
    };

    return (
        <>
            <Modal
                isOpen={Boolean(feed)}
                onRequestClose={() => !isUploading && onClose()}
                contentLabel="快捷更换文章封面"
                panelClassName="p-4 sm:p-6 max-w-[94vw] sm:max-w-md w-full bg-surface text-ink border border-hairline rounded-2xl shadow-2xl"
            >
                <div className="flex flex-col gap-4 text-xs">
                    <div className="flex items-center justify-between pb-2 border-b border-hairline/70">
                        <div>
                            <h3 className="text-sm font-bold text-ink">快捷更换文章封面</h3>
                            <p className="text-xs text-ink-muted truncate max-w-xs mt-0.5">
                                #{feed.id} {feed.title || "无标题文章"}
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={onClose}
                            disabled={isUploading}
                            className="p-1 rounded-md text-ink-muted hover:text-ink cursor-pointer"
                        >
                            <i className="ri-close-line text-lg" aria-hidden="true" />
                        </button>
                    </div>

                    <div className="flex flex-col items-center justify-center p-3 rounded-xl border border-dashed border-hairline bg-canvas/70">
                        {feedCoverUrl.trim() ? (
                            <div className="relative h-36 w-full rounded-lg overflow-hidden group/img">
                                <img
                                    src={feedCoverUrl}
                                    alt="cover preview"
                                    className="h-full w-full object-cover rounded-lg"
                                />
                                <div className="absolute inset-0 bg-surface/75 opacity-0 group-hover/img:opacity-100 transition flex items-center justify-center">
                                    <span className="text-ink text-xs font-bold">封面实时预览</span>
                                </div>
                            </div>
                        ) : (
                            <div className="py-8 flex flex-col items-center justify-center text-ink-muted">
                                <i className="ri-image-line text-3xl mb-1 opacity-40" aria-hidden="true" />
                                <span>暂无封面，请输入网络链接或选择媒体图片</span>
                            </div>
                        )}
                    </div>

                    <div className="space-y-1.5">
                        <label className="text-[13px] font-bold text-ink">封面图片地址 (URL)</label>
                        <div className="flex flex-wrap sm:flex-nowrap gap-2">
                            <input
                                type="text"
                                value={feedCoverUrl}
                                onChange={(e) => setFeedCoverUrl(e.target.value)}
                                placeholder="https://example.com/cover.jpg"
                                className="flex-1 min-w-0 rounded-xl border border-hairline bg-canvas px-3 py-1.5 text-xs text-ink placeholder:text-ink-muted outline-none focus:border-theme"
                            />
                            <button
                                type="button"
                                onClick={() => setIsR2PickerOpen(true)}
                                disabled={isUploading}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-theme/10 hover:bg-theme/20 text-theme text-xs font-semibold whitespace-nowrap shrink-0 transition cursor-pointer"
                                title="从 Cloudflare R2 存储桶中点选已有相册图片"
                            >
                                <i className="ri-folder-image-line" aria-hidden="true" />
                                <span>R2 相册</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => fileInputRef.current?.click()}
                                disabled={isUploading}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-hairline bg-canvas hover:border-theme/40 text-ink text-xs font-semibold shrink-0 transition cursor-pointer"
                            >
                                {isUploading ? (
                                    <i className="ri-loader-4-line animate-spin text-sm" aria-hidden="true" />
                                ) : (
                                    <i className="ri-upload-cloud-line text-sm" aria-hidden="true" />
                                )}
                            </button>
                            <input
                                ref={fileInputRef}
                                type="file"
                                accept="image/*"
                                onChange={handleFileSelected}
                                className="hidden"
                            />
                        </div>
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-hairline/70">
                        <button
                            type="button"
                            onClick={onClose}
                            disabled={isUploading}
                            className="px-3.5 py-1.5 rounded-xl text-ink-muted hover:text-ink hover:bg-canvas font-semibold cursor-pointer"
                        >
                            取消
                        </button>
                        <button
                            type="button"
                            onClick={handleSave}
                            disabled={isUploading || !feedCoverUrl.trim()}
                            className="px-5 py-1.5 rounded-xl bg-theme text-white font-bold shadow-sm hover:bg-theme-hover active:scale-95 disabled:opacity-50 transition cursor-pointer"
                        >
                            更新封面
                        </button>
                    </div>
                </div>
            </Modal>

            <R2MediaPickerModal
                isOpen={isR2PickerOpen}
                onClose={() => setIsR2PickerOpen(false)}
                onSelect={(url) => setFeedCoverUrl(url)}
                title="选择文章封面图片"
            />
            <AlertUI />
        </>
    );
}

interface NoteConfigDescriptor {
    configPrefix: string;
    defaultIcon: string;
    defaultUrl: string;
    hasStyle: boolean;
    getDefaults: (siteConfig: any) => {
        title: string;
        desc: string;
        icon: string;
        style: string;
        textMode: "hover" | "hidden" | "always";
        bg: string;
        url: string;
        show: boolean;
    };
}

const NOTE_DESCRIPTORS: Record<string, NoteConfigDescriptor> = {
    about: {
        configPrefix: "atelier.about",
        defaultIcon: "ri-user-smile-line",
        defaultUrl: "/about",
        hasStyle: true,
        getDefaults: (s) => ({
            title: s.name || "80hou",
            desc: s.atelierAboutDesc || "",
            icon: s.atelierAboutIcon || "ri-user-smile-line",
            style: s.atelierAboutStyle || "card",
            textMode: s.atelierAboutTextMode || "hover",
            bg: s.atelierAboutBg || "",
            url: s.atelierAboutUrl || "/about",
            show: s.atelierAboutShow !== false,
        }),
    },
    timeline: {
        configPrefix: "atelier.timeline",
        defaultIcon: "ri-time-line",
        defaultUrl: "/timeline",
        hasStyle: true,
        getDefaults: (s) => ({
            title: "岁月轨迹",
            desc: s.atelierTimelineDesc || "",
            icon: s.atelierTimelineIcon || "ri-time-line",
            style: s.atelierTimelineStyle || "card",
            textMode: s.atelierTimelineTextMode || "hover",
            bg: s.atelierTimelineBg || "",
            url: s.atelierTimelineUrl || "/timeline",
            show: s.atelierTimelineShow !== false,
        }),
    },
    moments: {
        configPrefix: "atelier.moments",
        defaultIcon: "ri-chat-heart-line",
        defaultUrl: "/moments",
        hasStyle: true,
        getDefaults: (s) => ({
            title: "朋友圈动态",
            desc: s.atelierMomentsDesc || "",
            icon: s.atelierMomentsIcon || "ri-chat-heart-line",
            style: s.atelierMomentsStyle || "card",
            textMode: s.atelierMomentsTextMode || "hover",
            bg: s.atelierMomentsBg || "",
            url: s.atelierMomentsUrl || "/moments",
            show: s.atelierMomentsShow !== false,
        }),
    },
    friends: {
        configPrefix: "atelier.friends",
        defaultIcon: "ri-planet-line",
        defaultUrl: "/friends",
        hasStyle: true,
        getDefaults: (s) => ({
            title: "星廊",
            desc: s.atelierFriendsDesc || "",
            icon: s.atelierFriendsIcon || "ri-planet-line",
            style: s.atelierFriendsStyle || "card",
            textMode: s.atelierFriendsTextMode || "hover",
            bg: s.atelierFriendsBg || "",
            url: s.atelierFriendsUrl || "/friends",
            show: s.atelierFriendsShow !== false,
        }),
    },
    search: {
        configPrefix: "atelier.search",
        defaultIcon: "ri-search-line",
        defaultUrl: "/search",
        hasStyle: true,
        getDefaults: (s) => ({
            title: "随心探索",
            desc: s.atelierSearchDesc || "",
            icon: s.atelierSearchIcon || "ri-search-line",
            style: s.atelierSearchStyle || "card",
            textMode: s.atelierSearchTextMode || "hover",
            bg: s.atelierSearchBg || "",
            url: s.atelierSearchUrl || "/search",
            show: s.atelierSearchShow !== false,
        }),
    },
    deck: {
        configPrefix: "atelier.deck",
        defaultIcon: "ri-camera-lens-line",
        defaultUrl: "/gallery",
        hasStyle: false,
        getDefaults: (s) => ({
            title: "影集",
            desc: s.atelierDeckDesc || "",
            icon: s.atelierDeckIcon || "ri-camera-lens-line",
            style: "card",
            textMode: s.atelierDeckTextMode || "hover",
            bg: s.atelierDeckBg || "",
            url: s.atelierDeckUrl || "/gallery",
            show: s.atelierDeckShow !== false,
        }),
    },
};

const NOTE_PRESET_ICONS = [
    "ri-user-smile-line",
    "ri-time-line",
    "ri-chat-heart-line",
    "ri-planet-line",
    "ri-search-line",
    "ri-camera-lens-line",
    "ri-bookmark-3-line",
    "ri-cup-line",
    "ri-book-open-line",
    "ri-sparkling-2-line",
    "ri-leaf-line",
    "ri-music-2-line",
];

/**
 * 2. Sticky Note In-Place Appearance & Content Settings Modal
 */
export function NoteSettingsModal({
    noteType,
    siteConfig,
    interleavedItems,
    onClose,
    onMoveStep,
    onSwapStreamItems,
}: {
    noteType: string | null;
    siteConfig: any;
    interleavedItems: AtelierStreamItem[];
    onClose: () => void;
    onMoveStep: (targetKey: string, direction: "prev" | "next", currentKeys: string[]) => void;
    onSwapStreamItems: (sourceKey: string, targetKey: string, currentKeys: string[]) => boolean;
}) {
    const [noteTitle, setNoteTitle] = useState("");
    const [noteDesc, setNoteDesc] = useState("");
    const [noteIcon, setNoteIcon] = useState("");
    const [noteStyle, setNoteStyle] = useState("card");
    const [noteTextMode, setNoteTextMode] = useState<"hover" | "hidden" | "always">("hover");
    const [noteBg, setNoteBg] = useState("");
    const [noteUrl, setNoteUrl] = useState("");
    const [noteShow, setNoteShow] = useState(true);
    const [isR2PickerOpen, setIsR2PickerOpen] = useState(false);
    const [isUploadingBg, setIsUploadingBg] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const bgFileInputRef = useRef<HTMLInputElement>(null);
    const { showAlert, AlertUI } = useAlert();

    useEffect(() => {
        if (!noteType) return;
        const descriptor = NOTE_DESCRIPTORS[noteType];
        if (!descriptor) return;
        const defaults = descriptor.getDefaults(siteConfig);
        setNoteTitle(defaults.title);
        setNoteDesc(defaults.desc);
        setNoteIcon(defaults.icon);
        setNoteStyle(defaults.style);
        setNoteTextMode(defaults.textMode);
        setNoteBg(defaults.bg);
        setNoteUrl(defaults.url);
        setNoteShow(defaults.show);
    }, [noteType, siteConfig]);

    if (!noteType) return null;

    const allKeys = interleavedItems.map(getStreamItemKey);
    const targetKey = noteType === "deck" ? "deck" : `note:${noteType}`;
    const currentPos = allKeys.indexOf(targetKey);

    const handleBgFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        if (!file.type.startsWith("image/")) {
            showAlert("请选择图片格式文件");
            return;
        }
        setIsUploadingBg(true);
        try {
            const { data, error } = await client.storage.upload(file);
            if (error || !data?.url) {
                showAlert(typeof error === "string" ? error : (error?.value as string) || "图片上传失败");
            } else {
                setNoteBg(data.url);
            }
        } catch (err: any) {
            showAlert(err.message || "上传异常");
        } finally {
            setIsUploadingBg(false);
            if (bgFileInputRef.current) bgFileInputRef.current.value = "";
        }
    };

    const handleSave = async () => {
        const descriptor = NOTE_DESCRIPTORS[noteType];
        if (!descriptor) return;
        setIsSaving(true);
        const prefix = descriptor.configPrefix;
        const updates: Record<string, any> = {
            [`${prefix}_desc`]: noteDesc,
            [`${prefix}_icon`]: noteIcon,
            [`${prefix}_text_mode`]: noteTextMode,
            [`${prefix}_bg`]: noteBg,
            [`${prefix}_url`]: noteUrl,
            [`${prefix}_show`]: noteShow,
        };
        if (descriptor.hasStyle) {
            updates[`${prefix}_style`] = noteStyle;
        }

        try {
            const cached = sessionStorage.getItem("config");
            const parsed = cached ? JSON.parse(cached) : {};
            sessionStorage.setItem("config", JSON.stringify({ ...parsed, ...updates }));
            window.dispatchEvent(new Event("rin:config-updated"));
            await client.config.update("client", updates);
            onClose();
        } catch (e: any) {
            showAlert(e.message || "保存失败");
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <>
            <Modal
                isOpen={Boolean(noteType)}
                onRequestClose={() => !isSaving && onClose()}
                contentLabel={`便签设置 · ${noteTitle}`}
                panelClassName="p-4 sm:p-6 max-w-[94vw] sm:max-w-lg w-full bg-surface text-ink border border-hairline rounded-2xl shadow-2xl"
            >
                <div className="flex flex-col gap-4 text-xs">
                    <div className="flex items-center justify-between pb-2 border-b border-hairline/70">
                        <div className="flex items-center gap-2">
                            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-theme/10 text-theme text-base shadow-sm">
                                <i className="ri-equalizer-line" aria-hidden="true" />
                            </span>
                            <div>
                                <h3 className="text-sm font-bold text-ink">便签专属排版与内容设置 · {noteTitle}</h3>
                                <p className="text-xs text-ink-muted">在前台就地修改便签的文案、形态、背景与跳转链接</p>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={onClose}
                            disabled={isSaving}
                            className="p-1 rounded-md text-ink-muted hover:text-ink cursor-pointer"
                        >
                            <i className="ri-close-line text-lg" aria-hidden="true" />
                        </button>
                    </div>

                    <div className="p-3 rounded-xl border border-hairline/70 bg-canvas/50 flex items-center justify-between">
                        <div>
                            <span className="font-bold text-xs text-ink block">在画廊首页展示此便签</span>
                            <span className="text-xs text-ink-muted">开启后此便签将在首页首屏相纸流中呈现</span>
                        </div>
                        <button
                            type="button"
                            role="switch"
                            aria-checked={noteShow}
                            onClick={() => setNoteShow(!noteShow)}
                            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors ${
                                noteShow ? "bg-theme" : "bg-ink/20"
                            }`}
                        >
                            <span
                                className={`inline-block h-4 w-4 rounded-full bg-surface shadow-sm transition transform mt-1 ${
                                    noteShow ? "translate-x-6" : "translate-x-1"
                                }`}
                            />
                        </button>
                    </div>

                    {noteType !== "deck" ? (
                        <div className="space-y-1.5">
                            <label className="text-[13px] font-bold text-ink">便签视觉形态</label>
                            <div className="grid grid-cols-3 gap-2">
                                {[
                                    { id: "card", label: "经典长条", icon: "ri-postcard-line", desc: "拍立得长纸质感" },
                                    { id: "circle", label: "精致小圆盘", icon: "ri-record-circle-line", desc: "立体微光徽章" },
                                    { id: "capsule", label: "极简小胶囊", icon: "ri-capsule-line", desc: "单行圆角药丸" },
                                ].map((v) => (
                                    <button
                                        key={v.id}
                                        type="button"
                                        onClick={() => setNoteStyle(v.id)}
                                        className={`flex flex-col items-center justify-center p-2.5 rounded-xl border text-center transition select-none cursor-pointer ${
                                            noteStyle === v.id
                                                ? "border-theme bg-theme/10 ring-1 ring-theme/30 text-theme font-bold shadow-sm"
                                                : "border-hairline bg-canvas/40 hover:bg-canvas text-ink-muted hover:text-ink"
                                        }`}
                                    >
                                        <i className={`${v.icon} text-base mb-0.5`} aria-hidden="true" />
                                        <span className="text-xs">{v.label}</span>
                                        <span className="text-xs text-ink-muted">{v.desc}</span>
                                    </button>
                                ))}
                            </div>
                        </div>
                    ) : null}

                    <div className="p-3 rounded-xl border border-hairline/70 bg-canvas/50 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
                        <div className="min-w-0">
                            <span className="font-bold text-xs text-ink block">在画廊相纸流中的槽位次序</span>
                            <span className="text-xs text-ink-muted block truncate">
                                {currentPos === -1
                                    ? "尚未加入当前首屏流"
                                    : `当前位于第 ${currentPos + 1} 槽位（与文章混排共 ${allKeys.length} 项）`}
                            </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                            <button
                                type="button"
                                onClick={() => onMoveStep(targetKey, "prev", allKeys)}
                                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-hairline hover:border-theme/40 text-ink-muted hover:text-theme text-xs font-medium transition cursor-pointer select-none active:scale-95 whitespace-nowrap shrink-0"
                                title="向前移动一个槽位（可越过相邻文章）"
                            >
                                <i className="ri-arrow-left-s-line" aria-hidden="true" />
                                <span>前移一位</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => onMoveStep(targetKey, "next", allKeys)}
                                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-hairline hover:border-theme/40 text-ink-muted hover:text-theme text-xs font-medium transition cursor-pointer select-none active:scale-95 whitespace-nowrap shrink-0"
                                title="向后移动一个槽位（可越过相邻文章）"
                            >
                                <span>后移一位</span>
                                <i className="ri-arrow-right-s-line" aria-hidden="true" />
                            </button>
                        </div>
                    </div>

                    <div className="p-3 rounded-xl border border-hairline/70 bg-canvas/50 space-y-1.5">
                        <label className="text-[13px] font-bold text-ink flex items-center justify-between">
                            <span>一键与指定文章对调位置</span>
                            <span className="text-xs text-ink-muted">彻底告别单步微移</span>
                        </label>
                        <select
                            onChange={(e) => {
                                const targetFeedKey = e.target.value;
                                if (!targetFeedKey) return;
                                if (onSwapStreamItems(targetKey, targetFeedKey, allKeys)) {
                                    emitToast("已成功将此便签与目标文章对调位置！", "success");
                                }
                                e.target.value = "";
                            }}
                            className="w-full rounded-xl border border-hairline bg-surface px-2.5 py-1.5 text-xs text-ink outline-none focus:border-theme"
                            defaultValue=""
                        >
                            <option value="" disabled>
                                选择要对调位置的目标文章...
                            </option>
                            {interleavedItems
                                .filter((item) => item.type === "photo")
                                .map((item, idx) => (
                                    <option key={item.data.id} value={`feed:${item.data.id}`}>
                                        第 {idx + 1} 项: {item.data.title || `文章 #${item.data.id}`}
                                    </option>
                                ))}
                        </select>
                    </div>

                    <div className="space-y-1.5">
                        <label className="text-[13px] font-bold text-ink flex items-center justify-between">
                            <span>便签专属矢量图标（纯线性矢量图标）</span>
                            {noteIcon ? (
                                <span className="inline-flex items-center gap-1 text-xs text-theme font-mono">
                                    <VectorIcon name={noteIcon} />
                                    <span>{noteIcon}</span>
                                </span>
                            ) : null}
                        </label>
                        <div className="grid grid-cols-6 sm:grid-cols-12 gap-1.5">
                            {NOTE_PRESET_ICONS.map((ico) => (
                                <button
                                    key={ico}
                                    type="button"
                                    onClick={() => setNoteIcon(ico)}
                                    className={`h-8 rounded-lg flex items-center justify-center text-sm transition cursor-pointer ${
                                        noteIcon === ico
                                            ? "bg-theme text-white shadow-sm scale-105"
                                            : "bg-canvas text-ink-muted hover:text-theme hover:bg-theme/10"
                                    }`}
                                    title={ico}
                                >
                                    <i className={ico} aria-hidden="true" />
                                </button>
                            ))}
                        </div>
                        <input
                            type="text"
                            value={noteIcon}
                            onChange={(e) => setNoteIcon(e.target.value.trim())}
                            placeholder="输入 Remix Icon 类名（如 ri-compass-3-line）"
                            className="w-full rounded-xl border border-hairline bg-canvas px-3 py-1.5 text-xs text-ink outline-none focus:border-theme font-mono mt-1"
                        />
                    </div>

                    <div className="space-y-1">
                        <label className="text-[13px] font-bold text-ink">情绪寄语 / 描述文案</label>
                        <textarea
                            rows={2}
                            value={noteDesc}
                            onChange={(e) => setNoteDesc(e.target.value)}
                            placeholder="写下这篇便签的随想或引导语..."
                            className="w-full rounded-xl border border-hairline bg-canvas px-3 py-2 text-xs text-ink outline-none focus:border-theme resize-none"
                        />
                    </div>

                    <div className="space-y-1.5">
                        <label className="text-[13px] font-bold text-ink">专属背景图片 (支持R2相册/本地上传/URL)</label>
                        <div className="flex flex-wrap sm:flex-nowrap gap-2">
                            <input
                                type="text"
                                value={noteBg}
                                onChange={(e) => setNoteBg(e.target.value)}
                                placeholder="https://... 或留空使用默认清新纸张"
                                className="flex-1 min-w-0 rounded-xl border border-hairline bg-canvas px-3 py-1.5 text-xs text-ink placeholder:text-ink-muted outline-none focus:border-theme"
                            />
                            <button
                                type="button"
                                onClick={() => setIsR2PickerOpen(true)}
                                disabled={isUploadingBg}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-theme/10 hover:bg-theme/20 text-theme text-xs font-semibold whitespace-nowrap shrink-0 transition cursor-pointer"
                                title="从 Cloudflare R2 存储桶中选取背景图片"
                            >
                                <i className="ri-folder-image-line" aria-hidden="true" />
                                <span>R2 相册</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => bgFileInputRef.current?.click()}
                                disabled={isUploadingBg}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-hairline bg-canvas hover:border-theme/40 text-ink text-xs font-semibold shrink-0 transition cursor-pointer"
                            >
                                {isUploadingBg ? (
                                    <i className="ri-loader-4-line animate-spin text-sm" aria-hidden="true" />
                                ) : (
                                    <i className="ri-upload-cloud-line text-sm" aria-hidden="true" />
                                )}
                            </button>
                            <input
                                ref={bgFileInputRef}
                                type="file"
                                accept="image/*"
                                onChange={handleBgFileSelected}
                                className="hidden"
                            />
                        </div>
                        {noteBg.trim() ? (
                            <div className="relative h-20 w-full rounded-xl overflow-hidden border border-hairline mt-1">
                                <img src={noteBg} alt="background preview" className="h-full w-full object-cover" />
                                <button
                                    type="button"
                                    onClick={() => setNoteBg("")}
                                    className="absolute top-1.5 right-1.5 px-2 py-0.5 rounded-md border border-hairline bg-surface/90 text-ink text-xs shadow-sm hover:bg-surface transition cursor-pointer"
                                >
                                    清空背景
                                </button>
                            </div>
                        ) : null}
                    </div>

                    <div className="space-y-1.5">
                        <label className="text-[13px] font-bold text-ink">封面图文字显示方式（设置背景图时生效）</label>
                        <div className="grid grid-cols-3 gap-2">
                            {[
                                { id: "hover" as const, label: "悬停浮现", desc: "默认纯图无遮挡" },
                                { id: "hidden" as const, label: "纯图无字", desc: "始终仅展封面" },
                                { id: "always" as const, label: "常驻显示", desc: "底部始终显示文字" },
                            ].map((opt) => (
                                <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => setNoteTextMode(opt.id)}
                                    className={`flex flex-col items-center justify-center p-2 rounded-xl border text-center transition select-none cursor-pointer ${
                                        noteTextMode === opt.id
                                            ? "border-theme bg-theme/10 text-theme font-bold"
                                            : "border-hairline text-ink-muted hover:border-theme/40 hover:text-ink"
                                    }`}
                                >
                                    <span className="text-xs">{opt.label}</span>
                                    <span className="text-xs opacity-75">{opt.desc}</span>
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="space-y-1">
                        <label className="text-[13px] font-bold text-ink">点击跳转目标链接 (URL)</label>
                        <input
                            type="text"
                            value={noteUrl}
                            onChange={(e) => setNoteUrl(e.target.value)}
                            placeholder="/about 或 https://..."
                            className="w-full rounded-xl border border-hairline bg-canvas px-3 py-1.5 text-xs text-ink outline-none focus:border-theme font-mono"
                        />
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-hairline/70">
                        <button
                            type="button"
                            onClick={onClose}
                            disabled={isSaving}
                            className="px-3.5 py-1.5 rounded-xl text-ink-muted hover:text-ink hover:bg-canvas font-semibold cursor-pointer"
                        >
                            取消
                        </button>
                        <button
                            type="button"
                            onClick={handleSave}
                            disabled={isSaving}
                            className="px-5 py-1.5 rounded-xl bg-theme text-white font-bold shadow-sm hover:bg-theme-hover active:scale-95 disabled:opacity-50 transition cursor-pointer"
                        >
                            {isSaving ? "保存中..." : "保存并在前台生效"}
                        </button>
                    </div>
                </div>
            </Modal>

            <R2MediaPickerModal
                isOpen={isR2PickerOpen}
                onClose={() => setIsR2PickerOpen(false)}
                onSelect={(url) => setNoteBg(url)}
                title="选择便签背景图片"
            />
            <AlertUI />
        </>
    );
}

function getPreviewTagClass(palette: HomepageTagsPalette, tagName: string, index: number): string {
    if (palette === "theme") {
        return "bg-theme/10 text-theme border border-theme/25 hover:bg-theme/20";
    }
    if (palette === "mono") {
        return "bg-canvas text-ink border border-hairline hover:border-theme";
    }
    if (palette === "macaron") {
        const macaron = [
            "bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900",
            "bg-sky-50 text-sky-700 border border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-900",
            "bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900",
            "bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900",
            "bg-purple-50 text-purple-700 border border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-900",
        ];
        return macaron[index % macaron.length];
    }
    if (palette === "cyber") {
        const cyber = [
            "bg-fuchsia-500/10 text-fuchsia-600 border border-fuchsia-500/30 dark:bg-fuchsia-950/50 dark:text-fuchsia-300 shadow-sm",
            "bg-cyan-500/10 text-cyan-600 border border-cyan-500/30 dark:bg-cyan-950/50 dark:text-cyan-300 shadow-sm",
            "bg-lime-500/10 text-lime-700 border border-lime-500/30 dark:bg-lime-950/50 dark:text-lime-300 shadow-sm",
            "bg-pink-500/10 text-pink-600 border border-pink-500/30 dark:bg-pink-950/50 dark:text-pink-300 shadow-sm",
        ];
        return cyber[index % cyber.length];
    }
    return `${getTagColorTheme(tagName).meTagClass} border border-hairline/40`;
}

/**
 * 3. Homepage Featured Tags Dense DataGrid Manager Modal
 */
export function HomepageTagsManagerModal({
    isOpen,
    onClose,
    tagsConfig,
    orderedTagObjects,
    tagOrderList,
    onUpdateConfig,
    onResetConfig,
}: {
    isOpen: boolean;
    onClose: () => void;
    tagsConfig: HomepageTagsConfig;
    orderedTagObjects: Array<{ id: number; name: string }>;
    tagOrderList: number[];
    onUpdateConfig: (updates: Partial<HomepageTagsConfig>) => void;
    onResetConfig: () => void;
}) {
    const [draggedTagId, setDraggedTagId] = useState<number | null>(null);
    const [dragOverTagId, setDragOverTagId] = useState<number | null>(null);
    const [editingTagAliasId, setEditingTagAliasId] = useState<number | null>(null);
    const [editingTagAliasText, setEditingTagAliasText] = useState("");

    if (!isOpen) return null;

    const handleMoveTagToIndex = (fromIndex: number, targetNumStr: string) => {
        const targetNum = parseInt(targetNumStr.trim(), 10);
        if (isNaN(targetNum) || targetNum < 1) return;
        const targetIdx = Math.min(tagOrderList.length, targetNum) - 1;
        if (targetIdx === fromIndex) return;

        const nextOrder = [...tagOrderList];
        const [moved] = nextOrder.splice(fromIndex, 1);
        nextOrder.splice(targetIdx, 0, moved);
        onUpdateConfig({ customOrder: nextOrder });
    };

    const handleSelectTagLimit = (val: number | "all") => {
        if (val === 0) {
            onUpdateConfig({ enabled: false, limit: 0, hiddenIds: [...tagOrderList] });
            return;
        }
        if (val === "all") {
            onUpdateConfig({ enabled: true, limit: "all", hiddenIds: [] });
            return;
        }
        const targetCount = Math.max(1, Math.min(val, orderedTagObjects.length));
        const keepIds = new Set(orderedTagObjects.slice(0, targetCount).map((t) => t.id));
        const nextHidden = orderedTagObjects.filter((t) => !keepIds.has(t.id)).map((t) => t.id);
        onUpdateConfig({ enabled: true, limit: val, hiddenIds: nextHidden });
    };

    const handleToggleTagVisibility = (tagId: number) => {
        const nextHidden = tagsConfig.hiddenIds.includes(tagId)
            ? tagsConfig.hiddenIds.filter((id) => id !== tagId)
            : [...tagsConfig.hiddenIds, tagId];
        onUpdateConfig({ hiddenIds: nextHidden });
    };

    const handleMoveTagStep = (tagId: number, direction: "up" | "down", currentList: number[]) => {
        const orderList = tagsConfig.customOrder.length > 0 ? [...tagsConfig.customOrder] : [...currentList];
        currentList.forEach((id) => {
            if (!orderList.includes(id)) orderList.push(id);
        });
        const idx = orderList.indexOf(tagId);
        if (idx === -1) return;
        const targetIdx = direction === "up" ? Math.max(0, idx - 1) : Math.min(orderList.length - 1, idx + 1);
        if (targetIdx === idx) return;

        const nextOrder = [...orderList];
        const [moved] = nextOrder.splice(idx, 1);
        nextOrder.splice(targetIdx, 0, moved);
        onUpdateConfig({ customOrder: nextOrder });
    };

    const handleTagRowDrop = (targetId: number, orderedIds: number[]) => {
        if (!draggedTagId || draggedTagId === targetId) {
            setDraggedTagId(null);
            setDragOverTagId(null);
            return;
        }
        const currentList = [...orderedIds];
        const fromIdx = currentList.indexOf(draggedTagId);
        const toIdx = currentList.indexOf(targetId);
        if (fromIdx !== -1 && toIdx !== -1) {
            const nextOrder = [...currentList];
            nextOrder.splice(fromIdx, 1);
            nextOrder.splice(toIdx, 0, draggedTagId);
            onUpdateConfig({ customOrder: nextOrder });
        }
        setDraggedTagId(null);
        setDragOverTagId(null);
    };

    const saveAlias = (tagId: number) => {
        const nextAliases = { ...tagsConfig.aliases, [tagId]: editingTagAliasText.trim() };
        if (!editingTagAliasText.trim()) delete nextAliases[tagId];
        onUpdateConfig({ aliases: nextAliases });
        setEditingTagAliasId(null);
    };

    const enabledCount = orderedTagObjects.filter((t) => !tagsConfig.hiddenIds.includes(t.id)).length;

    return (
        <Modal
            isOpen={isOpen}
            onRequestClose={onClose}
            contentLabel="首页推荐标签管理 (Dense DataGrid)"
            panelClassName="p-3 sm:p-6 max-w-[96vw] sm:max-w-2xl w-full max-h-[92vh] sm:max-h-[85vh] flex flex-col bg-surface text-ink border border-hairline rounded-2xl shadow-2xl overflow-hidden"
        >
            <div className="flex flex-col gap-2.5 sm:gap-3.5 flex-1 min-h-0 overflow-hidden">
                <div className="flex items-center justify-between pb-2.5 border-b border-hairline/70 shrink-0">
                    <div className="flex items-center gap-2 min-w-0">
                        <span className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-xl bg-theme/10 text-theme text-sm sm:text-base shadow-sm shrink-0">
                            <i className="ri-price-tag-3-line" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                            <h3 className="text-xs sm:text-sm font-bold text-ink truncate">
                                画廊首页推荐标签管理 (Dense DataGrid)
                            </h3>
                            <p className="text-xs text-ink-muted truncate hidden sm:block">
                                支持输入数字直接跳位排序、展示上限与色彩方案联动
                            </p>
                        </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                        <button
                            type="button"
                            onClick={onClose}
                            className="sm:hidden px-3 py-1 rounded-lg bg-theme text-white text-xs font-bold shadow-sm hover:bg-theme-hover active:scale-95 transition cursor-pointer"
                        >
                            完成
                        </button>
                        <button
                            type="button"
                            onClick={onClose}
                            className="h-7 w-7 rounded-lg text-ink-muted hover:text-ink hover:bg-canvas transition flex items-center justify-center cursor-pointer"
                            title="关闭"
                        >
                            <i className="ri-close-line text-lg font-bold" aria-hidden="true" />
                        </button>
                    </div>
                </div>

                <div className="p-3.5 rounded-xl border border-hairline/70 bg-canvas/50 flex flex-col gap-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-hairline/70">
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <span className="font-bold text-xs text-ink whitespace-nowrap">首页标签前台总开关</span>
                            <span className="text-xs text-ink-muted">关闭后访客端与前台 100% 完全隐藏</span>
                        </div>
                        <button
                            type="button"
                            onClick={() => {
                                const nextEnabled = !tagsConfig.enabled;
                                onUpdateConfig({
                                    enabled: nextEnabled,
                                    hiddenIds: nextEnabled ? [] : [...tagOrderList],
                                });
                            }}
                            className={`inline-flex items-center gap-1 px-3 py-1 rounded-xl text-xs font-bold transition cursor-pointer select-none whitespace-nowrap shrink-0 ${
                                tagsConfig.enabled && tagsConfig.limit !== 0
                                    ? "bg-theme text-white shadow-sm"
                                    : "bg-ink/15 text-ink-muted"
                            }`}
                        >
                            {tagsConfig.enabled && tagsConfig.limit !== 0 ? (
                                <>
                                    <i className="ri-check-line" aria-hidden="true" />
                                    <span>前台开启显示</span>
                                </>
                            ) : (
                                <span>已彻底隐藏</span>
                            )}
                        </button>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                            <span className="font-bold text-xs text-ink">首页展示数量上限</span>
                            <span className="text-xs text-ink-muted block sm:inline sm:ml-2">
                                控制画廊首页前台最多推荐呈现的标签个数 (当前可用总数: {orderedTagObjects.length} 个)
                            </span>
                        </div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                            {[
                                { label: "0 个 (隐藏)", val: 0 },
                                { label: "4 个", val: 4 },
                                { label: "6 个", val: 6 },
                                { label: "8 个 (默认)", val: 8 },
                                { label: "12 个", val: 12 },
                                { label: "全部", val: "all" as const },
                            ].map((opt) => {
                                const isSel =
                                    opt.val === 0
                                        ? !tagsConfig.enabled || tagsConfig.limit === 0
                                        : tagsConfig.enabled && tagsConfig.limit === opt.val;
                                return (
                                    <button
                                        key={String(opt.val)}
                                        type="button"
                                        onClick={() => handleSelectTagLimit(opt.val)}
                                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition select-none cursor-pointer whitespace-nowrap shrink-0 ${
                                            isSel
                                                ? "bg-theme text-white shadow-sm font-bold"
                                                : "bg-surface border border-hairline text-ink-muted hover:text-ink hover:border-theme/40"
                                        }`}
                                    >
                                        {opt.label}
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-hairline/70">
                        <div>
                            <span className="font-bold text-xs text-ink">色彩方案预设</span>
                            <span className="text-xs text-ink-muted block sm:inline sm:ml-2">
                                前台标签卡片飘逸色彩搭配风格
                            </span>
                        </div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                            {[
                                { id: "pastel" as const, label: "和风五彩" },
                                { id: "macaron" as const, label: "柔和马卡龙" },
                                { id: "cyber" as const, label: "赛博霓虹" },
                                { id: "theme" as const, label: "画廊粉白" },
                                { id: "mono" as const, label: "极简冷萃" },
                            ].map((p) => {
                                const isSel = (tagsConfig.palette || "pastel") === p.id;
                                return (
                                    <button
                                        key={p.id}
                                        type="button"
                                        onClick={() => onUpdateConfig({ palette: p.id })}
                                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition select-none flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                                            isSel
                                                ? "bg-theme text-white shadow-sm font-bold"
                                                : "bg-surface border border-hairline text-ink-muted hover:text-ink hover:border-theme/40"
                                        }`}
                                    >
                                        <span>{p.label}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-1">
                    <div className="flex items-center gap-2 text-xs flex-wrap">
                        <span className="font-bold text-ink">标签展示状态：</span>
                        <span className="px-2.5 py-0.5 rounded-full bg-theme/10 text-theme font-mono font-bold text-xs">
                            已开启 {enabledCount} / {orderedTagObjects.length} 个
                        </span>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap self-end sm:self-auto">
                        <button
                            type="button"
                            onClick={() => onUpdateConfig({ enabled: true, hiddenIds: [] })}
                            className="px-2.5 py-1 rounded-lg border border-hairline bg-surface hover:border-theme hover:text-theme text-xs font-semibold text-ink transition shadow-sm active:scale-95 cursor-pointer whitespace-nowrap shrink-0"
                            title="开启所有标签的首页展示"
                        >
                            全选 (全部启用)
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                const currentHidden = new Set(tagsConfig.hiddenIds);
                                onUpdateConfig({ hiddenIds: tagOrderList.filter((id) => !currentHidden.has(id)) });
                            }}
                            className="px-2.5 py-1 rounded-lg border border-hairline bg-surface hover:border-theme hover:text-theme text-xs font-semibold text-ink transition shadow-sm active:scale-95 cursor-pointer whitespace-nowrap shrink-0"
                            title="反转所有标签的展示开关"
                        >
                            反选
                        </button>
                        <button
                            type="button"
                            onClick={() => onUpdateConfig({ enabled: false, hiddenIds: [...tagOrderList] })}
                            className="px-2.5 py-1 rounded-lg border border-hairline bg-surface hover:bg-canvas text-xs text-ink-muted hover:text-rose-500 transition shadow-sm active:scale-95 cursor-pointer whitespace-nowrap shrink-0"
                            title="关闭全部标签展示"
                        >
                            全关
                        </button>
                    </div>
                </div>

                <div className="overflow-x-auto rounded-xl border border-hairline bg-surface flex-1 min-h-[140px] sm:min-h-[220px] overflow-y-auto scrollbar-thin">
                    <table className="w-full text-left text-xs border-collapse min-w-full sm:min-w-[480px]">
                        <thead>
                            <tr className="border-b border-hairline/70 select-none text-ink-muted font-mono text-xs sticky top-0 bg-surface z-10">
                                <th className="py-2 px-1 sm:px-3 w-12 sm:w-24 text-center whitespace-nowrap">序号</th>
                                <th className="py-2 px-2 sm:px-3 whitespace-nowrap">标签预览与别名</th>
                                <th className="py-2 px-1 sm:px-3 w-14 sm:w-24 text-center whitespace-nowrap">首页展示</th>
                                <th className="py-2 px-1 sm:px-3 w-14 sm:w-20 text-right pr-2 sm:pr-4 whitespace-nowrap">微调</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-hairline/60">
                            {orderedTagObjects.map((t, idx) => {
                                const isHidden = tagsConfig.hiddenIds.includes(t.id);
                                const isDraggingRow = draggedTagId === t.id;
                                const isDragOverRow = dragOverTagId === t.id;
                                const currentAlias = tagsConfig.aliases?.[t.id] || "";

                                return (
                                    <tr
                                        key={t.id}
                                        onDragOver={(e) => {
                                            e.preventDefault();
                                            if (dragOverTagId !== t.id) setDragOverTagId(t.id);
                                        }}
                                        onDrop={(e) => {
                                            e.preventDefault();
                                            handleTagRowDrop(t.id, tagOrderList);
                                        }}
                                        className={`hover:bg-canvas/50 transition-all select-none ${
                                            isDraggingRow ? "opacity-30 bg-theme/10" : ""
                                        } ${isDragOverRow ? "border-t-2 border-theme bg-theme/5" : ""}`}
                                    >
                                        <td className="py-2 px-3 text-center">
                                            <div className="flex items-center justify-center gap-1.5">
                                                <span
                                                    draggable
                                                    onDragStart={(e) => {
                                                        e.dataTransfer.setData("text/plain", String(t.id));
                                                        setDraggedTagId(t.id);
                                                    }}
                                                    onDragEnd={() => {
                                                        setDraggedTagId(null);
                                                        setDragOverTagId(null);
                                                    }}
                                                    className="text-ink-muted hover:text-theme cursor-grab active:cursor-grabbing p-1 rounded-md hover:bg-canvas select-none shrink-0 hidden sm:inline-flex"
                                                    title="按住手柄自由拖放调整排序"
                                                >
                                                    <i className="ri-drag-move-2-line text-sm" aria-hidden="true" />
                                                </span>
                                                <input
                                                    type="number"
                                                    min={1}
                                                    max={orderedTagObjects.length}
                                                    defaultValue={idx + 1}
                                                    key={`${t.id}_${idx + 1}`}
                                                    onKeyDown={(e) => {
                                                        if (e.key === "Enter") {
                                                            handleMoveTagToIndex(idx, e.currentTarget.value);
                                                        }
                                                    }}
                                                    onBlur={(e) => {
                                                        handleMoveTagToIndex(idx, e.currentTarget.value);
                                                    }}
                                                    className="w-12 text-center rounded-lg bg-canvas border border-hairline/70 hover:border-theme/40 focus:border-theme focus:bg-surface text-xs font-mono font-bold text-ink outline-none transition py-0.5"
                                                    title="输入目标序号敲回车，当前项直接调整至该位置，原位置项目自动下移"
                                                />
                                            </div>
                                        </td>

                                        <td className="py-2 px-3">
                                            {editingTagAliasId === t.id ? (
                                                <div
                                                    className="flex items-center gap-1.5 flex-wrap"
                                                    onClick={(e) => e.stopPropagation()}
                                                >
                                                    <input
                                                        type="text"
                                                        value={editingTagAliasText}
                                                        onChange={(e) => setEditingTagAliasText(e.target.value)}
                                                        placeholder={t.name}
                                                        autoFocus
                                                        onKeyDown={(e) => {
                                                            if (e.key === "Enter") saveAlias(t.id);
                                                            else if (e.key === "Escape") setEditingTagAliasId(null);
                                                        }}
                                                        className="w-32 sm:w-44 px-2 py-1 rounded-lg border border-theme text-xs bg-surface text-ink outline-none font-semibold focus:ring-1 focus:ring-theme"
                                                    />
                                                    <button
                                                        type="button"
                                                        onClick={() => saveAlias(t.id)}
                                                        className="px-2.5 py-1 rounded-lg bg-theme text-white text-xs font-bold shadow-sm hover:bg-theme-hover active:scale-95 transition cursor-pointer"
                                                    >
                                                        确定
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => setEditingTagAliasId(null)}
                                                        className="px-2 py-1 rounded-lg text-ink-muted hover:text-ink text-xs cursor-pointer"
                                                    >
                                                        取消
                                                    </button>
                                                </div>
                                            ) : (
                                                <div className="flex items-center gap-1.5 group/tag">
                                                    <span
                                                        onClick={() => {
                                                            setEditingTagAliasId(t.id);
                                                            setEditingTagAliasText(currentAlias || t.name);
                                                        }}
                                                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-semibold text-xs cursor-pointer hover:opacity-80 transition select-none whitespace-nowrap shrink-0 ${getPreviewTagClass(
                                                            tagsConfig.palette || "pastel",
                                                            t.name,
                                                            idx,
                                                        )}`}
                                                        title="点击就地修改展示别名"
                                                    >
                                                        <i className="ri-price-tag-3-line text-xs" aria-hidden="true" />
                                                        <span>#{currentAlias || t.name}</span>
                                                    </span>
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setEditingTagAliasId(t.id);
                                                            setEditingTagAliasText(currentAlias || t.name);
                                                        }}
                                                        className="p-1 rounded-md text-ink-muted hover:text-theme hover:bg-canvas opacity-70 sm:opacity-0 sm:group-hover/tag:opacity-100 transition cursor-pointer"
                                                        title="修改前台展示别名"
                                                    >
                                                        <i className="ri-edit-2-line text-xs" aria-hidden="true" />
                                                    </button>
                                                    {currentAlias ? (
                                                        <span className="text-xs text-ink-muted font-mono hidden sm:inline">
                                                            (原: #{t.name})
                                                        </span>
                                                    ) : null}
                                                </div>
                                            )}
                                        </td>

                                        <td className="py-2 px-3 text-center">
                                            <button
                                                type="button"
                                                role="switch"
                                                aria-checked={!isHidden}
                                                onClick={() => handleToggleTagVisibility(t.id)}
                                                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full transition-colors ${
                                                    !isHidden ? "bg-theme" : "bg-ink/20"
                                                }`}
                                                title={!isHidden ? "已开启首页展示" : "已隐藏"}
                                            >
                                                <span
                                                    className={`inline-block h-3.5 w-3.5 rounded-full bg-surface shadow-sm transition transform mt-0.5 ${
                                                        !isHidden ? "translate-x-4" : "translate-x-1"
                                                    }`}
                                                />
                                            </button>
                                        </td>

                                        <td className="py-2 px-3 text-right pr-4">
                                            <div className="inline-flex items-center gap-1">
                                                <button
                                                    type="button"
                                                    onClick={() => handleMoveTagStep(t.id, "up", tagOrderList)}
                                                    disabled={idx === 0}
                                                    className="p-1 rounded-lg text-ink-muted hover:text-ink hover:bg-canvas disabled:opacity-30 disabled:pointer-events-none transition cursor-pointer"
                                                    title="向前微调一位"
                                                >
                                                    <i className="ri-arrow-up-s-line text-sm" aria-hidden="true" />
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => handleMoveTagStep(t.id, "down", tagOrderList)}
                                                    disabled={idx === orderedTagObjects.length - 1}
                                                    className="p-1 rounded-lg text-ink-muted hover:text-ink hover:bg-canvas disabled:opacity-30 disabled:pointer-events-none transition cursor-pointer"
                                                    title="向后微调一位"
                                                >
                                                    <i className="ri-arrow-down-s-line text-sm" aria-hidden="true" />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 pb-1 border-t border-hairline/70 shrink-0 bg-surface sticky bottom-0 z-10">
                    <button
                        type="button"
                        onClick={onResetConfig}
                        className="text-xs text-ink-muted hover:text-theme transition whitespace-nowrap shrink-0 cursor-pointer"
                    >
                        恢复系统默认排序
                    </button>
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-5 py-1.5 rounded-xl bg-theme text-white text-xs font-bold shadow-sm hover:bg-theme-hover active:scale-95 transition cursor-pointer whitespace-nowrap shrink-0"
                    >
                        完成
                    </button>
                </div>
            </div>
        </Modal>
    );
}
