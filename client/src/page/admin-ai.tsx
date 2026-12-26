import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { Helmet } from "react-helmet";
import { useAlert } from "../components/dialog";
import { SITE_CONFIG_KEYS, useSiteConfig } from "../hooks/useSiteConfig";
import { emitToast } from "../utils/toast";
import { AISummarySettings, type AISettingsValue } from "./settings-ai";
import {
  areSettingsDraftsEqual,
  buildAIConfigDraftValue,
  buildAIConfigUpdates,
  loadSettingsConfigState,
  mergeSessionConfig,
  saveSettingsConfigState,
  type SettingsDraft,
  updateDraftConfig,
} from "./settings-helpers";

export function AdminAIPage() {
  const siteConfig = useSiteConfig();
  const { showAlert, AlertUI } = useAlert();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [draft, setDraft] = useState<SettingsDraft>({ clientConfig: {}, serverConfig: {} });
  const [initialDraft, setInitialDraft] = useState<SettingsDraft>({ clientConfig: {}, serverConfig: {} });
  const [hasStoredAiApiKey, setHasStoredAiApiKey] = useState(false);
  const [savedProvider, setSavedProvider] = useState<string>("openai");

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  useEffect(() => {
    loadSettingsConfigState()
      .then((state) => {
        setDraft(state.draft);
        setInitialDraft(state.draft);
        setHasStoredAiApiKey(state.hasStoredAiApiKey);
        setSavedProvider(String(state.draft.serverConfig["ai_summary.provider"] ?? "openai"));
      })
      .catch((err) => showAlert(err.message))
      .finally(() => setLoading(false));
  }, [showAlert]);

  const aiValue = buildAIConfigDraftValue(draft, hasStoredAiApiKey);
  const isDirty = !areSettingsDraftsEqual(draft, initialDraft);

  const handleAIChange = (updates: Partial<AISettingsValue>) => {
    const flatUpdates = buildAIConfigUpdates(updates);
    setSaveStatus("idle");
    setDraft((curr) => {
      let next = curr;
      for (const [key, value] of Object.entries(flatUpdates)) {
        next = updateDraftConfig(next, "server", key, value);
      }
      return next;
    });
  };

  const handleReset = () => {
    setSaveStatus("idle");
    setDraft(initialDraft);
  };

  const handleSave = async () => {
    setSaving(true);
    setSaveStatus("saving");
    try {
      const state = await saveSettingsConfigState(draft);
      const savedAiValue = buildAIConfigDraftValue(state.draft, state.hasStoredAiApiKey);
      mergeSessionConfig({
        ...state.draft.clientConfig,
        [SITE_CONFIG_KEYS.aiSummaryEnabled]: savedAiValue.enabled,
      });
      setDraft(state.draft);
      setInitialDraft(state.draft);
      setHasStoredAiApiKey(Boolean(state.hasStoredAiApiKey || (aiValue.apiKey && aiValue.apiKey.trim().length > 0)));
      setSavedProvider(String(state.draft.serverConfig["ai_summary.provider"] ?? aiValue.provider));
      setSaveStatus("saved");
      emitToast("AI 配置已保存并生效", "success");
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
        setSaveStatus((curr) => (curr === "saved" ? "idle" : curr));
      }, 2500);
    } catch (err: unknown) {
      setSaveStatus("error");
      showAlert(err instanceof Error ? err.message : "保存配置失败");
    } finally {
      setSaving(false);
    }
  };

  const topRightExtra: ReactNode = (
    <>
      {isDirty ? (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2.5 py-0.5 text-xs font-semibold text-amber-600 dark:text-amber-400 whitespace-nowrap shrink-0">
          <span className="h-1.5 w-1.5 rounded-full bg-amber-500 animate-pulse" />
          <span>未保存</span>
        </span>
      ) : null}
      {isDirty && !saving ? (
        <button
          type="button"
          onClick={handleReset}
          className="px-3 py-1.5 rounded-xl text-xs font-semibold text-ink-muted hover:bg-black/5 dark:hover:bg-white/5 transition cursor-pointer whitespace-nowrap shrink-0"
        >
          重置
        </button>
      ) : null}
    </>
  );

  return (
    <>
      <Helmet>
        <title>{`AI 智能配置与提示词定制 - ${siteConfig.name}`}</title>
      </Helmet>

      <div className="flex flex-col gap-4">
        {loading ? (
          <div className="flex items-center justify-center gap-2 p-12 text-xs text-ink-muted">
            <i className="ri-loader-4-line animate-spin text-xl text-theme" />
            <span>正在读取 AI 配置…</span>
          </div>
        ) : (
          <AISummarySettings
            value={aiValue}
            savedProvider={savedProvider}
            onChange={handleAIChange}
            onSave={handleSave}
            saveButtonLabel="保存"
            externalSaveStatus={saveStatus}
            saveDisabled={loading || saving}
            topRightExtra={topRightExtra}
          />
        )}
      </div>

      <AlertUI />
    </>
  );
}
