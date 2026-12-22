import i18n from 'i18next';
import _ from 'lodash';
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Helmet } from "react-helmet";
import { useTranslation } from "react-i18next";
import { useSearch } from "wouter";
import Loading from 'react-loading';
import { ShowAlertType, useAlert } from '../components/dialog';
import { Checkbox, Input } from "../components/input";
import { DateTimeInput, FlatPanel, Modal } from "@rin/ui";
import { client } from "../app/runtime";
import { Cache } from '../utils/cache';
import { useSiteConfig } from "../hooks/useSiteConfig";
import { siteName } from "../utils/constants";
import { renderMermaidElements } from "../utils/render-mermaid";
import { MarkdownEditor } from '../components/markdown_editor';
import { Markdown } from "../components/markdown";
import { WritingAICopilotDrawer } from "../components/writing-ai-copilot-drawer";
import { emitToast } from "../utils/toast";

const EDITOR_HEIGHT_STORAGE_KEY = "rin_editor_height_preset";
const EDITOR_WIDTH_STORAGE_KEY = "rin_editor_width_mode";

const HEIGHT_STEPS = [
  { key: "xs", label: "迷你", css: "300px" },
  { key: "sm", label: "矮", css: "420px" },
  { key: "md", label: "标准", css: "560px" },
  { key: "lg", label: "高", css: "720px" },
  { key: "xl", label: "超高", css: "920px" },
] as const;

type HeightStepKey = (typeof HEIGHT_STEPS)[number]["key"];
type HeightPresetKey = "auto" | HeightStepKey;

const WIDTH_MODES = [
  { key: "narrow", label: "专注", maxClass: "max-w-3xl" },
  { key: "medium", label: "标准", maxClass: "max-w-5xl" },
  { key: "wide", label: "宽屏", maxClass: "max-w-[1440px]" },
  { key: "full", label: "全屏", maxClass: "max-w-none" },
] as const;

type WidthModeKey = (typeof WIDTH_MODES)[number]["key"];

function isHeightStepKey(val: string | null): val is HeightStepKey {
  return HEIGHT_STEPS.some((s) => s.key === val);
}

function isHeightPresetKey(val: string | null): val is HeightPresetKey {
  return val === "auto" || isHeightStepKey(val);
}

function isWidthModeKey(val: string | null): val is WidthModeKey {
  return WIDTH_MODES.some((m) => m.key === val);
}

function getFileIcon(key: string, contentType?: string) {
  const ext = key.split(".").pop()?.toLowerCase() || "";
  if (["zip", "rar", "7z", "tar", "gz"].includes(ext)) return "ri-file-zip-line text-amber-500";
  if (["pdf"].includes(ext)) return "ri-file-pdf-line text-rose-500";
  if (["mp3", "flac", "wav", "m4a", "ogg"].includes(ext)) return "ri-music-2-line text-pink-500";
  if (["mp4", "mkv", "mov", "webm"].includes(ext)) return "ri-film-line text-violet-500";
  if (["doc", "docx", "txt", "md"].includes(ext)) return "ri-file-text-line text-blue-500";
  if (["exe", "bin", "apk", "dmg", "iso"].includes(ext)) return "ri-cpu-line text-emerald-500";
  if (["jpg", "jpeg", "png", "gif", "webp", "svg"].includes(ext) || contentType?.startsWith("image/")) return "ri-image-2-line text-theme";
  return "ri-file-3-line text-ink-muted";
}

