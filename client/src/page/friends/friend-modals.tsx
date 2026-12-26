import { useEffect, useRef, useState } from "react";
import { Modal } from "@rin/ui";
import { client } from "../../app/runtime";
import { ImageWithFallback } from "../../components/image-with-fallback";
import { emitToast } from "../../utils/toast";
import {
    type AvatarDisplayMode,
    DEFAULT_FRIEND_CATEGORIES,
    DrumstickIcon,
    type FriendItem,
    type NSUserData,
    extractNodeSeekUid,
    fetchClientAvatarBase64,
    fetchClientSideNsDetail,
    formatFriendDesc,
    isR2MediaPath,
    normalizeCategory,
    openNodeSeekInfoAndListenForCopy,
    parseFriendCategory,
    postFriendApiJson,
    readNodeSeekFromClipboard,
    sanitizeAvatarUrl,
} from "./ns-parser";

interface SniffSiteResult {
    name?: string;
    desc?: string;
    avatar?: string;
    category?: string;
    error?: string;
}

interface RefineDescResult {
    desc?: string;
    source?: string;
    warning?: string;
    error?: string;
}

interface MirrorMediaResponse {
    success?: boolean;
    url?: string;
    mirrored?: boolean;
    error?: string;
}

function isValidAvatarInput(value: string): boolean {
    const trimmed = value.trim();
    if (!trimmed) return false;
    if (trimmed.startsWith("//")) return false;
    return /^https?:\/\/.+/i.test(trimmed) || trimmed.startsWith("/") || trimmed.startsWith("data:image/");
}

async function runQuickMirrorToR2(
    targetUrl: string,
    onMirrored: (nextUrl: string) => void,
    setBusy: (busy: boolean) => void,
) {
    const trimmed = targetUrl.trim();
    if (!trimmed || isR2MediaPath(trimmed)) return;
    setBusy(true);
    try {
        const uid = extractNodeSeekUid(trimmed);
        const clientDataUrl = uid ? await fetchClientAvatarBase64(uid) : null;
        const { ok, status, data } = await postFriendApiJson<MirrorMediaResponse>("/api/storage/mirror", {
            url: trimmed,
            ...(clientDataUrl ? { dataUrl: clientDataUrl } : {}),
            prefix: uid ? `ns_${uid}` : "friend",
            folder: "avatars",
        });
        if (!ok || !data?.url) {
            emitToast(data?.error || `转存 R2 失败 (${status})`, "error");
            return;
        }
        onMirrored(data.url);
        emitToast("已自动转存至 R2 存储并替换链接", "success");
    } catch (err: any) {
        emitToast(err?.message ? `转存 R2 异常：${err.message}` : "转存 R2 失败", "error");
    } finally {
        setBusy(false);
    }
}

async function runSiteSniff(
    targetUrl: string,
    onApply: (data: SniffSiteResult) => void,
    setBusy: (busy: boolean) => void,
) {
    const trimmed = targetUrl.trim();
    if (!trimmed || !/^https?:\/\//i.test(trimmed)) {
        emitToast("请输入以 http:// 或 https:// 开头的站点链接", "error");
        return;
    }
    setBusy(true);
    try {
        const { ok, status, data } = await postFriendApiJson<SniffSiteResult>("/api/friend/inspect", {
            url: trimmed,
        });
        if (!ok) {
            emitToast(data?.error || `自动嗅探失败 (${status})`, "error");
            return;
        }
        onApply(data);
        emitToast(
            data.desc ? `已嗅探站点信息：${data.desc}` : `已嗅探站点：${data.name || trimmed}`,
            "success",
        );
    } catch (err: any) {
        emitToast(err?.message ? `自动嗅探失败：${err.message}` : "自动嗅探网络异常", "error");
    } finally {
        setBusy(false);
    }
}

async function runAiRefineDesc({
    url,
    title,
    currentDesc,
    attemptRef,
    setAttempt,
    nsData,
    category,
    setBusy,
    onApply,
}: {
    url: string;
    title: string;
    currentDesc: string;
    attemptRef: React.MutableRefObject<number>;
    setAttempt: (n: number) => void;
    nsData?: NSUserData | null;
    category: string;
    setBusy: (busy: boolean) => void;
    onApply: (desc: string) => void;
}) {
    if (!url.trim() && !title.trim() && !currentDesc.trim()) {
        emitToast("请先填写站点链接、名称或简介后再提炼", "info");
        return;
    }
    const previousDesc = currentDesc.trim();
    const nextAttempt = attemptRef.current + 1;
    attemptRef.current = nextAttempt;
    setAttempt(nextAttempt);
    setBusy(true);

    try {
        const { ok, status, data } = await postFriendApiJson<RefineDescResult>("/api/friend/ai-refine-desc", {
            url,
            title,
            currentDesc,
            previousDesc,
            attempt: nextAttempt,
            nsData: nsData || undefined,
            category,
        });
        if (!ok) {
            emitToast(data?.error || `AI 智能精炼失败 (${status})`, "error");
            return;
        }
        if (data?.desc) {
            onApply(data.desc);
            if (data.source === "fallback") {
                emitToast(data.warning || "已生成基础中文简介", "info");
            } else if (previousDesc && data.desc.trim() === previousDesc) {
                emitToast("已保留当前精炼简介，可补充说明后再次提炼", "info");
            } else {
                emitToast(nextAttempt > 1 ? "已从新角度重新提炼站点简介" : "已完成 AI 中文简介提炼", "success");
            }
        } else {
            emitToast("AI 未返回有效简介，请重试", "error");
        }
    } catch (err: any) {
        emitToast(err?.message ? `AI 精炼请求异常：${err.message}` : "AI 精炼请求异常，请检查网络", "error");
    } finally {
        setBusy(false);
    }
}

/**
 * Modal for adding or applying a new friend link with site inspection, NodeSeek asset extraction, and AI bio refinement.
 */
