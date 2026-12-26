import { afterEach, describe, expect, it, mock } from "bun:test";
import type { AIConfig } from "@rin/api";
import { AI_CONFIG_PREFIX } from "@rin/config";
import { ConfigService } from "../../services/config";
import { cleanupTestDB, createTestUser, setupTestApp } from "../../../tests/fixtures";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

function createAIConfigReader(config: AIConfig) {
  const values = new Map<string, unknown>(
    Object.entries(config).map(([key, value]) => [`${AI_CONFIG_PREFIX}${key}`, value]),
  );

  return {
    async get(key: string) {
      return values.get(key);
    },
  };
}

describe("generateAISummaryResult", () => {
  it("returns a concrete error when AI responds with empty content", async () => {
    const serverConfig = createAIConfigReader({
      enabled: true,
      provider: "worker-ai",
      model: "llama-3-8b",
      api_key: "",
      api_url: "",
    });

    const { generateAISummaryResult } = await import("../ai");

    const result = await generateAISummaryResult({
      AI: {
        run: async () => ({ response: "" }),
      },
    } as unknown as Env, serverConfig, "test content");

    expect(result.summary).toBeNull();
    expect(result.skipped).toBe(false);
    expect(result.error).toContain('Empty response from AI provider "worker-ai"');
  });

  it("sends summary system prompt to Workers AI", async () => {
    const serverConfig = createAIConfigReader({
      enabled: true,
      provider: "worker-ai",
      model: "llama-3-8b",
      api_key: "",
      api_url: "",
    });

    const calls: Array<any> = [];
    const { AI_SUMMARY_SYSTEM_PROMPT, generateAISummaryResult } = await import("../ai");

    const result = await generateAISummaryResult({
      AI: {
        run: async (_model: string, payload: any) => {
          calls.push(payload);
          return { response: "summary" };
        },
      },
    } as unknown as Env, serverConfig, "test content");

    expect(result.summary).toBe("summary");
    expect(calls).toHaveLength(1);
    expect(calls[0].messages[0]).toEqual({
      role: "system",
      content: AI_SUMMARY_SYSTEM_PROMPT,
    });
    expect(calls[0].messages[1]).toEqual({
      role: "user",
      content: "test content",
    });
  });

  it("sends summary system prompt to external AI providers", async () => {
    const serverConfig = createAIConfigReader({
      enabled: true,
      provider: "openai",
      model: "gpt-4o-mini",
      api_key: "secret",
      api_url: "https://api.openai.com/v1",
    });

    const requests: Array<any> = [];
    globalThis.fetch = mock(async (_url: string | URL | Request, init?: RequestInit) => {
      requests.push(init);
      return new Response(JSON.stringify({
        choices: [{ message: { content: "summary" } }],
      }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    const { AI_SUMMARY_SYSTEM_PROMPT, generateAISummaryResult } = await import("../ai");

    const result = await generateAISummaryResult({} as Env, serverConfig, "external content");

    expect(result.summary).toBe("summary");
    expect(requests).toHaveLength(1);
    const body = JSON.parse(String(requests[0].body));
    expect(body.messages[0]).toEqual({
      role: "system",
      content: AI_SUMMARY_SYSTEM_PROMPT,
    });
    expect(body.messages[1]).toEqual({
      role: "user",
      content: "external content",
    });
  });

  it("uses Anthropic Claude native /v1/messages protocol and headers", async () => {
    const serverConfig = createAIConfigReader({
      enabled: true,
      provider: "claude",
      model: "claude-sonnet-4-5",
      api_key: "sk-ant-test-key",
      api_url: "https://api.anthropic.com/v1",
    });

    const requests: Array<{ url: string; init?: RequestInit }> = [];
    globalThis.fetch = mock(async (url: string | URL | Request, init?: RequestInit) => {
      requests.push({ url: String(url), init });
      return new Response(JSON.stringify({
        content: [{ type: "text", text: "导读：Anthropic 摘要结果。" }],
      }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    const { AI_SUMMARY_SYSTEM_PROMPT, generateAISummaryResult } = await import("../ai");
    const result = await generateAISummaryResult({} as Env, serverConfig, "claude article");

    expect(result.summary).toBe("导读：Anthropic 摘要结果。");
    expect(requests).toHaveLength(1);
    expect(requests[0].url).toBe("https://api.anthropic.com/v1/messages");
    const headers = requests[0].init?.headers as Record<string, string>;
    expect(headers["x-api-key"]).toBe("sk-ant-test-key");
    expect(headers["anthropic-version"]).toBe("2023-06-01");
    expect(headers["Authorization"]).toBeUndefined();
    const body = JSON.parse(String(requests[0].init?.body));
    expect(body.system).toBe(AI_SUMMARY_SYSTEM_PROMPT);
    expect(body.messages).toEqual([{ role: "user", content: "claude article" }]);
  });

  it("supports OpenAI-compatible relay for Claude when URL targets /chat/completions or /openai", async () => {
    const requests: Array<{ url: string; init?: RequestInit }> = [];
    globalThis.fetch = mock(async (url: string | URL | Request, init?: RequestInit) => {
      requests.push({ url: String(url), init });
      return new Response(JSON.stringify({
        choices: [{ message: { content: "Relay Claude reply" } }],
      }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    const { executeExternalAI } = await import("../ai");
    const reply = await executeExternalAI(
      {
        provider: "claude",
        model: "claude-sonnet-4-5",
        api_key: "sk-relay",
        api_url: "https://relay.example.com/openai/v1",
      },
      [
        { role: "system", content: "You are concise." },
        { role: "user", content: "Hi" },
      ],
    );

    expect(reply).toBe("Relay Claude reply");
    expect(requests[0].url).toBe("https://relay.example.com/openai/v1/chat/completions");
    const headers = requests[0].init?.headers as Record<string, string>;
    expect(headers["Authorization"]).toBe("Bearer sk-relay");
  });
});

describe("fetchExternalAIModels", () => {
  it("builds model endpoints accurately for Gemini, Zhipu, OpenAI, and Anthropic", async () => {
    const captured: Array<{ url: string; headers: Record<string, string> }> = [];
    globalThis.fetch = mock(async (url: string | URL | Request, init?: RequestInit) => {
      const urlStr = String(url);
      captured.push({
        url: urlStr,
        headers: (init?.headers || {}) as Record<string, string>,
      });

      if (urlStr.includes("generativelanguage.googleapis.com/v1beta/models")) {
        return new Response(JSON.stringify({
          models: [{ name: "models/gemini-2.5-flash" }],
        }), { status: 200 });
      }

      return new Response(JSON.stringify({
        data: [{ id: "model-a" }],
      }), { status: 200 });
    }) as typeof fetch;

    const { fetchExternalAIModels } = await import("../ai");

    await fetchExternalAIModels("gemini", "https://generativelanguage.googleapis.com/v1beta/openai", "gm-key");
    await fetchExternalAIModels("zhipu", "https://open.bigmodel.cn/api/paas/v4", "zp-key");
    await fetchExternalAIModels("openai", "https://api.openai.com/v1", "oa-key");
    await fetchExternalAIModels("claude", "https://api.anthropic.com/v1", "ant-key");
    const nativeGeminiModels = await fetchExternalAIModels(
      "gemini",
      "https://generativelanguage.googleapis.com/v1beta",
      "gm-native-key",
    );

    expect(captured[0].url).toBe("https://generativelanguage.googleapis.com/v1beta/openai/models");
    expect(captured[0].headers["Authorization"]).toBe("Bearer gm-key");

    expect(captured[1].url).toBe("https://open.bigmodel.cn/api/paas/v4/models");
    expect(captured[1].headers["Authorization"]).toBe("Bearer zp-key");

    expect(captured[2].url).toBe("https://api.openai.com/v1/models");
    expect(captured[2].headers["Authorization"]).toBe("Bearer oa-key");

    expect(captured[3].url).toBe("https://api.anthropic.com/v1/models");
    expect(captured[3].headers["x-api-key"]).toBe("ant-key");
    expect(captured[3].headers["anthropic-version"]).toBe("2023-06-01");

    expect(captured[4].url).toBe("https://generativelanguage.googleapis.com/v1beta/models");
    expect(captured[4].headers["x-goog-api-key"]).toBe("gm-native-key");
    expect(nativeGeminiModels).toEqual(["gemini-2.5-flash"]);
  });

  it("strips accidental Bearer prefix from apiKey, uses OpenAI Bearer for custom /v1 Gemini relays, and normalizes :generateContent URLs", async () => {
    const captured: Array<{ url: string; headers: Record<string, string> }> = [];
    globalThis.fetch = mock(async (url: string | URL | Request, init?: RequestInit) => {
      const urlStr = String(url);
      const headers = (init?.headers || {}) as Record<string, string>;
      captured.push({ url: urlStr, headers });

      // Simulate custom non-Google /v1beta relay rejecting x-goog-api-key with 401 and accepting Authorization Bearer
      if (urlStr === "https://custom-gemini-relay.example.com/v1beta/models" && headers["x-goog-api-key"]) {
        return new Response(JSON.stringify({ error: "Missing bearer token" }), { status: 401 });
      }
      if (urlStr === "https://generativelanguage.googleapis.com/v1beta/models") {
        return new Response(JSON.stringify({ models: [{ name: "models/gemini-2.5-flash" }] }), { status: 200 });
      }
      return new Response(JSON.stringify({ data: [{ id: "gemini-2.5-pro" }] }), { status: 200 });
    }) as typeof fetch;

    const { fetchExternalAIModels, isGeminiNativeEndpoint, normalizeModelsEndpoint } = await import("../ai");

    expect(isGeminiNativeEndpoint("gemini", "https://relay.example.com/v1")).toBe(false);
    expect(isGeminiNativeEndpoint("gemini", "https://generativelanguage.googleapis.com/v1beta")).toBe(true);
    expect(
      normalizeModelsEndpoint("gemini", "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent")
    ).toBe("https://generativelanguage.googleapis.com/v1beta/models");

    // 1. Custom OpenAI-compat relay ending in /v1 with provider=gemini + pasted "Bearer " prefix
    const relayModels = await fetchExternalAIModels("gemini", "https://relay.example.com/v1", "Bearer sk-relay-123");
    expect(relayModels).toEqual(["gemini-2.5-pro"]);
    expect(captured[0].url).toBe("https://relay.example.com/v1/models");
    expect(captured[0].headers["Authorization"]).toBe("Bearer sk-relay-123");
    expect(captured[0].headers["x-goog-api-key"]).toBeUndefined();

    // 2. Non-Google /v1beta relay falling back to Bearer when x-goog-api-key returns 401
    const betaRelayModels = await fetchExternalAIModels(
      "gemini",
      "https://custom-gemini-relay.example.com/v1beta",
      "Bearer sk-beta-key"
    );
    expect(betaRelayModels).toEqual(["gemini-2.5-pro"]);
    expect(captured[2].headers["Authorization"]).toBe("Bearer sk-beta-key");

    // 3. Google native URL with pasted Bearer prefix strips Bearer before x-goog-api-key
    const nativeModels = await fetchExternalAIModels(
      "gemini",
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
      "Bearer AIzaSyTestKey"
    );
    expect(nativeModels).toEqual(["gemini-2.5-flash"]);
    expect(captured[3].url).toBe("https://generativelanguage.googleapis.com/v1beta/models");
    expect(captured[3].headers["x-goog-api-key"]).toBe("AIzaSyTestKey");
  });

  it("trims, deduplicates, tolerates null/blank entries, and cleans models/ prefix in fetchExternalAIModels", async () => {
    globalThis.fetch = mock(async () =>
      new Response(
        JSON.stringify({
          data: [
            null,
            { id: "  " , name: " fallback-model " },
            { id: " gpt-4o-mini " },
            { id: "gpt-4o-mini" },
            " claude-sonnet-4-5 ",
            { id: "" },
          ],
        }),
        { status: 200 },
      ),
    ) as typeof fetch;

    const { fetchExternalAIModels } = await import("../ai");
    const models = await fetchExternalAIModels("openai", "https://relay.example.com/v1", "sk-test");
    expect(models).toEqual(["claude-sonnet-4-5", "fallback-model", "gpt-4o-mini"]);
  });
});

describe("interactive AI tools (executeAIChat & runAIPipelineProcess)", () => {
  it("runs when auto-summary is disabled if external or worker-ai credentials are ready, while keeping generateAISummaryResult skipped", async () => {
    globalThis.fetch = mock(async () =>
      new Response(
        JSON.stringify({
          choices: [{ message: { content: "精炼后的简体中文结果" } }],
        }),
        { status: 200 },
      ),
    ) as typeof fetch;

    const { executeAIChat, generateAISummaryResult, runAIPipelineProcess } = await import("../ai");
    const externalConfigured = createAIConfigReader({
      enabled: false,
      provider: "openai",
      model: "gpt-4o-mini",
      api_key: "sk-configured-key",
      api_url: "https://api.openai.com/v1",
    });
    const emptyEnv = {} as unknown as Env;

    // 1. Automatic publish summary remains skipped when ai_summary.enabled=false
    const summaryRes = await generateAISummaryResult(emptyEnv, externalConfigured, "测试文章内容");
    expect(summaryRes.skipped).toBe(true);
    expect(summaryRes.summary).toBeNull();

    // 2. Manual interactive AI chat & pipeline work immediately with external provider
    const chatRes = await executeAIChat(emptyEnv, externalConfigured, [{ role: "user", content: "提炼简介" }]);
    expect(chatRes.success).toBe(true);
    expect(chatRes.reply).toBe("精炼后的简体中文结果");

    const pipelineRes = await runAIPipelineProcess(emptyEnv, externalConfigured, "原始文章内容", ["summary"]);
    expect(pipelineRes.success).toBe(true);
    expect(pipelineRes.summary).toBe("精炼后的简体中文结果");

    // 3. Workers AI with valid env.AI binding also works when auto-summary is disabled
    const workerAiConfigured = createAIConfigReader({
      enabled: false,
      provider: "worker-ai",
      model: "llama-3-8b",
      api_key: "",
      api_url: "",
    });
    const workerEnv = {
      AI: {
        run: mock(async () => ({ response: "Workers AI 提炼结果" })),
      },
    } as unknown as Env;
    const workerChatRes = await executeAIChat(workerEnv, workerAiConfigured, [{ role: "user", content: "hi" }]);
    expect(workerChatRes.success).toBe(true);
    expect(workerChatRes.reply).toBe("Workers AI 提炼结果");

    // 4. Unconfigured external provider (empty api_key) gives clear guidance for both chat & pipeline
    const missingKeyConfig = createAIConfigReader({
      enabled: false,
      provider: "openai",
      model: "gpt-4o-mini",
      api_key: "",
      api_url: "https://api.openai.com/v1",
    });
    const missingKeyChat = await executeAIChat(emptyEnv, missingKeyConfig, [{ role: "user", content: "hi" }]);
    expect(missingKeyChat.success).toBe(false);
    expect(missingKeyChat.error).toContain("API Key");
    expect(missingKeyChat.error).toContain("工作台「智能助手」");

    const missingKeyPipeline = await runAIPipelineProcess(emptyEnv, missingKeyConfig, "正文", ["summary"]);
    expect(missingKeyPipeline.success).toBe(false);
    expect(missingKeyPipeline.error).toContain("工作台「智能助手」");

    // 5. Missing model & missing Workers AI binding produce clear actionable errors
    const missingModelConfig = createAIConfigReader({
      enabled: false,
      provider: "openai",
      model: "  ",
      api_key: "sk-configured-key",
      api_url: "https://api.openai.com/v1",
    });
    const missingModelRes = await executeAIChat(emptyEnv, missingModelConfig, [{ role: "user", content: "hi" }]);
    expect(missingModelRes.success).toBe(false);
    expect(missingModelRes.error).toContain("模型");
    expect(missingModelRes.error).toContain("工作台「智能助手」");

    const missingBindingRes = await executeAIChat(emptyEnv, workerAiConfigured, [{ role: "user", content: "hi" }]);
    expect(missingBindingRes.success).toBe(false);
    expect(missingBindingRes.error).toContain("Workers AI");
    expect(missingBindingRes.error).toContain("工作台「智能助手」");
  });

  it("ignores Gemini thought parts, extracts OpenAI array text blocks, and rejects thinking-only replies instead of returning empty success", async () => {
    const { executeAIChat } = await import("../ai");
    const emptyEnv = {} as unknown as Env;

    // 1. Gemini native endpoint returning English thought:true part before Chinese answer
    globalThis.fetch = mock(async () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    thought: true,
                    text: "Let me analyze the website in English first and formulate a concise Chinese description.",
                  },
                  { text: "专注云原生与开源基础设施的技术博客" },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      ),
    ) as typeof fetch;

    const geminiConfig = createAIConfigReader({
      enabled: false,
      provider: "gemini",
      model: "gemini-2.5-flash",
      api_key: "gm-key",
      api_url: "https://generativelanguage.googleapis.com/v1beta",
    });
    const geminiRes = await executeAIChat(emptyEnv, geminiConfig, [{ role: "user", content: "提炼简介" }]);
    expect(geminiRes.success).toBe(true);
    expect(geminiRes.reply).toBe("专注云原生与开源基础设施的技术博客");

    // 2. OpenAI-compatible relay returning array content blocks
    globalThis.fetch = mock(async () =>
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: [
                  { type: "thinking", text: "internal english reasoning" },
                  { type: "text", text: "极简开源服务器状态监控与探针面板" },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      ),
    ) as typeof fetch;

    const openaiConfig = createAIConfigReader({
      enabled: false,
      provider: "openai",
      model: "gpt-4o-mini",
      api_key: "sk-key",
      api_url: "https://relay.example.com/v1",
    });
    const arrayRes = await executeAIChat(emptyEnv, openaiConfig, [{ role: "user", content: "提炼简介" }]);
    expect(arrayRes.success).toBe(true);
    expect(arrayRes.reply).toBe("极简开源服务器状态监控与探针面板");

    // 3. Unclosed <think> / <thought> reply must return success:false (never success:true with empty reply)
    globalThis.fetch = mock(async () =>
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: "<think>Long English reasoning truncated at max_tokens before answer",
              },
            },
          ],
        }),
        { status: 200 },
      ),
    ) as typeof fetch;

    const truncatedRes = await executeAIChat(emptyEnv, openaiConfig, [{ role: "user", content: "提炼简介" }]);
    expect(truncatedRes.success).toBe(false);
    expect(truncatedRes.reply).toBe("");
    expect(truncatedRes.error).toContain("思考过程");

    // 4. Gemini thought-only truncated response must NOT leak raw English thought text
    globalThis.fetch = mock(async () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ thought: true, text: "Only English thinking without final text" }],
              },
            },
          ],
        }),
        { status: 200 },
      ),
    ) as typeof fetch;

    const geminiThoughtOnlyRes = await executeAIChat(emptyEnv, geminiConfig, [{ role: "user", content: "提炼简介" }]);
    expect(geminiThoughtOnlyRes.success).toBe(false);
    expect(geminiThoughtOnlyRes.reply).toBe("");
    expect(geminiThoughtOnlyRes.error).toContain("思考过程");

    // 5. <thought>...</thought> tags are stripped cleanly before returning final Chinese text
    globalThis.fetch = mock(async () =>
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: "<thought>internal plan</thought>面向全栈开发者的云原生实战博客",
              },
            },
          ],
        }),
        { status: 200 },
      ),
    ) as typeof fetch;

    const thoughtTagRes = await executeAIChat(emptyEnv, openaiConfig, [{ role: "user", content: "提炼简介" }]);
    expect(thoughtTagRes.success).toBe(true);
    expect(thoughtTagRes.reply).toBe("面向全栈开发者的云原生实战博客");
  });
});

