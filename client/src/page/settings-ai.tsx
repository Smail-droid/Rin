import {
  DEFAULT_PROMPT_FORMAT,
  DEFAULT_PROMPT_FRIEND_REFINE,
  DEFAULT_PROMPT_SUMMARY,
  DEFAULT_PROMPT_TECH,
} from "@rin/config";
import { SearchableSelect } from "@rin/ui";
import type { ReactNode } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { client } from "../app/runtime";
import { AdminSwitch } from "../components/admin-switch";
import { useAlert } from "../components/dialog";
import {
  AI_MODEL_PRESETS,
  AI_PROVIDER_PRESETS,
  buildAITestRequest,
  getAIProviderFields,
  getAIProviderPreset,
} from "./settings-helpers";

export type AISettingsValue = {
  enabled: boolean;
  provider: string;
  model: string;
  apiKey: string;
  apiKeySet: boolean;
  apiUrl: string;
  systemPrompt?: string;
  pipelineStages?: string;
  promptTech?: string;
  promptFormat?: string;
  promptSummary?: string;
  promptFriend?: string;
  promptPresets?: string;
};

// 提示词多版本预设项规范 (支持多阶段、多版本自由组合切换)
export interface PromptPresetItem {
  id: string;
  name: string;
  stage: "tech" | "format" | "summary" | "friend" | "custom";
  stageLabel: string;
  enabled: boolean;
  prompt: string;
}

const DEFAULT_FRIEND_REFINE_PRESET: PromptPresetItem = {
  id: "preset_friend_std",
  name: "星邻友链简介智能提炼 (精髓短句)",
  stage: "friend",
  stageLabel: "04 星邻提炼",
  enabled: true,
  prompt: DEFAULT_PROMPT_FRIEND_REFINE,
};

const DEFAULT_PROMPT_PRESETS: PromptPresetItem[] = [
  {
    id: "preset_tech_std",
    name: "教程技术命令提炼 (标准极客版)",
    stage: "tech",
    stageLabel: "01 命令提炼",
    enabled: true,
    prompt: DEFAULT_PROMPT_TECH,
  },
  {
    id: "preset_format_std",
    name: "文章正文直接排版整理 (盘古空格+代码块修正)",
    stage: "format",
    stageLabel: "02 结构排版",
    enabled: true,
    prompt: DEFAULT_PROMPT_FORMAT,
  },
  {
    id: "preset_summary_std",
    name: "精炼置顶摘要生成 (50~100字高密导读)",
    stage: "summary",
    stageLabel: "03 凝练摘要",
    enabled: true,
    prompt: DEFAULT_PROMPT_SUMMARY,
  },
  DEFAULT_FRIEND_REFINE_PRESET,
  {
    id: "preset_custom_anime",
    name: "二次元随笔风趣评 (画廊美学定制版)",
    stage: "custom",
    stageLabel: "05 随笔风格",
    enabled: false,
    prompt: "请以充满二次元微光美学的画廊随笔口吻，提炼本文最触动人心的 3 个技术或生活金句，语言灵动幽默。",
  },
];

function ensureBuiltInFriendPreset(
  presets: PromptPresetItem[],
  savedFriendPrompt?: string,
): PromptPresetItem[] {
  const customFriendPrompt = savedFriendPrompt?.trim();
  const articlePresets = presets.filter((item) => item.stage !== "friend");
  const existingFriend = presets.find((item) => item.stage === "friend");
  const friendItem: PromptPresetItem = {
    ...(existingFriend ?? DEFAULT_FRIEND_REFINE_PRESET),
    enabled: true,
    prompt: customFriendPrompt || existingFriend?.prompt?.trim() || DEFAULT_PROMPT_FRIEND_REFINE,
  };
  return [...articlePresets, friendItem];
}

function parsePromptPresetsValue(raw?: string): PromptPresetItem[] | null {
  if (!raw || !raw.trim()) return null;
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
  } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
  return null;
}