export function AddFriendModal({
    isOpen,
    onClose,
    categories,
    isAdmin,
    onSuccess,
}: {
    isOpen: boolean;
    onClose: () => void;
    categories: string[];
    isAdmin: boolean;
    onSuccess: () => void;
}) {
    const [formUrl, setFormUrl] = useState("");
    const [formName, setFormName] = useState("");
    const [formDesc, setFormDesc] = useState("");
    const [formAvatar, setFormAvatar] = useState("");
    const [formSpaceUrl, setFormSpaceUrl] = useState("");
    const [formCategory, setFormCategory] = useState("博客");
    const [isSniffing, setIsSniffing] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [submitError, setSubmitError] = useState("");

    const [sourceAvatarUrl, setSourceAvatarUrl] = useState("");
    const [isExtractingAvatar, setIsExtractingAvatar] = useState(false);
    const [extractBtnFeedback, setExtractBtnFeedback] = useState("");
    const [isRefiningDesc, setIsRefiningDesc] = useState(false);
    const [isMirroringAvatar, setIsMirroringAvatar] = useState(false);
    const [refineAttempt, setRefineAttempt] = useState(0);

    const [siteFaviconUrl, setSiteFaviconUrl] = useState("");
    const [nsAvatarUrl, setNsAvatarUrl] = useState("");
    const [nsUserData, setNsUserData] = useState<NSUserData | null>(null);
    const [iconChoice, setIconChoice] = useState<AvatarDisplayMode>("dual");

    const refineAttemptRef = useRef(0);
    const lastSniffedNameRef = useRef("");
    const lastSniffedDescRef = useRef("");
    const lastSniffedAvatarRef = useRef("");
    const extractDebounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        return () => {
            if (extractDebounceTimer.current) clearTimeout(extractDebounceTimer.current);
            if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
        };
    }, []);

    const resetForm = () => {
        setFormUrl("");
        setFormName("");
        setFormDesc("");
        setFormAvatar("");
        setFormSpaceUrl("");
        setFormCategory("博客");
        setSourceAvatarUrl("");
        setSiteFaviconUrl("");
        setNsAvatarUrl("");
        setNsUserData(null);
        setIconChoice("dual");
        setSubmitError("");
        setExtractBtnFeedback("");
        refineAttemptRef.current = 0;
        setRefineAttempt(0);
        lastSniffedNameRef.current = "";
        lastSniffedDescRef.current = "";
        lastSniffedAvatarRef.current = "";
    };

    const handleExtractSourceAvatar = async (overrideUrl?: string) => {
        const targetUrl = (overrideUrl || sourceAvatarUrl).trim();
        if (!targetUrl) return;

        setIsExtractingAvatar(true);
        setExtractBtnFeedback("");
        try {
            const currentUid = extractNodeSeekUid(targetUrl) || "";
            const [clientDetail, clientAvatar] = await Promise.all([
                currentUid ? fetchClientSideNsDetail(currentUid) : Promise.resolve(null),
                currentUid ? fetchClientAvatarBase64(currentUid) : Promise.resolve(null),
            ]);

            const res = await postFriendApiJson<Record<string, any>>("/api/friend/extract-source-avatar", {
                sourceUrl: targetUrl,
                name: formName,
                clientNsDetail: clientDetail || undefined,
                clientAvatarBase64: clientAvatar || undefined,
            });

            if (!res.ok) {
                emitToast(res.data?.error || `提取资产失败 (${res.status})`, "error");
                return;
            }

            const data = res.data;
            if (data.avatarUrl) {
                setNsAvatarUrl(data.avatarUrl);
                if (!formAvatar || iconChoice === "ns" || iconChoice === "dual") {
                    setFormAvatar(data.avatarUrl);
                }
            }
            if (data.spaceUrl && !formSpaceUrl) {
                setFormSpaceUrl(data.spaceUrl);
            }

            const finalNsDetail = data.nsDetail || clientDetail;
            let appliedBio = false;
            if (finalNsDetail) {
                setNsUserData(finalNsDetail);
                if (finalNsDetail.member_name) {
                    setFormName(finalNsDetail.member_name);
                    setExtractBtnFeedback(`已识别: ${finalNsDetail.member_name}`);
                }
                if (finalNsDetail.bio && !formDesc) {
                    setFormDesc(finalNsDetail.bio.trim().slice(0, 200));
                    appliedBio = true;
                }
            } else if (data.inferredName && (!formName || formName.includes("NodeSeek#"))) {
                setFormName(data.inferredName);
                setExtractBtnFeedback(`已识别: ${data.inferredName}`);
            }
            if (!appliedBio && data.suggestedDesc && !formDesc) {
                setFormDesc(data.suggestedDesc);
            }
        } catch (err: any) {
            console.error("Extract source avatar failed:", err);
            emitToast(err?.message || "提取 NodeSeek 资产异常", "error");
        } finally {
            setIsExtractingAvatar(false);
            if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
            feedbackTimerRef.current = setTimeout(() => setExtractBtnFeedback(""), 3500);
        }
    };

    const handleSourceAvatarInputChange = (val: string) => {
        setSourceAvatarUrl(val);
        const trimmed = val.trim();
        const uid = extractNodeSeekUid(trimmed);
        if (uid) {
            setFormSpaceUrl(`https://www.nodeseek.com/space/${uid}#/general`);
            if (!isR2MediaPath(nsAvatarUrl)) {
                setNsAvatarUrl(`https://www.nodeseek.com/avatar/${uid}.png`);
            }

            if (extractDebounceTimer.current) clearTimeout(extractDebounceTimer.current);
            extractDebounceTimer.current = setTimeout(() => {
                void handleExtractSourceAvatar(trimmed);
            }, 400);
        } else if (trimmed.startsWith("http")) {
            setFormSpaceUrl(trimmed);
        }
    };

    const handleSniffUrl = () => {
        void runSiteSniff(
            formUrl,
            (data) => {
                if (data.name) {
                    const trimmedName = formName.trim();
                    const shouldUpdateName =
                        !trimmedName ||
                        (lastSniffedNameRef.current && trimmedName === lastSniffedNameRef.current && data.name !== trimmedName);
                    if (shouldUpdateName) {
                        setFormName(data.name);
                    }
                    lastSniffedNameRef.current = data.name;
                }
                if (data.desc) {
                    const trimmedDesc = formDesc.trim();
                    const shouldUpdateDesc =
                        !trimmedDesc ||
                        (lastSniffedDescRef.current && trimmedDesc === lastSniffedDescRef.current && data.desc !== trimmedDesc);
                    if (shouldUpdateDesc) {
                        setFormDesc(data.desc);
                        refineAttemptRef.current = 0;
                        setRefineAttempt(0);
                    }
                    lastSniffedDescRef.current = data.desc;
                }
                if (data.avatar) {
                    setSiteFaviconUrl(data.avatar);
                    if (!formAvatar || iconChoice === "site" || (iconChoice === "dual" && (!nsAvatarUrl || formAvatar === lastSniffedAvatarRef.current))) {
                        setFormAvatar(data.avatar);
                    }
                    lastSniffedAvatarRef.current = data.avatar;
                }
                if (data.category) setFormCategory(normalizeCategory(data.category));
            },
            setIsSniffing,
        );
    };

    const handleRefineDesc = () => {
        void runAiRefineDesc({
            url: formUrl,
            title: formName,
            currentDesc: formDesc,
            attemptRef: refineAttemptRef,
            setAttempt: setRefineAttempt,
            nsData: nsUserData,
            category: formCategory,
            setBusy: setIsRefiningDesc,
            onApply: (nextDesc) => setFormDesc(nextDesc),
        });
    };

    const handleIconChoiceChange = (mode: AvatarDisplayMode) => {
        setIconChoice(mode);
        if (mode === "site" && siteFaviconUrl) {
            setFormAvatar(siteFaviconUrl);
        } else if (mode === "ns" && nsAvatarUrl) {
            setFormAvatar(nsAvatarUrl);
        } else if (mode === "dual") {
            setFormAvatar(siteFaviconUrl || nsAvatarUrl || formAvatar);
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setSubmitError("");
        if (!formName.trim() || !formUrl.trim()) {
            setSubmitError("请完整填写名称与站点链接");
            return;
        }
        if (formAvatar.trim() && !isValidAvatarInput(formAvatar)) {
            setSubmitError("头像链接需为 http(s):// 或站内 /api/blob/... 路径");
            return;
        }

        setIsSubmitting(true);
        try {
            const chosenAvatar = sanitizeAvatarUrl(
                iconChoice === "ns"
                    ? (nsAvatarUrl || formAvatar)
                    : iconChoice === "site"
                    ? (siteFaviconUrl || formAvatar)
                    : (siteFaviconUrl || formAvatar || nsAvatarUrl || "https://dummyimage.com/128x128/ff4d79/ffffff&text=Rin"),
            );

            const finalAvatar = chosenAvatar.startsWith("//") ? `https:${chosenAvatar}` : chosenAvatar;
            const formattedDesc = formatFriendDesc(formCategory, formDesc, {
                spaceUrl: formSpaceUrl,
                nsData: nsUserData || undefined,
                avatarMode: iconChoice,
                nsAvatar: nsAvatarUrl,
                siteAvatar: siteFaviconUrl,
            });

            if (isAdmin) {
                const res = await client.friend.create({
                    name: formName.trim(),
                    desc: formattedDesc,
                    avatar: finalAvatar.trim(),
                    url: formUrl.trim(),
                });
                if (res.error) {
                    throw new Error(typeof res.error.value === "string" ? res.error.value : "收录失败，请检查填写内容或登录状态");
                }
            } else {
                const res = await fetch("/api/friend/apply", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        name: formName.trim(),
                        desc: formattedDesc,
                        avatar: finalAvatar.trim(),
                        url: formUrl.trim(),
                    }),
                });
                if (!res.ok) {
                    const txt = await res.text();
                    throw new Error(txt || "申请提交失败");
                }
            }

            resetForm();
            onClose();
            emitToast(isAdmin ? "星标站点收录成功" : "友链申请已提交，等待审核", "success");
            onSuccess();
        } catch (err: any) {
            setSubmitError(err.message || "提交失败，请重试");
        } finally {
            setIsSubmitting(false);
        }
    };

    const addCategoryOptions = categories.includes(formCategory)
        ? categories
        : [formCategory, ...categories];

    return (
        <Modal
            isOpen={isOpen}
            onRequestClose={() => !isSniffing && !isSubmitting && onClose()}
            contentLabel={isAdmin ? "收录星标站点" : "申请加入星标画廊"}
            panelClassName="max-h-[90vh] p-4 sm:p-6 max-w-[94vw] sm:max-w-xl w-full bg-surface/95 backdrop-blur-xl border border-hairline rounded-3xl shadow-2xl text-ink flex flex-col overflow-hidden"
        >
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-hairline shrink-0">
                <h3 className="text-base font-bold text-ink">
                    {isAdmin ? "收录星标站点" : "申请加入星标画廊"}
                </h3>
                <button
                    type="button"
                    onClick={onClose}
                    className="text-ink-muted hover:text-ink cursor-pointer"
                    aria-label="关闭弹窗"
                >
                    <i className="ri-close-line text-lg" />
                </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4 text-xs font-sans overflow-y-auto pr-1">
                {submitError ? (
                    <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs">
                        {submitError}
                    </div>
                ) : null}

                <div>
                    <label className="block text-ink-muted mb-1">站点链接 (必填)</label>
                    <div className="flex items-center gap-2 min-w-0">
                        <input
                            type="url"
                            required
                            value={formUrl}
                            onChange={(e) => {
                                setFormUrl(e.target.value);
                                refineAttemptRef.current = 0;
                                setRefineAttempt(0);
                            }}
                            placeholder="https://example.com"
                            className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-canvas text-ink border border-hairline focus:outline-none focus:border-theme/55 text-xs placeholder:text-ink-muted/65"
                        />
                        <button
                            type="button"
                            onClick={handleSniffUrl}
                            disabled={isSniffing || !formUrl}
                            className="px-3 py-2 rounded-xl bg-theme/10 hover:bg-theme/20 text-theme font-medium whitespace-nowrap shrink-0 transition cursor-pointer disabled:opacity-50"
                        >
                            {isSniffing ? "嗅探中..." : "自动嗅探"}
                        </button>
                    </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                        <label className="block text-ink-muted mb-1">站点名称 (必填)</label>
                        <input
                            type="text"
                            required
                            value={formName}
                            onChange={(e) => setFormName(e.target.value)}
                            placeholder="例如: 某某的个人博客"
                            className="w-full px-3 py-2 rounded-xl bg-canvas text-ink border border-hairline focus:outline-none focus:border-theme/55 text-xs placeholder:text-ink-muted/65"
                        />
                    </div>
                    <div>
                        <label className="block text-ink-muted mb-1">站点分类</label>
                        <select
                            value={formCategory}
                            onChange={(e) => setFormCategory(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl bg-canvas text-ink border border-hairline focus:outline-none focus:border-theme/55 text-xs"
                        >
                            {addCategoryOptions.map((cat) => (
                                <option key={cat} value={cat}>{cat}</option>
                            ))}
                        </select>
                    </div>
                </div>

                <div>
                    <div className="flex flex-wrap items-center justify-between gap-1 mb-1">
                        <label className="text-ink-muted">NodeSeek 空间或数字 UID (选填)</label>
                        {extractBtnFeedback ? (
                            <span className="inline-flex items-center gap-0.5 text-xs text-emerald-600 dark:text-emerald-400 font-bold animate-fade-in whitespace-nowrap shrink-0">
                                <i className="ri-check-line text-xs" />
                                <span>{extractBtnFeedback}</span>
                            </span>
                        ) : null}
                    </div>
                    <div className="flex items-center gap-2 min-w-0">
                        <input
                            type="text"
                            value={sourceAvatarUrl}
                            onChange={(e) => handleSourceAvatarInputChange(e.target.value)}
                            placeholder="输入数字 UID (如 38057) 或空间主页"
                            className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-canvas text-ink border border-hairline focus:outline-none focus:border-theme/55 text-xs font-mono placeholder:text-ink-muted/65"
                        />
                        <button
                            type="button"
                            onClick={() => handleExtractSourceAvatar()}
                            disabled={isExtractingAvatar || !sourceAvatarUrl}
                            className="px-3 py-2 rounded-xl bg-purple-500/10 hover:bg-purple-500/20 text-purple-600 dark:text-purple-400 font-medium whitespace-nowrap shrink-0 transition cursor-pointer disabled:opacity-50"
                        >
                            {isExtractingAvatar ? "识别中..." : "提取资产"}
                        </button>
                    </div>
                </div>

                <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                        <label className="text-ink-muted">站点简介（支持完整展示）</label>
                        <button
                            type="button"
                            onClick={handleRefineDesc}
                            disabled={isRefiningDesc}
                            className="text-xs text-theme hover:underline inline-flex items-center gap-0.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                        >
                            <i className="ri-magic-line text-xs shrink-0" />
                            <span>{isRefiningDesc ? "提炼中..." : refineAttempt > 0 ? "AI 重新提炼" : "AI 智能精炼"}</span>
                        </button>
                    </div>
                    <textarea
                        rows={3}
                        maxLength={240}
                        value={formDesc}
                        onChange={(e) => setFormDesc(e.target.value)}
                        placeholder="站点简介（支持完整展示）"
                        className="w-full px-3 py-2 rounded-xl bg-canvas text-ink border border-hairline focus:outline-none focus:border-theme/55 text-xs resize-none placeholder:text-ink-muted/65"
                    />
                </div>

                <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                        <label className="text-ink-muted">头像图标 URL (必填，提交自动转存 R2)</label>
                        {formAvatar.trim() ? (
                            isR2MediaPath(formAvatar) ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 whitespace-nowrap shrink-0">
                                    <i className="ri-shield-check-line text-xs" aria-hidden="true" />
                                    <span>R2 已托管</span>
                                </span>
                            ) : isAdmin ? (
                                <button
                                    type="button"
                                    onClick={() => runQuickMirrorToR2(formAvatar, (nextUrl) => setFormAvatar(nextUrl), setIsMirroringAvatar)}
                                    disabled={isMirroringAvatar}
                                    className="inline-flex items-center gap-1 rounded-lg bg-theme/10 hover:bg-theme/20 px-2 py-0.5 text-xs font-medium text-theme transition cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                                >
                                    <i className={`text-xs ${isMirroringAvatar ? "ri-loader-4-line animate-spin" : "ri-upload-cloud-2-line"}`} aria-hidden="true" />
                                    <span>{isMirroringAvatar ? "转存中..." : "立即转存 R2"}</span>
                                </button>
                            ) : null
                        ) : null}
                    </div>
                    <div className="flex items-center gap-2 min-w-0">
                        <input
                            type="text"
                            inputMode="url"
                            required
                            value={formAvatar}
                            onChange={(e) => setFormAvatar(e.target.value)}
                            placeholder="https://example.com/avatar.png 或 /api/blob/avatars/..."
                            className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-canvas text-ink border border-hairline focus:outline-none focus:border-theme/55 text-xs placeholder:text-ink-muted/65"
                        />
                        {formAvatar ? (
                            <ImageWithFallback
                                src={formAvatar}
                                alt="预览"
                                surfaceTone="light-badge"
                                className="w-8 h-8 rounded-lg object-cover border border-hairline shrink-0"
                            />
                        ) : null}
                    </div>
                    {nsAvatarUrl && siteFaviconUrl ? (
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 mt-2 text-xs text-ink-muted">
                            <span className="whitespace-nowrap shrink-0">展示模式:</span>
                            <label className="inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0">
                                <input
                                    type="radio"
                                    name="avatar_mode"
                                    checked={iconChoice === "dual"}
                                    onChange={() => handleIconChoiceChange("dual")}
                                />
                                <span>子母双图融合</span>
                            </label>
                            <label className="inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0">
                                <input
                                    type="radio"
                                    name="avatar_mode"
                                    checked={iconChoice === "site"}
                                    onChange={() => handleIconChoiceChange("site")}
                                />
                                <span>仅站点Logo</span>
                            </label>
                            <label className="inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0">
                                <input
                                    type="radio"
                                    name="avatar_mode"
                                    checked={iconChoice === "ns"}
                                    onChange={() => handleIconChoiceChange("ns")}
                                />
                                <span>仅坛友头像</span>
                            </label>
                        </div>
                    ) : null}
                </div>

                <div className="pt-3 border-t border-hairline flex items-center justify-end gap-2">
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-4 py-2 rounded-xl bg-canvas border border-hairline text-ink-muted hover:text-ink hover:bg-surface transition cursor-pointer whitespace-nowrap shrink-0"
                    >
                        取消
                    </button>
                    <button
                        type="submit"
                        disabled={isSubmitting}
                        className="px-5 py-2 rounded-xl bg-theme text-white font-medium hover:opacity-90 transition shadow-sm cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                        {isSubmitting ? "正在提交..." : isAdmin ? "立即收录" : "提交申请"}
                    </button>
                </div>
            </form>
        </Modal>
    );
}