describe("ConfigService AI stored key fallback & prompt_presets persistence", () => {
  it("reuses stored dbConfig api_key when /test-ai or /ai/models receives omitted, empty, or masked key", async () => {
    const { app, sqlite, serverConfig } = await setupTestApp(ConfigService);
    createTestUser(sqlite);
    try {
      await serverConfig.set("ai_summary.enabled", "true", false);
      await serverConfig.set("ai_summary.provider", "gemini", false);
      await serverConfig.set("ai_summary.model", "gemini-2.5-flash", false);
      await serverConfig.set("ai_summary.api_url", "https://generativelanguage.googleapis.com/v1beta/openai", false);
      await serverConfig.set("ai_summary.api_key", "stored-secret-key", false);
      await serverConfig.save();

      const requests: Array<{ url: string; auth?: string }> = [];
      globalThis.fetch = mock(async (url: string | URL | Request, init?: RequestInit) => {
        const headers = (init?.headers || {}) as Record<string, string>;
        requests.push({ url: String(url), auth: headers["Authorization"] });
        if (String(url).endsWith("/models")) {
          return new Response(JSON.stringify({ data: [{ id: "gemini-2.5-flash" }] }), { status: 200 });
        }
        return new Response(JSON.stringify({ choices: [{ message: { content: "ok" } }] }), { status: 200 });
      }) as typeof fetch;

      // 1. /ai/models with masked key and empty api_url
      const modelsRes = await app.request("/ai/models", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer mock_token_1",
        },
        body: JSON.stringify({
          provider: "gemini",
          api_url: "",
          api_key: "••••••••",
        }),
      });
      expect(modelsRes.status).toBe(200);
      const modelsData = await modelsRes.json() as { success: boolean; models: string[] };
      expect(modelsData.success).toBe(true);
      expect(modelsData.models).toEqual(["gemini-2.5-flash"]);
      expect(requests[0].auth).toBe("Bearer stored-secret-key");
      expect(requests[0].url).toBe("https://generativelanguage.googleapis.com/v1beta/openai/models");

      // 2. /test-ai with empty string api_key
      const testRes = await app.request("/test-ai", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer mock_token_1",
        },
        body: JSON.stringify({
          provider: "gemini",
          model: "gemini-2.5-flash",
          api_key: "",
        }),
      });
      expect(testRes.status).toBe(200);
      const testData = await testRes.json() as { success: boolean; response?: string };
      expect(testData.success).toBe(true);
      expect(requests[1].auth).toBe("Bearer stored-secret-key");
    } finally {
      cleanupTestDB(sqlite);
    }
  });

  it("persists and returns ai_summary.prompt_presets across server config endpoints", async () => {
    const { app, sqlite } = await setupTestApp(ConfigService);
    createTestUser(sqlite);
    try {
      const presetsJson = JSON.stringify([
        { id: "p1", name: "Preset 1", stage: "custom", stageLabel: "Custom", enabled: true, prompt: "Be concise" },
      ]);

      const postRes = await app.request("/server", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer mock_token_1",
        },
        body: JSON.stringify({
          "ai_summary.prompt_presets": presetsJson,
          "ai_summary.prompt_friend": "自定义星邻简介提炼指令",
        }),
      });
      expect(postRes.status).toBe(200);

      const getRes = await app.request("/server", {
        method: "GET",
        headers: {
          Authorization: "Bearer mock_token_1",
        },
      });
      expect(getRes.status).toBe(200);
      const data = await getRes.json() as Record<string, unknown>;
      expect(data["ai_summary.prompt_presets"]).toBe(presetsJson);
      expect(data["ai_summary.prompt_friend"]).toBe("自定义星邻简介提炼指令");
    } finally {
      cleanupTestDB(sqlite);
    }
  });
});