export function AISummarySettings({
  value,
  savedProvider,
  onChange,
  onSave,
  saveButtonLabel = "保存提示词",
  externalSaveStatus,
  saveDisabled = false,
  topRightExtra,
}: {
  value: AISettingsValue;
  savedProvider?: string;
  onChange: (updates: Partial<AISettingsValue>) => void;
  onSave?: () => void | Promise<void>;
  saveButtonLabel?: string;
  externalSaveStatus?: "idle" | "saving" | "saved" | "error";
  saveDisabled?: boolean;
  topRightExtra?: ReactNode;
}) {
  const { t } = useTranslation();
  const [testStatus, setTestStatus] = useState<"idle" | "testing" | "success" | "error">("idle");
  const [testResult, setTestResult] = useState<{ success?: boolean; response?: string; error?: string; details?: string } | null>(null);
  const { showAlert, AlertUI } = useAlert();
  const providerFields = getAIProviderFields(value.provider);

  const [promptSaveState, setPromptSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const promptSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [fetchedModelList, setFetchedModelList] = useState<string[]>([]);
  const [fetchingModels, setFetchingModels] = useState(false);
  const [fetchModelsNotice, setFetchModelsNotice] = useState<string | null>(null);
  const [fetchModelsError, setFetchModelsError] = useState<string | null>(null);
  const prevProviderRef = useRef(value.provider);
  const fetchModelsRequestIdRef = useRef(0);
  const savedProviderRef = useRef(value.provider);
  const effectiveSavedProvider = savedProvider ?? savedProviderRef.current;
  const isProviderSwitched = value.provider !== effectiveSavedProvider;
  const hasEffectiveApiKey = Boolean(value.apiKey.trim()) || (value.apiKeySet && !isProviderSwitched);
  const [authExpanded, setAuthExpanded] = useState<boolean>(
    () => isProviderSwitched || (providerFields.requiresApiKey && !value.apiKeySet),
  );

  useEffect(() => {
    return () => {
      if (promptSaveTimerRef.current) clearTimeout(promptSaveTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (prevProviderRef.current !== value.provider) {
      prevProviderRef.current = value.provider;
      fetchModelsRequestIdRef.current += 1;
      setFetchingModels(false);
      setFetchedModelList([]);
      setFetchModelsNotice(null);
      setFetchModelsError(null);
    }
  }, [value.provider]);

  // 提示词多版本预设库状态 (优先以服务端 ai_summary.prompt_presets 为准，localStorage 仅作空值兜底种子)
  const [promptPresets, setPromptPresets] = useState<PromptPresetItem[]>(() => {
    const fromServer = parsePromptPresetsValue(value.promptPresets);
    if (fromServer) return ensureBuiltInFriendPreset(fromServer, value.promptFriend);
    try {
      const saved = localStorage.getItem("rin_ai_prompt_presets");
      const fromLocal = saved ? parsePromptPresetsValue(saved) : null;
      if (fromLocal) return ensureBuiltInFriendPreset(fromLocal, value.promptFriend);
    } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
    return ensureBuiltInFriendPreset(DEFAULT_PROMPT_PRESETS, value.promptFriend);
  });

  useEffect(() => {
    const fromServer = parsePromptPresetsValue(value.promptPresets);
    if (fromServer) {
      const merged = ensureBuiltInFriendPreset(fromServer, value.promptFriend);
      setPromptPresets(merged);
      try {
        const articleOnly = merged.filter((item) => item.stage !== "friend");
        localStorage.setItem("rin_ai_prompt_presets", JSON.stringify(articleOnly));
      } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
    } else if (value.promptFriend && value.promptFriend.trim()) {
      setPromptPresets((prev) => ensureBuiltInFriendPreset(prev, value.promptFriend));
    }
  }, [value.promptPresets, value.promptFriend]);

  const [editingPresetId, setEditingPresetId] = useState<string>("preset_tech_std");

  const savePresets = (next: PromptPresetItem[], extraUpdates: Partial<AISettingsValue> = {}) => {
    setPromptPresets(next);
    // Keep article pipeline presets separate from the dedicated friend refinement prompt (ai_summary.prompt_friend)
    const articlePresets = next.filter((p) => p.stage !== "friend");
    const serialized = JSON.stringify(articlePresets);
    try {
      localStorage.setItem("rin_ai_prompt_presets", serialized);
    } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }

    // 同步更新启用的阶段与预设序列化值至 value
    const enabledStagesList = articlePresets
      .filter((p) => p.enabled && p.stage !== "custom")
      .map((p) => p.stage);
    onChange({
      promptPresets: serialized,
      pipelineStages: enabledStagesList.join(","),
      ...extraUpdates,
    });
  };

  const handleTogglePreset = (id: string) => {
    const next = promptPresets.map((p) => (p.id === id ? { ...p, enabled: !p.enabled } : p));
    savePresets(next);
  };

  const handleAddCustomPreset = () => {
    const newId = `preset_custom_${Date.now()}`;
    const newItem: PromptPresetItem = {
      id: newId,
      name: `自定义提示词方案 #${promptPresets.length + 1}`,
      stage: "custom",
      stageLabel: `自定义`,
      enabled: true,
      prompt: "在此输入自定义提示词要求...",
    };
    const next = [...promptPresets, newItem];
    savePresets(next);
    setEditingPresetId(newId);
  };

  const handleDeletePreset = (id: string) => {
    if (promptPresets.length <= 1) {
      showAlert("请至少保留一个提示词预设方案！");
      return;
    }
    const next = promptPresets.filter((p) => p.id !== id);
    savePresets(next);
    if (editingPresetId === id) {
      setEditingPresetId(next[0].id);
    }
  };

  const currentEditingPreset = promptPresets.find((p) => p.id === editingPresetId) || promptPresets[0];

  const handlePromptTextChange = (text: string) => {
    const next = promptPresets.map((p) => (p.id === currentEditingPreset.id ? { ...p, prompt: text } : p));
    const extraUpdates: Partial<AISettingsValue> = {};
    if (currentEditingPreset.stage === "tech") extraUpdates.promptTech = text;
    else if (currentEditingPreset.stage === "format") extraUpdates.promptFormat = text;
    else if (currentEditingPreset.stage === "summary") {
      extraUpdates.promptSummary = text;
      extraUpdates.systemPrompt = text;
    } else if (currentEditingPreset.stage === "friend") {
      extraUpdates.promptFriend = text;
    }
    savePresets(next, extraUpdates);
  };

  const handleProviderChange = (nextProvider: string) => {
    const preset = getAIProviderPreset(nextProvider);
    const models = AI_MODEL_PRESETS[nextProvider] || [];

    onChange({
      provider: nextProvider,
      apiUrl: preset?.url ?? "",
      model: models[0] ?? value.model,
    });
  };

  const handleTestModel = async () => {
    setTestStatus("testing");
    setTestResult(null);
    try {
      const requestBody = buildAITestRequest({
        provider: value.provider,
        model: value.model,
        apiUrl: value.apiUrl,
        apiKey: value.apiKey,
      });
      const { data, error } = await client.config.testAI(requestBody);

      if (error) {
        setTestStatus("error");
        setTestResult({
          success: false,
          error: error.value || t("settings.ai_summary.test.failed"),
          details: t("settings.ai_summary.test.http_error$status", { status: error.status }),
        });
      } else if (data?.success) {
        setTestStatus("success");
        setTestResult({
          success: true,
          response: data.response || t("settings.ai_summary.test.success"),
        });
      } else {
        setTestStatus("error");
        setTestResult({
          success: false,
          error: data?.error || t("settings.ai_summary.test.failed"),
          details: data?.details,
        });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setTestStatus("error");
      setTestResult({
        success: false,
        error: message || t("settings.ai_summary.test.error"),
      });
    }
  };

  const handleFetchRemoteModels = async () => {
    if (providerFields.requiresApiKey && !hasEffectiveApiKey) {
      setFetchModelsError(`已切换服务商为 ${value.provider}，请先填写该服务商的 API Key 后再拉取模型`);
      return;
    }
    const requestId = ++fetchModelsRequestIdRef.current;
    setFetchingModels(true);
    setFetchModelsNotice(null);
    setFetchModelsError(null);
    try {
      const { data, error } = await client.config.fetchAIModels({
        provider: value.provider,
        api_url: value.apiUrl,
        ...(value.apiKey.trim() ? { api_key: value.apiKey.trim() } : {}),
      });
      if (requestId !== fetchModelsRequestIdRef.current) {
        return;
      }
      if (data?.success && Array.isArray(data.models)) {
        setFetchedModelList(data.models);
        setFetchModelsNotice(`已从端点拉取 ${data.models.length} 个可用模型`);
      } else {
        setFetchModelsError(`拉取失败：${data?.error || error?.value || "请检查接口地址与密钥"}`);
      }
    } catch (e: unknown) {
      if (requestId !== fetchModelsRequestIdRef.current) {
        return;
      }
      setFetchModelsError(`拉取异常：${e instanceof Error ? e.message : String(e)}`);
    } finally {
      if (requestId === fetchModelsRequestIdRef.current) {
        setFetchingModels(false);
      }
    }
  };

  const modelOptions = useMemo(() => {
    const base = AI_MODEL_PRESETS[value.provider] || [];
    return Array.from(new Set([...fetchedModelList, ...base]));
  }, [value.provider, fetchedModelList]);

  const effectiveSaveState = externalSaveStatus ?? promptSaveState;
  const currentProviderLabel = getAIProviderPreset(value.provider)?.label ?? value.provider;

  const handleSaveClick = async () => {
    if (!onSave) return;
    if (externalSaveStatus !== undefined) {
      await onSave();
      return;
    }
    setPromptSaveState("saving");
    try {
      await onSave();
      setPromptSaveState("saved");
      if (promptSaveTimerRef.current) clearTimeout(promptSaveTimerRef.current);
      promptSaveTimerRef.current = setTimeout(() => {
        setPromptSaveState((curr) => (curr === "saved" ? "idle" : curr));
      }, 2500);
    } catch {
      setPromptSaveState("idle");
    }
  };

  return (
    <div className="space-y-4 ani-show select-none">
      {/* 顶部单行控制条：自动导读开关 + 状态 + 保存动作合并在一行 */}
      <div
        data-ai-section="top-toolbar"
        className="px-4 py-2.5 rounded-2xl border border-[rgb(var(--rin-hairline-rgb))] bg-[rgb(var(--rin-surface-rgb))] shadow-sm flex flex-wrap items-center justify-between gap-3"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-2">
            <i className="ri-sparkling-2-line text-theme text-base shrink-0" />
            <h3 className="text-sm font-bold t-primary whitespace-nowrap">发布时自动生成导读</h3>
            <span
              className={`text-xs font-mono font-bold px-2 py-0.5 rounded-full whitespace-nowrap shrink-0 ${
                value.enabled
                  ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                  : "bg-black/[0.04] dark:bg-white/[0.06] text-ink-muted"
              }`}
            >
              {value.enabled ? "已开启" : "已关闭"}
            </span>
          </div>
          <AdminSwitch
            checked={value.enabled}
            ariaLabel="发布时自动生成导读"
            onChange={(checked) => {
              onChange({ enabled: checked });
            }}
          />
        </div>

        {(topRightExtra || onSave) && (
          <div className="flex items-center gap-2 shrink-0">
            {topRightExtra}
            {onSave && (
              <button
                type="button"
                disabled={saveDisabled || effectiveSaveState === "saving"}
                onClick={handleSaveClick}
                className={`px-4 py-1.5 rounded-xl text-white text-xs font-bold shadow-sm transition disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer ${
                  effectiveSaveState === "saved"
                    ? "bg-emerald-600 hover:bg-emerald-600"
                    : "bg-theme hover:bg-theme-hover"
                }`}
              >
                {effectiveSaveState === "saving"
                  ? "保存中…"
                  : effectiveSaveState === "saved"
                    ? externalSaveStatus !== undefined
                      ? "已保存 ✓"
                      : "✓ 已保存"
                    : saveButtonLabel}
              </button>
            )}
          </div>
        )}
      </div>

      {/* 模型接入与鉴权（可折叠点击展开，默认在已配置时收起） */}
      <details
        data-ai-section="provider-auth"
        open={authExpanded}
        onToggle={(event) => setAuthExpanded((event.currentTarget as HTMLDetailsElement).open)}
        className="group rounded-2xl border border-[rgb(var(--rin-hairline-rgb))] bg-[rgb(var(--rin-surface-rgb))] shadow-sm overflow-hidden"
      >
        <summary className="px-5 py-3 flex flex-wrap items-center justify-between gap-2.5 cursor-pointer list-none select-none hover:bg-black/[0.02] dark:hover:bg-white/[0.02] transition-colors">
          <div className="flex items-center gap-2 min-w-0">
            <i className="ri-cpu-line text-theme shrink-0" />
            <span className="font-bold text-sm t-primary whitespace-nowrap">模型接入与鉴权</span>
            <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-theme/10 text-theme whitespace-nowrap truncate max-w-[220px]">
              {currentProviderLabel} · {value.model || "未选模型"}
            </span>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            {providerFields.requiresApiKey && (
              <span
                className={`text-xs font-mono font-semibold px-2 py-0.5 rounded-full whitespace-nowrap ${
                  value.apiKeySet && !isProviderSwitched
                    ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                    : isProviderSwitched
                      ? "bg-amber-500/10 text-amber-600 dark:text-amber-400"
                      : "bg-black/[0.04] dark:bg-white/[0.06] text-ink-muted"
                }`}
              >
                {value.apiKeySet && !isProviderSwitched
                  ? "已配置密钥"
                  : isProviderSwitched
                    ? "需更新密钥"
                    : "待填写密钥"}
              </span>
            )}
            <span className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted whitespace-nowrap">
              <span>{authExpanded ? "收起" : "点击展开"}</span>
              <i className={`ri-arrow-down-s-line text-sm transition-transform duration-200 ${authExpanded ? "rotate-180" : ""}`} />
            </span>
          </div>
        </summary>

        <div className="px-5 pb-4 pt-3 border-t border-black/5 dark:border-white/5 space-y-3.5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[13px]">
            {/* 服务商 */}
            <div className="space-y-1">
              <label className="text-[13px] font-semibold text-ink-muted">AI 供应商</label>
              <SearchableSelect
                value={value.provider}
                onChange={handleProviderChange}
                options={AI_PROVIDER_PRESETS.map((preset) => ({
                  label: preset.label,
                  value: preset.value,
                }))}
                placeholder="选择 AI 服务供应商"
                searchable={false}
              />
            </div>

            {/* 模型 */}
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-[13px] font-semibold text-ink-muted">模型名称 (Model)</label>
                <button
                  type="button"
                  onClick={handleFetchRemoteModels}
                  disabled={fetchingModels || (providerFields.requiresApiKey && !hasEffectiveApiKey)}
                  className="text-xs font-bold text-theme hover:underline flex items-center gap-1 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  {fetchingModels ? <i className="ri-loader-4-line animate-spin" /> : <i className="ri-refresh-line" />}
                  <span>{fetchingModels ? "拉取中..." : fetchedModelList.length > 0 ? `已拉取 (${fetchedModelList.length})` : "从端点拉取模型"}</span>
                </button>
              </div>
              <SearchableSelect
                value={value.model}
                onChange={(nextValue) => {
                  onChange({ model: nextValue });
                }}
                options={modelOptions.map((option: string) => ({
                  label: option,
                  value: option,
                }))}
                placeholder="选择或自定义模型名称"
                searchPlaceholder={
                  fetchedModelList.length > 0
                    ? `搜索模型（共 ${modelOptions.length} 个）...`
                    : "搜索模型..."
                }
                emptyLabel={t("no_more")}
                allowCustomValue
                customValueLabel={(nextValue) => `使用自定义: ${nextValue}`}
              />
              {fetchModelsNotice && (
                <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  ✓ {fetchModelsNotice}
                </p>
              )}
              {fetchModelsError && (
                <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  {fetchModelsError}
                </p>
              )}
            </div>

            {/* API 密钥 */}
            {providerFields.requiresApiKey && (
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-[13px] font-semibold text-ink-muted">API 密钥 (API Key)</label>
                  {value.apiKeySet && !isProviderSwitched ? (
                    <span className="text-xs font-mono text-emerald-600 dark:text-emerald-400 font-bold">已配置</span>
                  ) : isProviderSwitched ? (
                    <span className="text-xs font-mono text-amber-600 dark:text-amber-400 font-bold">切换服务商后请填写新密钥</span>
                  ) : null}
                </div>
                <input
                  type="password"
                  name="rin-ai-api-key"
                  autoComplete="new-password"
                  value={value.apiKey}
                  onChange={(event) => {
                    onChange({ apiKey: event.target.value });
                  }}
                  placeholder={
                    value.apiKeySet && !isProviderSwitched
                      ? "••••••••••••已安全存储••••••••••••"
                      : "请填写当前服务商的 API Key..."
                  }
                  className="rin-field"
                />
              </div>
            )}

            {/* API 端点 */}
            {providerFields.requiresApiUrl && (
              <div className="space-y-1">
                <label className="text-[13px] font-semibold text-ink-muted">接口服务端点 (API URL)</label>
                <input
                  type="text"
                  value={value.apiUrl}
                  onChange={(event) => {
                    onChange({ apiUrl: event.target.value });
                  }}
                  placeholder="https://api.openai.com/v1"
                  className="rin-field font-mono"
                />
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-black/5 dark:border-white/5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 text-xs text-ink-muted min-w-0">
              <i className="ri-speed-up-line text-theme shrink-0" />
              <span className="font-semibold t-primary">连通性自检</span>
              {testStatus === "success" && (
                <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">连接测试成功 ✓</span>
              )}
              {testStatus === "error" && (
                <span className="font-mono font-bold text-rose-600 dark:text-rose-400 truncate max-w-xs" title={testResult?.error || ""}>
                  {testResult?.error || "测试失败 ✕"}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={handleTestModel}
              disabled={testStatus === "testing"}
              className="px-3.5 py-1.5 rounded-xl bg-theme text-white text-xs font-bold shadow-sm hover:bg-theme-hover active:scale-95 disabled:opacity-50 transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              {testStatus === "testing" ? "测试中…" : "测试连接"}
            </button>
          </div>
        </div>
      </details>

      {/* 提示词多版本预设工坊 (清晰易读的字阶与编辑区) */}
      <div className="p-5 rounded-2xl border border-[rgb(var(--rin-hairline-rgb))] bg-[rgb(var(--rin-surface-rgb))] shadow-sm space-y-4">
        <div className="flex items-center justify-between pb-2.5 border-b border-black/5 dark:border-white/5">
          <div className="flex items-center gap-2">
            <i className="ri-list-settings-line text-theme text-base" />
            <h3 className="font-bold text-sm t-primary">提示词预设库</h3>
          </div>
          <button
            type="button"
            onClick={handleAddCustomPreset}
            className="px-3 py-1.5 rounded-xl bg-theme/10 hover:bg-theme/20 text-theme text-xs font-semibold transition flex items-center gap-1 select-none whitespace-nowrap cursor-pointer"
          >
            <i className="ri-add-line text-sm" />
            <span>新增预设版本</span>
          </button>
        </div>

        {/* 提示词多版本列表 */}
        <div className="rounded-xl border border-black/10 dark:border-white/10 overflow-hidden shadow-sm">
          <table className="w-full text-left text-[13px] border-collapse">
            <thead>
              <tr className="border-b border-black/5 bg-black/[0.02] dark:border-white/5 dark:bg-white/[0.02] select-none text-ink-muted font-mono text-xs">
                <th className="py-2.5 px-3 w-14 text-center whitespace-nowrap">启用</th>
                <th className="py-2.5 px-3 w-28 whitespace-nowrap">阶段定位</th>
                <th className="py-2.5 px-3">预设版本名</th>
                <th className="py-2.5 px-3 w-32 text-center whitespace-nowrap">状态</th>
                <th className="py-2.5 px-3 w-28 text-right pr-4 whitespace-nowrap">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/5 dark:divide-white/5">
              {promptPresets.map((preset) => {
                const isEditing = editingPresetId === preset.id;
                return (
                  <tr
                    key={preset.id}
                    onClick={() => setEditingPresetId(preset.id)}
                    className={`cursor-pointer transition-colors ${
                      isEditing
                        ? "bg-theme/[0.06] dark:bg-theme/[0.1]"
                        : "hover:bg-black/[0.02] dark:hover:bg-white/[0.02]"
                    }`}
                  >
                    <td className="py-2.5 px-3 text-center" onClick={(e) => e.stopPropagation()}>
                      {preset.stage === "friend" ? (
                        <span
                          title="星邻 AI 智能提炼专用指令（固定生效）"
                          className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-theme/10 text-theme"
                        >
                          <i className="ri-planet-line text-xs" aria-hidden="true" />
                        </span>
                      ) : (
                        <input
                          type="checkbox"
                          checked={preset.enabled}
                          onChange={() => handleTogglePreset(preset.id)}
                          className="h-4 w-4 rounded accent-theme cursor-pointer"
                        />
                      )}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded-md font-mono text-xs font-bold bg-black/5 dark:bg-white/10 text-ink-muted">
                        {preset.stageLabel}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-[13px] font-semibold t-primary">
                      <div className="flex items-center gap-2">
                        <span>{preset.name}</span>
                        {isEditing && (
                          <span className="text-xs text-theme font-mono font-normal whitespace-nowrap">正在编辑</span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-center whitespace-nowrap">
                      <span
                        className={`text-xs font-mono px-2 py-0.5 rounded-full font-bold ${
                          preset.stage === "friend" || preset.enabled
                            ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                            : "bg-black/[0.04] dark:bg-white/[0.06] text-ink-muted"
                        }`}
                      >
                        {preset.stage === "friend"
                          ? "星邻提炼生效"
                          : preset.enabled
                            ? "已入流水线"
                            : "未开启"}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right pr-4 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => setEditingPresetId(preset.id)}
                          className="text-theme hover:underline font-semibold text-[13px] cursor-pointer"
                        >
                          编辑
                        </button>
                        {preset.stage === "custom" && (
                          <button
                            type="button"
                            onClick={() => handleDeletePreset(preset.id)}
                            className="text-ink-muted hover:text-rose-500 transition text-sm cursor-pointer"
                            title="删除此自定义预设"
                            aria-label="删除此自定义预设"
                          >
                            <i className="ri-delete-bin-line" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* 选中的提示词正文编辑区 */}
        {currentEditingPreset && (
          <div className="pt-2 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
                <span className="font-bold text-[13px] t-primary whitespace-nowrap">编辑指令内容：</span>
                <input
                  type="text"
                  value={currentEditingPreset.name}
                  onChange={(e) => {
                    const next = promptPresets.map((p) => (p.id === currentEditingPreset.id ? { ...p, name: e.target.value } : p));
                    savePresets(next);
                  }}
                  className="rin-field max-w-sm text-[13px] font-semibold"
                />
              </div>
              {currentEditingPreset.stage !== "custom" ? (
                <button
                  type="button"
                  onClick={() => {
                    const builtInDefault =
                      currentEditingPreset.stage === "tech"
                        ? DEFAULT_PROMPT_TECH
                        : currentEditingPreset.stage === "format"
                          ? DEFAULT_PROMPT_FORMAT
                          : currentEditingPreset.stage === "summary"
                            ? DEFAULT_PROMPT_SUMMARY
                            : DEFAULT_PROMPT_FRIEND_REFINE;
                    handlePromptTextChange(builtInDefault);
                  }}
                  className="px-2.5 py-1.5 rounded-lg border border-hairline text-xs font-medium text-ink-muted hover:text-theme hover:border-theme/40 transition whitespace-nowrap shrink-0 cursor-pointer"
                >
                  恢复默认提示词
                </button>
              ) : null}
            </div>

            <textarea
              data-ai-prompt-editor="true"
              rows={6}
              value={currentEditingPreset.prompt}
              onChange={(e) => handlePromptTextChange(e.target.value)}
              placeholder="在此输入专属提示词指令..."
              className="rin-field p-3.5 text-sm leading-7 font-mono"
            />
          </div>
        )}
      </div>
      <AlertUI />
    </div>
  );
}