/**
 * Modal for editing an existing friend link, NodeSeek metrics, audit status, and sort weight.
 */
export function EditFriendModal({
    friend,
    categories = DEFAULT_FRIEND_CATEGORIES,
    onClose,
    onError,
    onSuccess,
}: {
    friend: FriendItem;
    categories?: string[];
    onClose: () => void;
    onError?: (msg: string) => void;
    onSuccess: () => void;
}) {
    const parsed = parseFriendCategory(friend.desc, friend.url, friend.name, friend.avatar);
    const [name, setName] = useState(friend.name);
    const [desc, setDesc] = useState(parsed.cleanDesc);
    const [avatar, setAvatar] = useState(() => sanitizeAvatarUrl(friend.avatar));
    const [url, setUrl] = useState(friend.url);
    const [category, setCategory] = useState(() => normalizeCategory(parsed.category || "博客"));
    const [spaceUrl, setSpaceUrl] = useState(parsed.spaceUrl || "");
    const nsData = parsed.nsData;
    const [nsRank, setNsRank] = useState<number | string>(parsed.nsData?.rank ?? "");
    const [nsCoin, setNsCoin] = useState<number | string>(parsed.nsData?.coin ?? "");
    const [nsDays, setNsDays] = useState<number | string>(parsed.nsData?.days ?? "");
    const [sortOrder, setSortOrder] = useState(friend.sort_order || 0);
    const [accepted, setAccepted] = useState(friend.accepted);
    const [isSaving, setIsSaving] = useState(false);
    const [isSniffing, setIsSniffing] = useState(false);
    const [isRefiningDesc, setIsRefiningDesc] = useState(false);
    const [isMirroringAvatar, setIsMirroringAvatar] = useState(false);
    const [refineAttempt, setRefineAttempt] = useState(0);

    const refineAttemptRef = useRef(0);
    const focusCleanupRef = useRef<(() => void) | null>(null);

    useEffect(() => {
        return () => {
            if (focusCleanupRef.current) {
                focusCleanupRef.current();
                focusCleanupRef.current = null;
            }
        };
    }, []);

    const categoryOptions = categories.includes(category) ? categories : [category, ...categories];

    const handleSniffUrl = () => {
        void runSiteSniff(
            url,
            (data) => {
                if (data.name && !name.trim()) setName(data.name);
                if (data.desc && (!desc.trim() || desc.trim() === "个人技术生活随想")) {
                    setDesc(data.desc);
                    refineAttemptRef.current = 0;
                    setRefineAttempt(0);
                }
                if (data.avatar && !avatar.trim()) setAvatar(data.avatar);
                if (data.category) setCategory(normalizeCategory(data.category));
            },
            setIsSniffing,
        );
    };

    const handleRefineDesc = () => {
        void runAiRefineDesc({
            url,
            title: name,
            currentDesc: desc,
            attemptRef: refineAttemptRef,
            setAttempt: setRefineAttempt,
            nsData: parsed.nsData,
            category,
            setBusy: setIsRefiningDesc,
            onApply: (nextDesc) => setDesc(nextDesc),
        });
    };

    const applyParsedNodeSeek = (p: { rank?: number; coin?: number; days?: number; name?: string }) => {
        if (p.rank !== undefined) setNsRank(p.rank);
        if (p.coin !== undefined) setNsCoin(p.coin);
        if (p.days !== undefined) setNsDays(p.days);
        if (p.name && (!name || name.includes("NodeSeek#") || name.startsWith("UID:"))) {
            setName(p.name);
        }
    };

    const handleAutoSyncNodeSeek = async () => {
        const editUid =
            extractNodeSeekUid(spaceUrl) ||
            extractNodeSeekUid(friend.url) ||
            extractNodeSeekUid(name) ||
            "";
        const clipParsed = await readNodeSeekFromClipboard();
        if (clipParsed) {
            applyParsedNodeSeek(clipParsed);
            emitToast("已从剪贴板导入 NodeSeek 资产", "success");
            return;
        }
        if (editUid) {
            if (focusCleanupRef.current) focusCleanupRef.current();
            focusCleanupRef.current = await openNodeSeekInfoAndListenForCopy(editUid, (p) => {
                applyParsedNodeSeek(p);
                emitToast("已同步 NodeSeek 资产", "success");
            });
        } else {
            emitToast("未识别到 NodeSeek UID，请先填写空间地址", "info");
        }
    };

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsSaving(true);
        try {
            const hasNsData =
                nsRank !== "" || nsCoin !== "" || nsDays !== "" || (spaceUrl && spaceUrl.includes("nodeseek"));
            const finalNsData = hasNsData
                ? {
                    name: nsData?.name || name,
                    member_name: nsData?.member_name || name,
                    rank: nsRank !== "" ? Number(nsRank) : (nsData?.rank ?? 1),
                    coin: nsCoin !== "" ? Number(nsCoin) : (nsData?.coin ?? 0),
                    days: nsDays !== "" ? Number(nsDays) : (nsData?.days ?? 1),
                    posts: nsData?.posts ?? 0,
                    comments: nsData?.comments ?? 0,
                    bio: nsData?.bio ?? "",
                }
                : undefined;

            const formattedDesc = formatFriendDesc(category, desc, {
                spaceUrl,
                nsData: finalNsData,
                avatarMode: parsed.avatarMode,
                nsAvatar: parsed.nsAvatar,
                siteAvatar: parsed.siteAvatar,
            });

            const res = await client.friend.update(friend.id, {
                name: name.trim(),
                desc: formattedDesc,
                avatar: sanitizeAvatarUrl(avatar.trim()),
                url: url.trim(),
                accepted,
                sort_order: sortOrder,
            });
            if (res.error) {
                throw new Error(typeof res.error.value === "string" ? res.error.value : "保存失败，请检查输入或稍后重试");
            }
            onSuccess();
        } catch (err: any) {
            console.error("Save friend failed:", err);
            const msg = err?.message || "保存友链失败，请重试";
            emitToast(msg, "error");
            if (onError) onError(msg);
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <Modal
            isOpen={true}
            onRequestClose={onClose}
            contentLabel={`编辑友链: ${friend.name}`}
            panelClassName="overflow-visible p-4 sm:p-7 max-w-[94vw] sm:max-w-lg w-full bg-surface/95 backdrop-blur-xl border border-hairline rounded-2xl shadow-2xl text-ink"
        >
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-hairline">
                <h3 className="text-base font-bold text-ink">{`编辑友链: ${friend.name}`}</h3>
                <button
                    type="button"
                    onClick={onClose}
                    className="text-ink-muted hover:text-ink cursor-pointer"
                    aria-label="关闭编辑友链弹窗"
                >
                    <i className="ri-close-line text-lg" />
                </button>
            </div>
            <form onSubmit={handleSave} className="space-y-4 text-xs font-sans">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                        <label className="block text-ink-muted mb-1">站点名称</label>
                        <input
                            type="text"
                            required
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl bg-canvas text-ink border border-hairline focus:outline-none focus:border-theme/55 text-xs"
                        />
                    </div>
                    <div>
                        <label className="block text-ink-muted mb-1">分类</label>
                        <select
                            value={category}
                            onChange={(e) => setCategory(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl bg-canvas text-ink border border-hairline focus:outline-none focus:border-theme/55 text-xs"
                        >
                            {categoryOptions.map((cat) => (
                                <option key={cat} value={cat}>{cat}</option>
                            ))}
                        </select>
                    </div>
                </div>

                <div>
                    <label className="block text-ink-muted mb-1">站点链接</label>
                    <div className="flex items-center gap-2 min-w-0">
                        <input
                            type="url"
                            required
                            value={url}
                            onChange={(e) => {
                                setUrl(e.target.value);
                                refineAttemptRef.current = 0;
                                setRefineAttempt(0);
                            }}
                            className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-canvas text-ink border border-hairline focus:outline-none focus:border-theme/55 text-xs"
                        />
                        <button
                            type="button"
                            onClick={handleSniffUrl}
                            disabled={isSniffing || !url}
                            className="px-3 py-2 rounded-xl bg-theme/10 hover:bg-theme/20 text-theme font-medium whitespace-nowrap shrink-0 transition cursor-pointer disabled:opacity-50"
                        >
                            {isSniffing ? "嗅探中..." : "自动嗅探"}
                        </button>
                    </div>
                </div>

                <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                        <label className="text-ink-muted">头像链接（保存外链时自动转存 R2）</label>
                        {avatar.trim() ? (
                            isR2MediaPath(avatar) ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 whitespace-nowrap shrink-0">
                                    <i className="ri-shield-check-line text-xs" aria-hidden="true" />
                                    <span>R2 已托管</span>
                                </span>
                            ) : (
                                <button
                                    type="button"
                                    onClick={() => runQuickMirrorToR2(avatar, (nextUrl) => setAvatar(nextUrl), setIsMirroringAvatar)}
                                    disabled={isMirroringAvatar}
                                    className="inline-flex items-center gap-1 rounded-lg bg-theme/10 hover:bg-theme/20 px-2 py-0.5 text-xs font-medium text-theme transition cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                                >
                                    <i className={`text-xs ${isMirroringAvatar ? "ri-loader-4-line animate-spin" : "ri-upload-cloud-2-line"}`} aria-hidden="true" />
                                    <span>{isMirroringAvatar ? "转存中..." : "立即转存 R2"}</span>
                                </button>
                            )
                        ) : null}
                    </div>
                    <div className="flex items-center gap-2 min-w-0">
                        <input
                            type="text"
                            inputMode="url"
                            required
                            value={avatar}
                            onChange={(e) => setAvatar(e.target.value)}
                            className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-canvas text-ink border border-hairline focus:outline-none focus:border-theme/55 text-xs"
                        />
                        {avatar.trim() ? (
                            <ImageWithFallback
                                src={sanitizeAvatarUrl(avatar)}
                                alt="头像预览"
                                fallbackText={name}
                                surfaceTone="light-badge"
                                className="w-8 h-8 rounded-lg object-cover border border-hairline shrink-0"
                            />
                        ) : null}
                    </div>
                </div>

                <div>
                    <label className="block text-ink-muted mb-1">空间地址或论坛直达 (选填)</label>
                    <input
                        type="text"
                        value={spaceUrl}
                        onChange={(e) => setSpaceUrl(e.target.value)}
                        placeholder="https://www.nodeseek.com/space/UID"
                        className="w-full px-3 py-2 rounded-xl bg-canvas text-ink border border-hairline focus:outline-none focus:border-theme/55 text-xs font-mono placeholder:text-ink-muted/65"
                    />
                </div>

                <div className="p-3 rounded-2xl border border-purple-500/20 bg-purple-500/5 dark:bg-purple-950/20 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-xs text-purple-700 dark:text-purple-300 inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                            <i className="ri-medal-line text-sm shrink-0" />
                            <span>NodeSeek 坛友勋章资产 (实时联动)</span>
                        </span>
                        <button
                            type="button"
                            onClick={handleAutoSyncNodeSeek}
                            className="text-xs text-purple-600 dark:text-purple-400 hover:underline inline-flex items-center gap-0.5 cursor-pointer font-medium whitespace-nowrap shrink-0"
                        >
                            <i className="ri-refresh-line text-xs shrink-0" />
                            <span>自动读取/同步</span>
                        </button>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                        <div>
                            <label className="block text-[13px] text-ink-muted mb-0.5 whitespace-nowrap">等级 (Lv)</label>
                            <input
                                type="number"
                                value={nsRank}
                                onChange={(e) => setNsRank(e.target.value)}
                                placeholder="如: 6"
                                className="w-full px-2.5 py-1.5 rounded-xl bg-surface text-ink border border-hairline focus:outline-none focus:border-theme/55 text-xs font-mono font-bold"
                            />
                        </div>
                        <div>
                            <label className="flex items-center gap-1 text-[13px] text-ink-muted mb-0.5 whitespace-nowrap">
                                <DrumstickIcon className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                                <span>鸡腿数</span>
                            </label>
                            <input
                                type="number"
                                value={nsCoin}
                                onChange={(e) => setNsCoin(e.target.value)}
                                placeholder="如: 11575"
                                className="w-full px-2.5 py-1.5 rounded-xl bg-surface text-ink border border-hairline focus:outline-none focus:border-theme/55 text-xs font-mono font-bold"
                            />
                        </div>
                        <div>
                            <label className="flex items-center gap-1 text-[13px] text-ink-muted mb-0.5 whitespace-nowrap">
                                <i className="ri-time-line text-sky-500 text-xs shrink-0" />
                                <span>加入天数</span>
                            </label>
                            <input
                                type="number"
                                value={nsDays}
                                onChange={(e) => setNsDays(e.target.value)}
                                placeholder="如: 640"
                                className="w-full px-2.5 py-1.5 rounded-xl bg-surface text-ink border border-hairline focus:outline-none focus:border-theme/55 text-xs font-mono font-bold"
                            />
                        </div>
                    </div>
                </div>

                <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                        <label className="text-ink-muted">站点简介（支持完整展示）</label>
                        <button
                            type="button"
                            onClick={handleRefineDesc}
                            disabled={isRefiningDesc}
                            className="text-xs text-theme hover:underline inline-flex items-center gap-0.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                        >
                            <i className="ri-magic-line text-xs shrink-0" />
                            <span>{isRefiningDesc ? "提炼中..." : refineAttempt > 0 ? "AI 重新提炼" : "AI 智能精炼"}</span>
                        </button>
                    </div>
                    <textarea
                        rows={3}
                        maxLength={240}
                        value={desc}
                        onChange={(e) => setDesc(e.target.value)}
                        placeholder="站点简介（支持完整展示）"
                        className="w-full px-3 py-2 rounded-xl bg-canvas text-ink border border-hairline text-xs resize-none focus:outline-none focus:border-theme/55 placeholder:text-ink-muted/65"
                    />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                        <label className="block text-ink-muted mb-1">审核状态</label>
                        <select
                            value={accepted}
                            onChange={(e) => setAccepted(Number(e.target.value))}
                            className="w-full px-3 py-2 rounded-xl bg-canvas text-ink border border-hairline focus:outline-none focus:border-theme/55 text-xs"
                        >
                            <option value={1}>已通过</option>
                            <option value={0}>待审核</option>
                            <option value={-1}>已拒绝</option>
                        </select>
                    </div>
                    <div>
                        <label className="block text-ink-muted mb-1">排序序号 (数字越小越靠前，0 为默认)</label>
                        <input
                            type="number"
                            value={sortOrder}
                            onChange={(e) => setSortOrder(Number(e.target.value))}
                            className="w-full px-3 py-2 rounded-xl bg-canvas text-ink border border-hairline focus:outline-none focus:border-theme/55 text-xs font-mono"
                        />
                    </div>
                </div>

                <div className="pt-3 border-t border-hairline flex items-center justify-end gap-2">
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-4 py-2 rounded-xl bg-canvas border border-hairline text-ink-muted hover:text-ink hover:bg-surface transition cursor-pointer whitespace-nowrap shrink-0"
                    >
                        取消
                    </button>
                    <button
                        type="submit"
                        disabled={isSaving}
                        className="px-5 py-2 rounded-xl bg-theme text-white font-medium hover:opacity-90 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                    >
                        {isSaving ? "正在保存..." : "保存修改"}
                    </button>
                </div>
            </form>
        </Modal>
    );
}

export interface CategoryRenameRule {
    from: string;
    to: string;
}

export interface OrphanedCategoryItem {
    name: string;
    count: number;
}

interface CategoryDraftRow {
    uid: number;
    originalName: string | null;
    name: string;
}

/**
 * Modal for managing custom directory categories (create, rename, reorder, delete, and orphan migration).
 */
export function ManageCategoriesModal({
    isOpen,
    onClose,
    currentCategories,
    orphanedCategories = [],
    onSave,
    onMigrateOrphans,
}: {
    isOpen: boolean;
    onClose: () => void;
    currentCategories: string[];
    orphanedCategories?: OrphanedCategoryItem[];
    onSave: (categories: string[], renames: CategoryRenameRule[]) => Promise<boolean | void>;
    onMigrateOrphans?: (renames: CategoryRenameRule[]) => Promise<boolean | void>;
}) {
    const nextUidRef = useRef(1);
    const buildRows = (list: string[]): CategoryDraftRow[] =>
        list.map((name) => ({
            uid: nextUidRef.current++,
            originalName: name,
            name,
        }));

    const [rows, setRows] = useState<CategoryDraftRow[]>(() => buildRows(currentCategories));
    const [newCatName, setNewCatName] = useState("");
    const [isSaving, setIsSaving] = useState(false);
    const [orphanTarget, setOrphanTarget] = useState<string>(currentCategories[0] || "博客");
    const [isMigratingOrphan, setIsMigratingOrphan] = useState<string | null>(null);

    useEffect(() => {
        if (!isOpen) return;
        setRows(buildRows(currentCategories));
        setOrphanTarget((prev) =>
            currentCategories.includes(prev) ? prev : currentCategories[0] || "博客",
        );
    }, [isOpen, currentCategories]);

    const handleAdd = () => {
        const trimmed = newCatName.trim();
        if (!trimmed || trimmed === "全部") return;
        if (rows.some((r) => r.name.trim() === trimmed)) return;
        setRows((prev) => [...prev, { uid: nextUidRef.current++, originalName: null, name: trimmed }]);
        setNewCatName("");
    };

    const handleMove = (index: number, direction: "up" | "down") => {
        const targetIndex = direction === "up" ? index - 1 : index + 1;
        if (targetIndex < 0 || targetIndex >= rows.length) return;
        const copy = [...rows];
        const [moved] = copy.splice(index, 1);
        copy.splice(targetIndex, 0, moved);
        setRows(copy);
    };

    const handleDelete = (uid: number) => {
        if (rows.length <= 1) return;
        setRows(rows.filter((r) => r.uid !== uid));
    };

    const handleRename = (uid: number, newName: string) => {
        setRows((prev) => prev.map((r) => (r.uid === uid ? { ...r, name: newName } : r)));
    };

    const computeCleanAndRenames = (): { cleaned: string[]; renames: CategoryRenameRule[] } => {
        const cleaned: string[] = [];
        const seen = new Set<string>();
        const renames: CategoryRenameRule[] = [];

        for (const row of rows) {
            const trimmed = row.name.trim();
            if (!trimmed || trimmed === "全部") continue;
            if (!seen.has(trimmed)) {
                seen.add(trimmed);
                cleaned.push(trimmed);
            }
            if (row.originalName && row.originalName !== trimmed) {
                renames.push({ from: row.originalName, to: trimmed });
            }
        }
        return { cleaned, renames };
    };

    const pendingRenames = computeCleanAndRenames().renames;

    const handleConfirmSave = async () => {
        const { cleaned, renames } = computeCleanAndRenames();
        if (cleaned.length === 0) {
            emitToast("请至少保留一个有效分类", "info");
            return;
        }
        setIsSaving(true);
        try {
            const result = await onSave(cleaned, renames);
            if (result !== false) {
                onClose();
            }
        } catch (err: unknown) {
            console.error("Save categories failed:", err);
            emitToast(err instanceof Error ? err.message : "保存分类失败", "error");
        } finally {
            setIsSaving(false);
        }
    };

    const handleSingleOrphanMigrate = async (fromName: string) => {
        if (!onMigrateOrphans || !orphanTarget || orphanTarget === fromName) return;
        setIsMigratingOrphan(fromName);
        try {
            await onMigrateOrphans([{ from: fromName, to: orphanTarget }]);
        } finally {
            setIsMigratingOrphan(null);
        }
    };

    if (!isOpen) return null;

    const targetOptions = rows
        .map((r) => r.name.trim())
        .filter((n, idx, arr) => Boolean(n) && n !== "全部" && arr.indexOf(n) === idx);

    return (
        <Modal
            isOpen={isOpen}
            onRequestClose={onClose}
            contentLabel="星廊分类管理"
            panelClassName="p-5 max-w-[94vw] sm:max-w-md w-full bg-surface/95 backdrop-blur-xl border border-hairline rounded-2xl shadow-2xl text-ink space-y-4"
        >
            <div className="flex items-center justify-between pb-2 border-b border-hairline">
                <div className="flex items-center gap-1.5 font-bold text-sm text-ink">
                    <i className="ri-folder-settings-line text-theme" />
                    <span>星廊分类自定义管理</span>
                </div>
                <button
                    type="button"
                    onClick={onClose}
                    className="p-1 rounded text-ink-muted hover:text-ink cursor-pointer"
                    aria-label="关闭分类管理弹窗"
                >
                    <i className="ri-close-line text-lg" />
                </button>
            </div>

            <p className="text-xs text-ink-muted">
                可自由新建、重命名、上下排序或删除分类；重命名后原分组内的星邻站点会自动同步迁移。
            </p>

            <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                {rows.map((row, idx) => (
                    <div key={row.uid} className="flex items-center gap-2 p-1.5 rounded-xl bg-canvas border border-hairline">
                        <input
                            type="text"
                            value={row.name}
                            onChange={(e) => handleRename(row.uid, e.target.value)}
                            aria-label={`分类名称 ${row.originalName || idx + 1}`}
                            className="flex-1 px-2.5 py-1 text-xs rounded-lg bg-surface text-ink border border-hairline outline-none focus:border-theme font-medium"
                        />
                        <button
                            type="button"
                            onClick={() => handleMove(idx, "up")}
                            disabled={idx === 0}
                            className="p-1 rounded text-ink-muted hover:text-theme disabled:opacity-30 cursor-pointer"
                            title="上移"
                            aria-label={`上移分类 ${row.name}`}
                        >
                            <i className="ri-arrow-up-line text-xs" />
                        </button>
                        <button
                            type="button"
                            onClick={() => handleMove(idx, "down")}
                            disabled={idx === rows.length - 1}
                            className="p-1 rounded text-ink-muted hover:text-theme disabled:opacity-30 cursor-pointer"
                            title="下移"
                            aria-label={`下移分类 ${row.name}`}
                        >
                            <i className="ri-arrow-down-line text-xs" />
                        </button>
                        <button
                            type="button"
                            onClick={() => handleDelete(row.uid)}
                            disabled={rows.length <= 1}
                            className="p-1 rounded text-ink-muted hover:text-rose-500 disabled:opacity-30 cursor-pointer"
                            title="删除分类"
                            aria-label={`删除分类 ${row.name}`}
                        >
                            <i className="ri-delete-bin-line text-xs" />
                        </button>
                    </div>
                ))}
            </div>

            {pendingRenames.length > 0 ? (
                <div className="rounded-xl border border-theme/30 bg-theme/10 px-3 py-2 text-xs text-theme">
                    保存生效后将自动迁移原有站点：
                    {pendingRenames.map((r) => `「${r.from}」→「${r.to}」`).join("、")}
                </div>
            ) : null}

            {orphanedCategories.length > 0 && onMigrateOrphans && targetOptions.length > 0 ? (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-amber-700 dark:text-amber-300">
                            发现未在当前分组列表中的历史分组
                        </span>
                        <select
                            value={targetOptions.includes(orphanTarget) ? orphanTarget : targetOptions[0]}
                            onChange={(e) => setOrphanTarget(e.target.value)}
                            aria-label="选择历史分组迁入目标"
                            className="h-7 rounded-lg border border-hairline bg-surface px-2 text-xs text-ink outline-none focus:border-theme cursor-pointer"
                        >
                            {targetOptions.map((opt) => (
                                <option key={opt} value={opt}>
                                    迁入：{opt}
                                </option>
                            ))}
                        </select>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                        {orphanedCategories.map((orphan) => (
                            <button
                                key={orphan.name}
                                type="button"
                                disabled={isMigratingOrphan === orphan.name}
                                onClick={() => void handleSingleOrphanMigrate(orphan.name)}
                                className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-surface px-2.5 py-1 text-xs font-medium text-ink hover:border-theme hover:text-theme transition cursor-pointer disabled:opacity-50"
                            >
                                <span>
                                    {orphan.name} ({orphan.count})
                                </span>
                                <span className="text-theme font-semibold">
                                    {isMigratingOrphan === orphan.name ? "迁移中..." : "一键归并"}
                                </span>
                            </button>
                        ))}
                    </div>
                </div>
            ) : null}

            <div className="flex items-center gap-2 pt-1 border-t border-hairline min-w-0">
                <input
                    type="text"
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), handleAdd())}
                    placeholder="输入新分类名称 (如：设计灵感、二次元)..."
                    className="flex-1 min-w-0 px-3 py-1.5 rounded-xl bg-canvas text-ink border border-hairline text-xs outline-none focus:border-theme placeholder:text-ink-muted/65"
                />
                <button
                    type="button"
                    onClick={handleAdd}
                    disabled={!newCatName.trim()}
                    className="px-3 py-1.5 rounded-xl bg-theme/10 hover:bg-theme/20 text-theme text-xs font-bold disabled:opacity-40 transition whitespace-nowrap shrink-0 cursor-pointer"
                >
                    + 新增
                </button>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-hairline text-xs">
                <button
                    type="button"
                    onClick={onClose}
                    className="px-3.5 py-1.5 rounded-xl text-ink-muted hover:text-ink hover:bg-canvas cursor-pointer whitespace-nowrap shrink-0"
                >
                    取消
                </button>
                <button
                    type="button"
                    onClick={handleConfirmSave}
                    disabled={isSaving}
                    className="px-4 py-1.5 rounded-xl bg-theme text-white font-bold shadow-sm hover:bg-theme-hover active:scale-95 disabled:opacity-50 transition cursor-pointer whitespace-nowrap shrink-0"
                >
                    {isSaving ? "保存中..." : "保存生效"}
                </button>
            </div>
        </Modal>
    );
}