function formatFileSize(bytes?: number) {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

async function publish({
  title,
  alias,
  listed,
  content,
  summary,
  tags,
  draft,
  createdAt,
  onCompleted,
  onSuccess,
  showAlert
}: {
  title: string;
  listed: boolean;
  content: string;
  summary: string;
  tags: string[];
  draft: boolean;
  alias?: string;
  createdAt?: Date;
  onCompleted?: () => void;
  onSuccess?: () => void;
  showAlert: ShowAlertType;
}) {
  const t = i18n.t;
  const { data, error } = await client.feed.create({
    title,
    alias,
    content,
    summary,
    tags,
    listed,
    draft,
    createdAt: createdAt?.toISOString(),
  });
  if (onCompleted) {
    onCompleted();
  }
  if (error) {
    showAlert(error.value as string);
  }
  if (data) {
    Cache.with().clear();
    emitToast(t("publish.success"), "success");
    onSuccess?.();
    setTimeout(() => {
      window.location.href = "/feed/" + data.insertedId;
    }, 600);
  }
}

async function update({
  id,
  title,
  alias,
  content,
  summary,
  tags,
  listed,
  draft,
  createdAt,
  onCompleted,
  onSuccess,
  showAlert
}: {
  id: number;
  listed: boolean;
  title?: string;
  alias?: string;
  content?: string;
  summary?: string;
  tags?: string[];
  draft?: boolean;
  createdAt?: Date;
  onCompleted?: () => void;
  onSuccess?: () => void;
  showAlert: ShowAlertType;
}) {
  const t = i18n.t;
  const { error } = await client.feed.update(id, {
    title,
    alias,
    content,
    summary,
    tags,
    listed,
    draft,
    createdAt: createdAt?.toISOString(),
  });
  if (onCompleted) {
    onCompleted();
  }
  if (error) {
    showAlert(error.value as string);
  } else {
    Cache.with(id).clear();
    emitToast(t("update.success"), "success");
    onSuccess?.();
    setTimeout(() => {
      window.location.href = "/feed/" + id;
    }, 600);
  }
}

export function WritingPage({ id: propId }: { id?: number }) {
  const { t } = useTranslation();
  const siteConfig = useSiteConfig();
  const searchString = useSearch();

  const id = useMemo(() => {
    if (typeof propId === "number" && propId > 0) return propId;
    try {
      const sp = new URLSearchParams(searchString);
      const qId = sp.get("id");
      if (qId && /^\d+$/.test(qId)) {
        const num = parseInt(qId, 10);
        if (num > 0) return num;
      }
    } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
    return undefined;
  }, [propId, searchString]);

  const cache = Cache.with(id);
  const [title, setTitle] = cache.useCache("title", "");
  const [summary, setSummary] = cache.useCache("summary", "");
  const [tags, setTags] = cache.useCache("tags", "");
  const [alias, setAlias] = cache.useCache("alias", "");
  const [draft, setDraft] = useState(false);
  const [listed, setListed] = useState(true);
  const [content, setContent] = cache.useCache("content", "");
  const [createdAt, setCreatedAt] = useState<Date | undefined>(new Date());
  const [publishing, setPublishing] = useState(false);
  const [publishSuccess, setPublishSuccess] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [appliedSummary, setAppliedSummary] = useState(false);
  const [copiedBody, setCopiedBody] = useState(false);
  const feedbackTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [pipelineStages, setPipelineStages] = useState<string[]>([]);
  const [autoRunOnPublish, setAutoRunOnPublish] = useState(false);
  const [runningPipeline, setRunningPipeline] = useState(false);
  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const [pipelinePreviewData, setPipelinePreviewData] = useState<{ result: string; summary?: string } | null>(null);
  const [isMetaExpanded, setIsMetaExpanded] = useState(false);
  const [isPipelineExpanded, setIsPipelineExpanded] = useState(false);
  const { showAlert, AlertUI } = useAlert();
  const [imagePickerOpen, setImagePickerOpen] = useState(false);
  const [mediaPickerTab, setMediaPickerTab] = useState<"images" | "files">("images");
  const [mediaSearchQuery, setMediaSearchQuery] = useState("");
  const [mediaFiles, setMediaFiles] = useState<any[]>([]);
  const [loadingMedia, setLoadingMedia] = useState(false);

  // Nodesek-style 5-step height preset + viewport auto-fit lock
  const [heightPreset, setHeightPreset] = useState<HeightPresetKey>(() => {
    try {
      const saved = localStorage.getItem(EDITOR_HEIGHT_STORAGE_KEY);
      if (isHeightPresetKey(saved)) return saved;
    } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
    return "auto";
  });
  const [lastManualStep, setLastManualStep] = useState<HeightStepKey>(() => {
    try {
      const saved = localStorage.getItem(EDITOR_HEIGHT_STORAGE_KEY);
      if (isHeightStepKey(saved)) return saved;
    } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
    return "md";
  });

  // Nodesek-style 4 canvas width modes
  const [widthMode, setWidthMode] = useState<WidthModeKey>(() => {
    try {
      const saved = localStorage.getItem(EDITOR_WIDTH_STORAGE_KEY);
      if (isWidthModeKey(saved)) return saved;
    } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
    return "wide";
  });

  const [initialEditorMode] = useState<'edit' | 'preview' | 'comparison'>(() => {
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      return "edit";
    }
    return "comparison";
  });

  const [presetsList] = useState<any[]>(() => {
    try {
      const saved = localStorage.getItem("rin_ai_prompt_presets");
      if (saved) return JSON.parse(saved);
    } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
    return [
      { id: "preset_tech_std", stage: "tech", name: "教程提炼", stageLabel: "提炼" },
      { id: "preset_format_std", stage: "format", name: "排版整理", stageLabel: "排版" },
      { id: "preset_summary_std", stage: "summary", name: "导读生成", stageLabel: "导读" },
      { id: "preset_custom_anime", stage: "custom", name: "随笔润色", stageLabel: "润色" },
    ];
  });

  const imageFiles = useMemo(() => {
    return mediaFiles.filter((file) => {
      const ext = file.key?.split(".").pop()?.toLowerCase() || "";
      const isImgExt = ["jpg", "jpeg", "png", "gif", "webp", "svg", "bmp", "ico", "avif"].includes(ext);
      return Boolean(file.contentType?.startsWith("image/") || isImgExt);
    });
  }, [mediaFiles]);

  const filteredImageFiles = useMemo(() => {
    if (!mediaSearchQuery.trim()) return imageFiles;
    const q = mediaSearchQuery.toLowerCase();
    return imageFiles.filter((file) => file.key?.toLowerCase().includes(q));
  }, [imageFiles, mediaSearchQuery]);

  const filteredAllFiles = useMemo(() => {
    if (!mediaSearchQuery.trim()) return mediaFiles;
    const q = mediaSearchQuery.toLowerCase();
    return mediaFiles.filter((file) => file.key?.toLowerCase().includes(q));
  }, [mediaFiles, mediaSearchQuery]);

  const scheduleFeedbackReset = useCallback((fn: () => void, ms = 2000) => {
    const timer = setTimeout(() => {
      feedbackTimersRef.current.delete(timer);
      fn();
    }, ms);
    feedbackTimersRef.current.add(timer);
  }, []);

  const debouncedUpdate = useCallback(
    _.debounce(() => {
      void renderMermaidElements();
    }, 100),
    []
  );

  useEffect(() => {
    const handleToggle = () => setCopilotOpen((p) => !p);
    window.addEventListener("toggle-ai-copilot", handleToggle);
    const timers = feedbackTimersRef.current;
    return () => {
      window.removeEventListener("toggle-ai-copilot", handleToggle);
      for (const timer of timers) clearTimeout(timer);
      timers.clear();
    };
  }, []);

  useEffect(() => {
    if (id) {
      client.feed.get(id).then(({ data }) => {
        if (data) {
          setTitle(data.title || "");
          if (Array.isArray(data.hashtags)) {
            setTags(data.hashtags.map(({ name }: { name: string }) => `#${name}`).join(" "));
          }
          setAlias((data as any).alias || "");
          setContent(data.content || "");
          setSummary((data as any).summary || "");
          setListed((data as any).listed === 1);
          setDraft((data as any).draft === 1);
          setCreatedAt(new Date(data.createdAt));
        }
      });
    }
  }, [id]);

  useEffect(() => {
    debouncedUpdate();
  }, [content, debouncedUpdate]);

  const updateHeightPreset = (next: HeightPresetKey) => {
    setHeightPreset(next);
    if (next !== "auto") {
      setLastManualStep(next);
    }
    try {
      localStorage.setItem(EDITOR_HEIGHT_STORAGE_KEY, next);
    } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
  };

  const stepEditorHeight = (direction: -1 | 1) => {
    const currentStepKey: HeightStepKey = heightPreset === "auto" ? lastManualStep : heightPreset;
    const currentIdx = HEIGHT_STEPS.findIndex((s) => s.key === currentStepKey);
    const nextIdx = Math.max(0, Math.min(HEIGHT_STEPS.length - 1, currentIdx + direction));
    updateHeightPreset(HEIGHT_STEPS[nextIdx].key);
  };

  const toggleAutoFitHeight = () => {
    if (heightPreset === "auto") {
      updateHeightPreset(lastManualStep);
    } else {
      updateHeightPreset("auto");
    }
  };

  const updateWidthMode = (next: WidthModeKey) => {
    setWidthMode(next);
    try {
      localStorage.setItem(EDITOR_WIDTH_STORAGE_KEY, next);
    } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
  };

  const resolvedEditorHeight = useMemo(() => {
    if (heightPreset === "auto") return "calc(100vh - 140px)";
    const found = HEIGHT_STEPS.find((s) => s.key === heightPreset);
    return found ? found.css : "560px";
  }, [heightPreset]);

  const currentHeightLabel = useMemo(() => {
    if (heightPreset === "auto") return "自适应";
    return HEIGHT_STEPS.find((s) => s.key === heightPreset)?.label ?? "标准";
  }, [heightPreset]);

  const currentStepIndex = useMemo(() => {
    if (heightPreset === "auto") return -1;
    return HEIGHT_STEPS.findIndex((s) => s.key === heightPreset);
  }, [heightPreset]);

  const canvasMaxWidthClass = useMemo(() => {
    return WIDTH_MODES.find((m) => m.key === widthMode)?.maxClass ?? "max-w-[1440px]";
  }, [widthMode]);

  const loadMediaLibrary = () => {
    setLoadingMedia(true);
    client.storage
      .listFiles()
      .then(({ data }) => {
        if (data?.files && Array.isArray(data.files)) {
          setMediaFiles(data.files);
        }
      })
      .finally(() => setLoadingMedia(false));
  };

  const insertImageToContent = (url: string, name?: string) => {
    const mdImg = `\n\n![${name || "图片"}](${url})\n\n`;
    setContent(content ? `${content}${mdImg}` : mdImg);
    setImagePickerOpen(false);
  };

  const insertFileLinkToContent = (url: string, name?: string, asDownloadCard = true) => {
    const fileName = name || url.split("/").pop() || "附件文件";
    const insertText = asDownloadCard
      ? `\n\n<a href="${url}" download="${fileName}">下载 ${fileName}</a>\n\n`
      : `\n\n[${fileName}](${url})\n\n`;
    setContent(content ? `${content}${insertText}` : insertText);
    setImagePickerOpen(false);
  };

  const togglePipelineStage = (stage: string) => {
    setPipelineStages((prev) =>
      prev.includes(stage) ? prev.filter((s) => s !== stage) : [...prev, stage]
    );
  };

  const handleRunPipeline = async () => {
    if (!content.trim()) {
      showAlert("请先在编辑器中输入需要梳理的文章内容");
      return;
    }
    if (pipelineStages.length === 0) {
      showAlert("请至少勾选一个需要执行的 AI 阶段流程");
      return;
    }

    setRunningPipeline(true);
    try {
      const { data, error } = await client.config.runAIPipeline({
        content,
        stages: pipelineStages,
      });
      if (data?.success && data.result) {
        setPipelinePreviewData({
          result: data.result,
          summary: data.summary,
        });
        setPreviewModalOpen(true);
      } else {
        showAlert(data?.error || String(error?.value || "AI 流水线处理失败"));
      }
    } catch (err: any) {
      showAlert(err.message || "AI 处理异常");
    } finally {
      setRunningPipeline(false);
    }
  };

  async function publishButton() {
    if (publishing) return;
    if (!title && id === undefined) {
      showAlert(t("title_empty"));
      return;
    }
    if (!content && id === undefined) {
      showAlert(t("content.empty"));
      return;
    }

    let finalContent = content;
    let finalSummary = summary;

    if (autoRunOnPublish && pipelineStages.length > 0) {
      setPublishing(true);
      try {
        const { data } = await client.config.runAIPipeline({
          content,
          stages: pipelineStages,
        });
        if (data?.success && data.result) {
          finalContent = data.result;
          setContent(data.result);
          if (data.summary && (!summary || summary.trim().length === 0)) {
            finalSummary = data.summary;
            setSummary(data.summary);
          }
        }
      } catch {
        // Fallback to original content if pipeline fails
      }
    }

    const tagsplit =
      tags
        .split("#")
        .filter((tag) => tag !== "")
        .map((tag) => tag.trim()) || [];

    setPublishing(true);
    setPublishSuccess(false);
    if (id !== undefined) {
      update({
        id,
        title,
        content: finalContent,
        summary: finalSummary,
        alias,
        tags: tagsplit,
        draft,
        listed,
        createdAt,
        onCompleted: () => setPublishing(false),
        onSuccess: () => setPublishSuccess(true),
        showAlert,
      });
    } else {
      publish({
        title,
        content: finalContent,
        summary: finalSummary,
        tags: tagsplit,
        draft,
        alias,
        listed,
        createdAt,
        onCompleted: () => setPublishing(false),
        onSuccess: () => setPublishSuccess(true),
        showAlert,
      });
    }
  }

  // Nodesek-style height + width controls embedded cleanly inside the editor toolbar
  const editorViewportControls = (
    <div className="flex items-center gap-1.5">
      {/* 5-step height stepper + auto-fit lock */}
      <div
        className="inline-flex items-center rounded-lg border border-hairline bg-canvas/70 p-0.5 text-[11px]"
        aria-label="编辑器高度档位"
      >
        <button
          type="button"
          onClick={() => stepEditorHeight(-1)}
          disabled={currentStepIndex === 0}
          aria-label="减小编辑器高度"
          title="降低高度档位"
          className="inline-flex h-6 w-6 items-center justify-center rounded-md text-ink-muted hover:bg-surface hover:text-ink disabled:opacity-35 transition cursor-pointer"
        >
          <i className="ri-subtract-line text-xs" aria-hidden="true" />
        </button>
        <span className="min-w-[44px] px-1.5 text-center font-mono text-[11px] font-medium text-ink select-none">
          {currentHeightLabel}
        </span>
        <button
          type="button"
          onClick={() => stepEditorHeight(1)}
          disabled={currentStepIndex === HEIGHT_STEPS.length - 1}
          aria-label="增大编辑器高度"
          title="提高高度档位"
          className="inline-flex h-6 w-6 items-center justify-center rounded-md text-ink-muted hover:bg-surface hover:text-ink disabled:opacity-35 transition cursor-pointer"
        >
          <i className="ri-add-line text-xs" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={toggleAutoFitHeight}
          aria-label={heightPreset === "auto" ? "取消视口自适应锁定" : "锁定视口自适应高度"}
          title={heightPreset === "auto" ? "已锁定视口自适应高度（点击切换固定档位）" : "切换为视口自适应高度"}
          className={`inline-flex h-6 w-6 items-center justify-center rounded-md transition cursor-pointer ${
            heightPreset === "auto"
              ? "bg-theme/15 text-theme"
              : "text-ink-muted hover:bg-surface hover:text-ink"
          }`}
        >
          <i className={heightPreset === "auto" ? "ri-pushpin-2-fill text-xs" : "ri-pushpin-2-line text-xs"} aria-hidden="true" />
        </button>
      </div>

      {/* 4 canvas width modes (desktop) */}
      <div
        className="hidden md:inline-flex items-center rounded-lg border border-hairline bg-canvas/70 p-0.5 text-[11px]"
        aria-label="画布宽度模式"
      >
        {WIDTH_MODES.map((mode) => {
          const active = widthMode === mode.key;
          return (
            <button
              key={mode.key}
              type="button"
              onClick={() => updateWidthMode(mode.key)}
              title={`画布宽度：${mode.label}`}
              className={`rounded-md px-2 py-0.5 font-medium transition cursor-pointer ${
                active
                  ? "bg-surface text-theme font-semibold shadow-sm"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              {mode.label}
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <>
      <Helmet>
        <title>{`${t('writing')} - ${siteConfig.name}`}</title>
        <meta property="og:site_name" content={siteName} />
        <meta property="og:title" content={t('writing')} />
        <meta property="og:image" content={siteConfig.avatar} />
        <meta property="og:type" content="article" />
        <meta property="og:url" content={document.URL} />
      </Helmet>

      <div className={`mx-auto w-full ${canvasMaxWidthClass} px-2 sm:px-4 pt-2 pb-20 flex flex-col gap-3 text-ink transition-[max-width] duration-200`}>
        {/* Unified Single macOS Studio Top Bar (h-12) */}
        <header className="sticky top-0 z-20 flex h-12 w-full items-center justify-between gap-2 rounded-xl border border-hairline bg-surface/90 px-2.5 sm:px-3.5 backdrop-blur-xl select-none">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (window.history.length > 1) {
                  window.history.back();
                } else {
                  window.location.href = "/";
                }
              }}
              className="inline-flex h-8 w-8 sm:w-auto sm:px-2.5 items-center justify-center gap-1 rounded-lg border border-hairline bg-elevated text-xs font-medium text-ink-muted hover:border-theme/50 hover:text-ink transition shrink-0 cursor-pointer"
              title="返回"
              aria-label="返回"
            >
              <i className="ri-arrow-left-line text-sm" aria-hidden="true" />
              <span className="hidden sm:inline">返回</span>
            </button>

            <span className="h-4 w-px bg-hairline shrink-0" aria-hidden="true" />

            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t("title") || "在此输入文章标题..."}
              className="w-full min-w-0 bg-transparent text-sm sm:text-base font-semibold text-ink outline-none placeholder:text-ink-muted placeholder:font-normal"
            />
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Media / Attachment Picker */}
            <button
              type="button"
              onClick={() => {
                setMediaPickerTab("images");
                setImagePickerOpen(true);
                loadMediaLibrary();
              }}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-hairline bg-elevated px-2 sm:px-2.5 text-xs font-medium text-ink-muted hover:border-theme/50 hover:text-theme transition cursor-pointer"
              title="素材库插图与附件链接"
              aria-label="素材库插图与附件链接"
            >
              <i className="ri-image-add-line text-sm" aria-hidden="true" />
              <span className="hidden xl:inline">素材</span>
            </button>

            {/* AI Pipeline Drawer Toggle */}
            <button
              type="button"
              onClick={() => setIsPipelineExpanded((prev) => !prev)}
              className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 sm:px-2.5 text-xs font-medium transition cursor-pointer ${
                isPipelineExpanded || pipelineStages.length > 0
                  ? "border-theme/50 bg-theme/10 text-theme"
                  : "border-hairline bg-elevated text-ink-muted hover:border-theme/50 hover:text-ink"
              }`}
              title="展开 / 收起 AI 流水线梳理面板"
            >
              <i className="ri-magic-line text-sm" aria-hidden="true" />
              <span className="hidden lg:inline">流水线</span>
              {pipelineStages.length > 0 ? (
                <span className="font-mono text-[10px] font-semibold">{pipelineStages.length}</span>
              ) : null}
            </button>

            {/* AI Copilot Drawer Toggle */}
            <button
              type="button"
              onClick={() => setCopilotOpen((prev) => !prev)}
              className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 sm:px-2.5 text-xs font-medium transition cursor-pointer ${
                copilotOpen
                  ? "border-theme bg-theme text-white"
                  : "border-hairline bg-elevated text-ink-muted hover:border-theme/50 hover:text-theme"
              }`}
              title="呼出 / 收起文字侍从"
            >
              <i className="ri-sparkling-line text-sm" aria-hidden="true" />
              <span className="hidden md:inline">侍从</span>
            </button>

            {/* Metadata Drawer Toggle */}
            <button
              type="button"
              onClick={() => setIsMetaExpanded((prev) => !prev)}
              className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 sm:px-2.5 text-xs font-medium transition cursor-pointer ${
                isMetaExpanded
                  ? "border-theme/50 bg-theme/10 text-theme"
                  : "border-hairline bg-elevated text-ink-muted hover:border-theme/50 hover:text-ink"
              }`}
              title={isMetaExpanded ? "收起文章属性" : "展开文章属性（摘要、别名、标签、可见性）"}
            >
              <i className="ri-equalizer-line text-sm" aria-hidden="true" />
              <span className="hidden sm:inline">属性</span>
            </button>

            {/* Publish / Save Button */}
            <button
              type="button"
              onClick={publishButton}
              disabled={publishing}
              className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold text-white active:scale-95 disabled:cursor-not-allowed disabled:opacity-60 transition cursor-pointer ${
                publishSuccess ? "bg-emerald-600" : "bg-theme hover:bg-theme-hover"
              }`}
            >
              {publishing ? (
                <Loading type="spin" height={13} width={13} />
              ) : publishSuccess ? (
                <i className="ri-check-line text-sm" aria-hidden="true" />
              ) : null}
              <span>{publishSuccess ? "已保存" : t('publish.title') || "发布"}</span>
            </button>
          </div>
        </header>

        {/* Expandable Metadata Drawer */}
        {isMetaExpanded ? (
          <section className="rounded-xl border border-hairline bg-surface p-4 ani-show space-y-3">
            <div className="grid gap-3 lg:grid-cols-2">
              <Input
                id={id}
                value={summary}
                setValue={setSummary}
                placeholder={t("summary") || "文章简介 / 导读摘要"}
                variant="flat"
                className="w-full"
              />
              <Input
                id={id}
                value={alias}
                setValue={setAlias}
                placeholder={t("alias") || "文章自定义别名 (如 about)"}
                variant="flat"
                className="w-full"
              />
              <Input
                id={id}
                value={tags}
                setValue={setTags}
                placeholder={t("tags") || "文章标签 (以 # 分隔，如 #React #Vite)"}
                variant="flat"
                className="lg:col-span-2"
              />
            </div>

            <div className="pt-3 border-t border-hairline flex flex-wrap items-center justify-between gap-4 text-xs">
              <div className="flex flex-wrap items-center gap-5">
                <label
                  htmlFor="draft"
                  className="flex items-center gap-2.5 cursor-pointer select-none group"
                >
                  <Checkbox
                    id="draft"
                    placeholder={t("draft") || "草稿"}
                    title={draft ? "草稿箱模式" : "正式发布模式"}
                    value={draft}
                    setValue={setDraft}
                  />
                  <div className="flex flex-col">
                    <span className="font-semibold text-xs text-ink flex items-center gap-1 group-hover:text-theme transition-colors">
                      <i className={`text-xs ${draft ? "ri-draft-line text-amber-500" : "ri-article-line text-emerald-500"}`} aria-hidden="true" />
                      <span>草稿模式</span>
                    </span>
                    <span className="text-[11px] text-ink-muted">
                      {draft ? "仅后台可见" : "正式公开发布"}
                    </span>
                  </div>
                </label>

                <label
                  htmlFor="listed"
                  className="flex items-center gap-2.5 cursor-pointer select-none group"
                >
                  <Checkbox
                    id="listed"
                    placeholder={t("listed") || "列出在文章中"}
                    title={listed ? "公开列出" : "未列出"}
                    value={listed}
                    setValue={setListed}
                  />
                  <div className="flex flex-col">
                    <span className="font-semibold text-xs text-ink flex items-center gap-1 group-hover:text-theme transition-colors">
                      <i className={`text-xs ${listed ? "ri-eye-line text-theme" : "ri-eye-off-line text-ink-muted"}`} aria-hidden="true" />
                      <span>列表可见</span>
                    </span>
                    <span className="text-[11px] text-ink-muted">
                      {listed ? "展示在文章列表" : "仅直链可访"}
                    </span>
                  </div>
                </label>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-ink-muted font-mono text-[11px]">发表时间</span>
                <DateTimeInput value={createdAt} onChange={setCreatedAt} className="w-full max-w-[15rem]" />
              </div>
            </div>
          </section>
        ) : null}

        {/* Expandable AI Pipeline Drawer */}
        {isPipelineExpanded ? (
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hairline bg-surface px-3.5 py-2.5 text-xs ani-show select-none">
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
              <span className="font-mono text-[11px] font-semibold text-ink-muted flex items-center gap-1.5 shrink-0">
                <i className="ri-magic-line text-theme" aria-hidden="true" />
                <span>AI 梳理阶段</span>
              </span>
              <div className="flex items-center gap-1.5">
                {presetsList.map((preset) => {
                  const isChecked = pipelineStages.includes(preset.stage);
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => togglePipelineStage(preset.stage)}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition cursor-pointer shrink-0 ${
                        isChecked
                          ? "bg-theme text-white"
                          : "border border-hairline bg-canvas/70 text-ink-muted hover:text-ink"
                      }`}
                      title={preset.name}
                    >
                      <i className={isChecked ? "ri-check-line text-xs" : "ri-add-line text-xs"} aria-hidden="true" />
                      <span>{preset.stageLabel || preset.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  setMediaPickerTab("files");
                  setImagePickerOpen(true);
                  loadMediaLibrary();
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-hairline bg-elevated px-2.5 py-1 text-xs font-medium text-ink-muted hover:border-theme/50 hover:text-theme transition cursor-pointer"
              >
                <i className="ri-attachment-2 text-xs text-theme" aria-hidden="true" />
                <span>插入附件</span>
              </button>

              <label className="inline-flex items-center gap-1.5 cursor-pointer text-xs text-ink-muted hover:text-ink">
                <input
                  type="checkbox"
                  checked={autoRunOnPublish}
                  onChange={(e) => setAutoRunOnPublish(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-theme cursor-pointer"
                />
                <span>发布时自动执行</span>
              </label>

              <button
                type="button"
                onClick={handleRunPipeline}
                disabled={runningPipeline || !content.trim()}
                className="inline-flex items-center gap-1 rounded-lg bg-theme/[0.12] px-3 py-1 text-xs font-semibold text-theme hover:bg-theme/20 disabled:opacity-45 transition cursor-pointer"
              >
                {runningPipeline ? (
                  <>
                    <i className="ri-loader-4-line animate-spin text-xs" aria-hidden="true" />
                    <span>梳理中…</span>
                  </>
                ) : (
                  <>
                    <i className="ri-play-line text-xs" aria-hidden="true" />
                    <span>立即梳理</span>
                  </>
                )}
              </button>
            </div>
          </section>
        ) : null}

        {/* Writing Canvas */}
        <FlatPanel className="relative z-10 overflow-hidden rounded-2xl border border-hairline bg-surface p-0 shadow-sm">
          <MarkdownEditor
            content={content}
            setContent={setContent}
            height={resolvedEditorHeight}
            defaultPreview={initialEditorMode}
            toolbarEnd={editorViewportControls}
          />
        </FlatPanel>
      </div>

      {/* AI Pipeline Result Preview Modal */}
      <Modal
        isOpen={previewModalOpen}
        onRequestClose={() => setPreviewModalOpen(false)}
        size="lg"
        contentLabel="AI 流水线梳理建议与结果预览"
        panelClassName="p-5 sm:p-6"
      >
        <div className="flex flex-col gap-4 max-h-[82vh]">
          <div className="flex items-center justify-between pb-3 border-b border-hairline">
            <div>
              <h2 className="text-base font-semibold text-ink flex items-center gap-2">
                <i className="ri-sparkling-fill text-theme" aria-hidden="true" />
                <span>AI 流水线梳理预览</span>
              </h2>
              <p className="text-xs text-ink-muted mt-0.5">
                可独立复制摘要或正文，或一键替换当前编辑区内容
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPreviewModalOpen(false)}
              aria-label="关闭预览"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-ink/5 hover:text-ink transition cursor-pointer"
            >
              <i className="ri-close-line text-lg" aria-hidden="true" />
            </button>
          </div>

          {pipelinePreviewData?.summary &&
          !pipelinePreviewData.summary.includes("请提供") &&
          !pipelinePreviewData.summary.includes("请发送") ? (
            <div className="rounded-xl border border-theme/25 bg-theme/[0.05] p-4 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="font-semibold text-xs text-theme flex items-center gap-1.5">
                  <i className="ri-sparkling-fill" aria-hidden="true" />
                  <span>AI 导读摘要</span>
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(pipelinePreviewData.summary || "");
                      setCopiedSummary(true);
                      scheduleFeedbackReset(() => setCopiedSummary(false), 2000);
                      emitToast("已复制摘要到剪贴板", "success");
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-theme/30 bg-surface px-2.5 py-1 text-[11px] font-medium text-theme hover:bg-theme/10 transition cursor-pointer"
                  >
                    <i className={copiedSummary ? "ri-check-line text-emerald-500" : "ri-file-copy-line"} aria-hidden="true" />
                    <span>{copiedSummary ? "已复制" : "复制摘要"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (pipelinePreviewData.summary) {
                        setSummary(pipelinePreviewData.summary);
                        setAppliedSummary(true);
                        scheduleFeedbackReset(() => setAppliedSummary(false), 2000);
                        emitToast("已填入文章简介", "success");
                      }
                    }}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold text-white transition cursor-pointer ${
                      appliedSummary ? "bg-emerald-600" : "bg-theme hover:bg-theme-hover"
                    }`}
                  >
                    <i className="ri-check-line" aria-hidden="true" />
                    <span>{appliedSummary ? "已设为简介" : "设为文章简介"}</span>
                  </button>
                </div>
              </div>
              <p className="rounded-lg border border-hairline bg-surface/80 p-2.5 text-xs leading-relaxed text-ink">
                {pipelinePreviewData.summary}
              </p>
            </div>
          ) : null}

          <div className="flex-1 min-h-0 flex flex-col gap-2 rounded-xl border border-hairline bg-canvas/50 p-4">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-hairline">
              <span className="font-semibold text-xs text-ink flex items-center gap-1.5">
                <i className="ri-file-text-line text-theme" aria-hidden="true" />
                <span>优化后的文章正文</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  if (pipelinePreviewData?.result) {
                    void navigator.clipboard.writeText(pipelinePreviewData.result);
                    setCopiedBody(true);
                    scheduleFeedbackReset(() => setCopiedBody(false), 2000);
                    emitToast("已复制正文 Markdown", "success");
                  }
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-hairline bg-surface px-2.5 py-1 text-[11px] font-medium text-ink hover:border-theme/50 hover:text-theme transition cursor-pointer"
              >
                <i className={copiedBody ? "ri-check-line text-emerald-500" : "ri-file-copy-line"} aria-hidden="true" />
                <span>{copiedBody ? "已复制" : "复制正文"}</span>
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto pr-1 text-sm">
              <Markdown content={pipelinePreviewData?.result || ""} />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-hairline">
            <p className="flex items-center gap-1.5 text-[11px] text-ink-muted">
              <i className="ri-information-line text-theme" aria-hidden="true" />
              <span>确认应用后将直接写入编辑器，如需撤销可随时按 Ctrl+Z。</span>
            </p>

            <div className="flex items-center gap-2 justify-end">
              <button
                type="button"
                onClick={() => setPreviewModalOpen(false)}
                className="rounded-xl border border-hairline bg-surface px-4 py-2 text-xs font-medium text-ink-muted hover:text-ink transition cursor-pointer"
              >
                保留原稿
              </button>
              <button
                type="button"
                onClick={() => {
                  if (pipelinePreviewData?.result) {
                    setContent(pipelinePreviewData.result);
                    if (pipelinePreviewData.summary && (!summary || summary.trim().length === 0)) {
                      setSummary(pipelinePreviewData.summary);
                    }
                    setPreviewModalOpen(false);
                  }
                }}
                className="rounded-xl bg-theme px-5 py-2 text-xs font-semibold text-white hover:bg-theme-hover transition cursor-pointer"
              >
                应用并替换正文
              </button>
            </div>
          </div>
        </div>
      </Modal>

      {/* Media & Attachment Picker Modal */}
      <Modal
        isOpen={imagePickerOpen}
        onRequestClose={() => setImagePickerOpen(false)}
        size="lg"
        contentLabel="挑选图库素材与文件链接"
        panelClassName="p-4 sm:p-5"
      >
        <div className="flex flex-col gap-3 max-h-[82vh]">
          <div className="flex items-center justify-between pb-2.5 border-b border-hairline">
            <div className="flex items-center gap-2">
              <i className="ri-folder-shared-line text-theme text-base" aria-hidden="true" />
              <h3 className="font-semibold text-sm text-ink">素材库与附件插入</h3>
            </div>
            <button
              type="button"
              onClick={() => setImagePickerOpen(false)}
              aria-label="关闭素材库"
              className="text-ink-muted hover:text-ink cursor-pointer"
            >
              <i className="ri-close-line text-lg" aria-hidden="true" />
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1 rounded-lg border border-hairline bg-canvas/70 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setMediaPickerTab("images")}
                className={`flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition cursor-pointer ${
                  mediaPickerTab === "images"
                    ? "bg-surface text-theme shadow-sm font-semibold"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                <i className="ri-image-line text-xs" aria-hidden="true" />
                <span>图片 ({imageFiles.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setMediaPickerTab("files")}
                className={`flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition cursor-pointer ${
                  mediaPickerTab === "files"
                    ? "bg-surface text-theme shadow-sm font-semibold"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                <i className="ri-file-3-line text-xs" aria-hidden="true" />
                <span>全部文件 ({mediaFiles.length})</span>
              </button>
            </div>

            <div className="relative flex-1 sm:max-w-xs">
              <i className="ri-search-line absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-muted text-xs" aria-hidden="true" />
              <input
                type="text"
                value={mediaSearchQuery}
                onChange={(e) => setMediaSearchQuery(e.target.value)}
                placeholder="检索文件名..."
                className="w-full rounded-lg border border-hairline bg-canvas/60 pl-7 pr-2.5 py-1 text-xs text-ink placeholder:text-ink-muted outline-none focus:border-theme transition"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto pr-1 min-h-[240px]">
            {loadingMedia ? (
              <div className="flex items-center justify-center py-20 text-ink-muted text-xs">
                <i className="ri-loader-4-line animate-spin text-xl text-theme mr-2" aria-hidden="true" />
                <span>正在加载素材库…</span>
              </div>
            ) : mediaPickerTab === "images" ? (
              filteredImageFiles.length === 0 ? (
                <div className="py-14 text-center text-xs text-ink-muted">
                  {mediaSearchQuery ? "未检索到匹配的图片素材" : "暂无图片素材，可前往图床上传"}
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                  {filteredImageFiles.map((file) => {
                    const fileName = file.key.split("/").pop() || file.key;
                    return (
                      <div
                        key={file.key}
                        className="group relative flex flex-col items-center justify-between rounded-xl border border-hairline bg-canvas/40 p-2 hover:border-theme transition"
                      >
                        <div
                          onClick={() => insertImageToContent(file.url, fileName)}
                          className="h-24 w-full flex items-center justify-center overflow-hidden rounded-lg bg-canvas cursor-pointer relative"
                          title="点击插入 Markdown 图片"
                        >
                          <img
                            src={file.url}
                            alt={file.key}
                            className="max-h-full max-w-full object-contain group-hover:scale-105 transition duration-200"
                            loading="lazy"
                          />
                        </div>
                        <span className="text-[10px] text-ink-muted truncate w-full mt-1.5 text-center" title={fileName}>
                          {fileName}
                        </span>
                        <div className="flex items-center gap-1 w-full mt-1.5 pt-1.5 border-t border-hairline">
                          <button
                            type="button"
                            onClick={() => insertImageToContent(file.url, fileName)}
                            className="flex-1 py-0.5 rounded bg-theme/10 hover:bg-theme text-theme hover:text-white text-[10px] font-medium transition cursor-pointer text-center"
                          >
                            插图
                          </button>
                          <button
                            type="button"
                            onClick={() => insertFileLinkToContent(file.url, fileName, false)}
                            className="flex-1 py-0.5 rounded bg-surface border border-hairline hover:border-theme text-ink-muted hover:text-theme text-[10px] font-medium transition cursor-pointer text-center"
                          >
                            链接
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )
            ) : filteredAllFiles.length === 0 ? (
              <div className="py-14 text-center text-xs text-ink-muted">
                {mediaSearchQuery ? "未检索到匹配的文件" : "暂无文件素材"}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {filteredAllFiles.map((file) => {
                  const fileName = file.key.split("/").pop() || file.key;
                  return (
                    <div
                      key={file.key}
                      className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl border border-hairline bg-canvas/40 hover:border-theme/50 transition"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <i className={`text-xl shrink-0 ${getFileIcon(file.key, file.contentType)}`} aria-hidden="true" />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium text-ink truncate" title={fileName}>
                            {fileName}
                          </p>
                          <p className="text-[10px] text-ink-muted">
                            {formatFileSize(file.size)}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => insertFileLinkToContent(file.url, fileName, true)}
                          className="inline-flex items-center gap-0.5 rounded-md bg-theme px-2 py-1 text-[10px] font-semibold text-white hover:bg-theme-hover transition cursor-pointer"
                        >
                          <i className="ri-download-2-line text-xs" aria-hidden="true" />
                          <span>下载卡片</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => insertFileLinkToContent(file.url, fileName, false)}
                          className="inline-flex items-center gap-0.5 rounded-md border border-hairline bg-surface px-2 py-1 text-[10px] font-medium text-ink-muted hover:border-theme hover:text-theme transition cursor-pointer"
                        >
                          <i className="ri-link text-xs" aria-hidden="true" />
                          <span>链接</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </Modal>

      <WritingAICopilotDrawer
        isOpen={copilotOpen}
        onClose={() => setCopilotOpen(false)}
        onToggle={() => setCopilotOpen((p) => !p)}
        articleContent={content}
        onInsertText={(text) => {
          setContent(content ? `${content}\n\n${text}` : text);
        }}
        onReplaceContent={(newContent) => {
          setContent(newContent);
        }}
        onApplySummary={(sum) => {
          setSummary(sum);
        }}
      />

      <AlertUI />
    </>
  );
}
