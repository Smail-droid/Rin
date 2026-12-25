import { Hono } from "hono";
import { wrapTime } from "hono/timing";
import type { AppContext } from "../core/hono-types";
import { adminOnly } from "../core/route-boundaries";
import { count, eq } from "drizzle-orm";
import { comments, feeds, moments } from "../db/schema";
import { setAIConfig, getAIConfig } from "../utils/db-config";
import { executeAIChat, runAIPipelineProcess, testAIModel, fetchExternalAIModels } from "../utils/ai";
import { notify } from "../utils/webhook";
import {
    buildCombinedConfigResponse,
    buildClientConfigResponse,
    buildServerConfigResponse,
    isConfigType,
    persistRegularConfig,
    resolveWebhookConfig,
    splitConfigPayload,
} from "./config-helpers";
import { buildHealthCheckResponse } from "./config-health";
import { buildQueueStatusResponse, cancelQueueStatusTask, deleteQueueStatusTask, retryQueueStatusTask } from "./config-queue-status";
import {
    SEO_AUTO_PUSH_KEY,
    SEO_BAIDU_SITE_KEY,
    SEO_BAIDU_TOKEN_KEY,
    SEO_CANONICAL_URL_KEY,
    buildSeoStatusPayload,
    ensureIndexNowKey,
    executeSeoPush,
    invalidateSitemapAndRssCache,
    isPublicIndexableBaseUrl,
    normalizeSeoOrigin,
    runSeoDiagnostics,
} from "./seo";
import { profileAsync } from "../core/server-timing";
import { hasMirrorStorageConfigured, isLocalMirroredMediaUrl, mirrorExternalImageUrl } from "../utils/media-mirror";
import {
    applyBlurhashCompatUpdate,
    buildCompatTasksResponse,
    listBlurhashCompatCandidates,
    runCompatAISummaryBackfill,
} from "./config-compat-tasks";

const MASKED_API_KEY = "••••••••";

function resolveApiKeyOverride(bodyApiKey: unknown, storedApiKey: string, allowStoredFallback = true): string {
    if (typeof bodyApiKey === "string") {
        const trimmed = bodyApiKey.trim().replace(/^["']|["']$/g, "");
        if (trimmed.length > 0 && trimmed !== MASKED_API_KEY) {
            return trimmed;
        }
    }
    return allowStoredFallback ? storedApiKey : "";
}

function resolveApiUrlOverride(
    bodyApiUrl: unknown,
    resolvedProvider: string,
    storedProvider: string,
    storedApiUrl: string,
): string {
    if (typeof bodyApiUrl === "string" && bodyApiUrl.trim().length > 0) {
        return bodyApiUrl.trim();
    }
    if (resolvedProvider === storedProvider && storedApiUrl.trim().length > 0) {
        return storedApiUrl.trim();
    }
    return "";
}

const AUTO_MIRROR_CLIENT_MEDIA_KEYS = [
    "site.avatar",
    "workbench.orbCustomUrl",
    "page.header.banner_url",
] as const;

async function mirrorClientConfigMediaFields(
    env: Env | undefined,
    updates: Record<string, unknown>,
): Promise<Record<string, unknown>> {
    if (!hasMirrorStorageConfigured(env) || !updates || Object.keys(updates).length === 0) {
        return updates;
    }

    const next = { ...updates };
    for (const key of AUTO_MIRROR_CLIENT_MEDIA_KEYS) {
        const val = next[key];
        if (typeof val === "string" && val.trim() && !isLocalMirroredMediaUrl(val, env)) {
            const res = await mirrorExternalImageUrl(env, val.trim(), {
                keyPrefix: key.replace(/[^a-z0-9]/gi, "_"),
                folder: "avatars",
                timeoutMs: 2500,
            });
            if (res.mirrored && res.url) {
                next[key] = res.url;
            }
        }
    }

    const rawAbout = next["about.profile_config"];
    if (typeof rawAbout === "string" && rawAbout.trim()) {
        try {
            const parsed = JSON.parse(rawAbout) as Record<string, unknown>;
            if (
                parsed &&
                typeof parsed === "object" &&
                typeof parsed.customAvatar === "string" &&
                parsed.customAvatar.trim() &&
                !isLocalMirroredMediaUrl(parsed.customAvatar, env)
            ) {
                const res = await mirrorExternalImageUrl(env, parsed.customAvatar.trim(), {
                    keyPrefix: "about_avatar",
                    folder: "avatars",
                    timeoutMs: 2500,
                });
                if (res.mirrored && res.url) {
                    parsed.customAvatar = res.url;
                    next["about.profile_config"] = JSON.stringify(parsed);
                }
            }
        } catch {
            // Ignore malformed JSON string so config validation handles it normally
        }
    }

    return next;
}

export function ConfigService(): Hono {
    const app = new Hono();

    function serializeBootstrapScript(config: Record<string, unknown>) {
        const serialized = JSON.stringify(config)
            .replace(/</g, "\\u003C")
            .replace(/>/g, "\\u003E")
            .replace(/&/g, "\\u0026")
            .replace(/\u2028/g, "\\u2028")
            .replace(/\u2029/g, "\\u2029");

        return `globalThis.__RIN_CLIENT_CONFIG__=${serialized};`;
    }

    // GET /config/dashboard/stats - 全站真实指标实时统计 (文章/草稿/动态/评论/R2文件与容量)
    app.get('/dashboard/stats', adminOnly(async (c: AppContext) => {
        const db = c.get('db');
        const env = c.get('env');

        try {
            const [
                totalFeedsRes,
                publicFeedsRes,
                draftFeedsRes,
                momentsRes,
                totalCommentsRes,
                pendingCommentsRes,
            ] = await Promise.all([
                db.select({ count: count() }).from(feeds),
                db.select({ count: count() }).from(feeds).where(eq(feeds.draft, 0)),
                db.select({ count: count() }).from(feeds).where(eq(feeds.draft, 1)),
                db.select({ count: count() }).from(moments),
                db.select({ count: count() }).from(comments),
                db.select({ count: count() }).from(comments).where(eq(comments.approved, 0)),
            ]);

            let r2ObjectsCount = 0;
            let r2TotalBytes = 0;
            let r2Status = "未配置";

            if (env.R2_BUCKET) {
                try {
                    const r2Listing = await env.R2_BUCKET.list({ limit: 500 });
                    r2ObjectsCount = r2Listing.objects.length;
                    r2TotalBytes = r2Listing.objects.reduce((acc, obj) => acc + (obj.size || 0), 0);
                    r2Status = "已连接正常";
                } catch {
                    r2Status = "连接异常";
                }
            }

            return c.json({
                feeds: {
                    total: totalFeedsRes[0]?.count || 0,
                    published: publicFeedsRes[0]?.count || 0,
                    draft: draftFeedsRes[0]?.count || 0,
                },
                moments: momentsRes[0]?.count || 0,
                comments: {
                    total: totalCommentsRes[0]?.count || 0,
                    pending: pendingCommentsRes[0]?.count || 0,
                },
                storage: {
                    count: r2ObjectsCount,
                    totalBytes: r2TotalBytes,
                    status: r2Status,
                },
            });
        } catch (error: any) {
            return c.text(`Dashboard stats error: ${error?.message || String(error)}`, 500);
        }
    }));

    // POST /config/test-ai - Test AI model configuration
    // NOTE: Must be defined BEFORE /:type route to avoid being captured as a type parameter
    app.post('/test-ai', adminOnly(async (c: AppContext) => {
        const env = c.get('env');
        const serverConfig = c.get('serverConfig');
        const body = await wrapTime(c, 'request_body', c.req.json());

        // Get current AI config from database
        const config = await wrapTime(c, 'ai_config', getAIConfig(serverConfig));

        // Build test config with overrides (never reuse stored key from a different provider)
        const provider = body.provider || config.provider;
        const allowStoredKey = provider === config.provider;
        const resolvedApiKey = resolveApiKeyOverride(body.api_key, config.api_key, allowStoredKey);
        if (provider !== "worker-ai" && !resolvedApiKey) {
            return c.json({
                success: false,
                error: allowStoredKey
                    ? "请先填写 API Key"
                    : `已切换服务商为 ${provider}，请先填写该服务商的 API Key`,
            });
        }
        const testConfig = {
            provider,
            model: body.model || config.model,
            api_url: resolveApiUrlOverride(body.api_url, provider, config.provider, config.api_url),
            api_key: resolvedApiKey,
        };

        // Test prompt
        const testPrompt = body.testPrompt || "Hello! This is a test message. Please respond with a simple greeting.";

        // Use unified test function
        const result = await wrapTime(c, 'ai_test', testAIModel(env, testConfig, testPrompt));
        return c.json(result);
    }, { format: 'json' }));

    // Fetch remote model list from OpenAI-compatible /models endpoint (admin only)
    app.post('/ai/models', adminOnly(async (c: AppContext) => {
        const body: any = await c.req.json().catch(() => ({}));
        const serverConfig = c.get('serverConfig');
        const dbConfig = await getAIConfig(serverConfig);
        const provider = body.provider || dbConfig.provider;
        const allowStoredKey = provider === dbConfig.provider;
        const apiUrl = resolveApiUrlOverride(body.api_url, provider, dbConfig.provider, dbConfig.api_url);
        const apiKey = resolveApiKeyOverride(body.api_key, dbConfig.api_key, allowStoredKey);

        if (provider !== "worker-ai" && !apiKey) {
            return c.json({
                success: false,
                error: allowStoredKey
                    ? "请先填写 API Key"
                    : `已切换服务商为 ${provider}，请先填写该服务商的 API Key 后再拉取模型`,
            }, 400);
        }

        try {
            const models = await fetchExternalAIModels(provider, apiUrl, apiKey);
            return c.json({ success: true, models });
        } catch (err: any) {
            return c.json({ success: false, error: err.message || String(err) }, 400);
        }
    }));

    // Run AI multi-stage pipeline on article content (admin only)
    app.post('/ai/pipeline', adminOnly(async (c: AppContext) => {
        const env = c.get('env');
        const serverConfig = c.get('serverConfig');
        const body = await c.req.json<{ content?: string; stages?: string[] }>().catch(() => ({ content: "", stages: undefined }));
        const content = body.content || "";
        if (!content.trim()) {
            return c.json({ success: false, result: "", error: "文章内容不能为空" }, 400);
        }

        const result = await wrapTime(
            c,
            'ai_pipeline_process',
            runAIPipelineProcess(env, serverConfig, content, body.stages)
        );
        return c.json(result);
    }));

    // AI Interactive Chat Assistant (admin only)
    app.post('/ai/chat', adminOnly(async (c: AppContext) => {
        const env = c.get('env');
        const serverConfig = c.get('serverConfig');
        const body = await c.req.json<{ messages: { role: "system" | "user" | "assistant"; content: string }[] }>().catch(() => ({ messages: [] }));
        if (!body.messages || !Array.isArray(body.messages) || body.messages.length === 0) {
            return c.json({ success: false, reply: "", error: "消息列表不能为空" }, 400);
        }

        const result = await wrapTime(
            c,
            'ai_chat_process',
            executeAIChat(env, serverConfig, body.messages)
        );
        return c.json(result);
    }));

    app.post('/test-webhook', adminOnly(async (c: AppContext) => {
        const env = c.get('env');
        const serverConfig = c.get('serverConfig');
        const body = await wrapTime(c, 'request_body', c.req.json()) as {
            webhook_url?: string;
            "webhook.method"?: string;
            "webhook.content_type"?: string;
            "webhook.headers"?: string;
            "webhook.body_template"?: string;
            test_message?: string;
        };

        const {
            webhookUrl,
            webhookMethod: resolvedWebhookMethod,
            webhookContentType: resolvedWebhookContentType,
            webhookHeaders: resolvedWebhookHeaders,
            webhookBodyTemplate: resolvedWebhookBodyTemplate,
        } = await wrapTime(c, 'webhook_config', resolveWebhookConfig(serverConfig, env, body));
        const frontendUrl = new URL(c.req.url).origin;
        const testMessage = body.test_message?.trim() || "This is a test webhook message from Rin settings.";

        if (!webhookUrl?.trim()) {
            return c.json({ success: false, error: "Webhook URL is required" }, 400);
        }

        try {
            const response = await wrapTime(c, 'webhook_send', notify(
                    webhookUrl,
                    {
                        event: "webhook.test",
                        message: testMessage,
                        title: "Webhook Test",
                        url: `${frontendUrl}/admin/settings`,
                        username: "admin",
                        content: testMessage,
                        description: "Manual webhook test triggered from settings.",
                    },
                    {
                        method: resolvedWebhookMethod,
                        contentType: resolvedWebhookContentType,
                        headers: resolvedWebhookHeaders,
                        bodyTemplate: resolvedWebhookBodyTemplate,
                    },
                ));

            if (!response) {
                return c.json({ success: false, error: "Webhook request was not sent" }, 400);
            }

            if (!response.ok) {
                const details = await response.text();
                return c.json({
                    success: false,
                    error: `Webhook test failed with status ${response.status}`,
                    details,
                }, 400);
            }

            return c.json({ success: true });
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            return c.json({ success: false, error: message }, 400);
        }
    }, { format: 'json' }));

    // GET /config
    app.get('/', adminOnly(async (c: AppContext) => {
        const serverConfig = c.get('serverConfig');
        const clientConfig = c.get('clientConfig');
        const env = c.get('env');

        return c.json(await wrapTime(c, 'config_response', buildCombinedConfigResponse(clientConfig, serverConfig, env)));
    }));

    // GET /config/health
    app.get('/health', adminOnly(async (c: AppContext) => {
        const serverConfig = c.get('serverConfig');
        const clientConfig = c.get('clientConfig');
        const env = c.get('env');

        return c.json(await wrapTime(c, 'health_check', buildHealthCheckResponse(clientConfig, serverConfig, env)));
    }));

    // GET /config/seo - 查询全网 SEO 自动推送状态、IndexNow 密钥与百度推送配置
    app.get('/seo', adminOnly(async (c: AppContext) => {
        const env = c.get('env');
        const db = c.get('db');
        const serverConfig = c.get('serverConfig');

        return c.json(await wrapTime(c, 'seo_status', buildSeoStatusPayload(env, db, serverConfig, c.req.url)));
    }));

    // POST /config/seo - 更新自动化推送开关、重置 IndexNow 密钥或设置百度推送 Token
    app.post('/seo', adminOnly(async (c: AppContext) => {
        const env = c.get('env');
        const db = c.get('db');
        const serverConfig = c.get('serverConfig');
        const body: {
            autoPushEnabled?: boolean;
            canonicalUrl?: string;
            regenerateIndexNowKey?: boolean;
            baiduSite?: string;
            baiduToken?: string;
            clearBaiduToken?: boolean;
        } = await c.req.json<{
            autoPushEnabled?: boolean;
            canonicalUrl?: string;
            regenerateIndexNowKey?: boolean;
            baiduSite?: string;
            baiduToken?: string;
            clearBaiduToken?: boolean;
        }>().catch(() => ({}));

        if (typeof body.autoPushEnabled === "boolean") {
            await serverConfig.set(SEO_AUTO_PUSH_KEY, body.autoPushEnabled, false);
        }
        if (typeof body.canonicalUrl === "string") {
            const rawCanonical = body.canonicalUrl.trim();
            if (!rawCanonical) {
                await serverConfig.set(SEO_CANONICAL_URL_KEY, "", false);
            } else {
                const normalizedCanonical = normalizeSeoOrigin(rawCanonical);
                if (!isPublicIndexableBaseUrl(normalizedCanonical)) {
                    return c.json({ error: "规范站点域名必须为有效公网 https:// 域名" }, 400);
                }
                await serverConfig.set(SEO_CANONICAL_URL_KEY, normalizedCanonical, false);
                await invalidateSitemapAndRssCache(env);
            }
        }
        if (body.regenerateIndexNowKey) {
            await ensureIndexNowKey(serverConfig, true);
        }
        if (typeof body.baiduSite === "string") {
            await serverConfig.set(SEO_BAIDU_SITE_KEY, body.baiduSite.trim(), false);
        }
        if (body.clearBaiduToken) {
            await serverConfig.set(SEO_BAIDU_TOKEN_KEY, "", false);
        } else if (typeof body.baiduToken === "string" && body.baiduToken.trim() && body.baiduToken.trim() !== MASKED_API_KEY) {
            await serverConfig.set(SEO_BAIDU_TOKEN_KEY, body.baiduToken.trim(), false);
        }
        await serverConfig.save();

        return c.json(await buildSeoStatusPayload(env, db, serverConfig, c.req.url));
    }));

    // POST /config/seo/push - 一键推送全站或指定 URL 至 IndexNow (Bing/Yandex/Naver)、Google WebSub 与百度
    app.post('/seo/push', adminOnly(async (c: AppContext) => {
        const env = c.get('env');
        const db = c.get('db');
        const serverConfig = c.get('serverConfig');
        const body: {
            mode?: "recent" | "all";
            urls?: string[];
        } = await c.req.json<{
            mode?: "recent" | "all";
            urls?: string[];
        }>().catch(() => ({}));

        await invalidateSitemapAndRssCache(env);
        const summary = await wrapTime(
            c,
            'seo_manual_push',
            executeSeoPush({
                env,
                db,
                serverConfig,
                trigger: "manual",
                mode: body?.mode === "recent" ? "recent" : "all",
                urls: Array.isArray(body?.urls) ? body.urls : undefined,
                requestUrl: c.req.url,
            }),
        );

        return c.json({ success: true, summary });
    }));

    // POST /config/seo/diagnose - 体检规范域名、Sitemap、Robots、RSS/WebSub 与 IndexNow 路由状态
    app.post('/seo/diagnose', adminOnly(async (c: AppContext) => {
        const env = c.get('env');
        const db = c.get('db');
        const serverConfig = c.get('serverConfig');

        return c.json(
            await wrapTime(
                c,
                'seo_diagnose',
                runSeoDiagnostics({ env, db, serverConfig, requestUrl: c.req.url }),
            ),
        );
    }));

    app.get('/queue-status', adminOnly(async (c: AppContext) => {
        const db = c.get('db');
        const env = c.get('env');

        return c.json(await wrapTime(c, 'queue_status', buildQueueStatusResponse(db, env)));
    }));

    app.get('/compat-tasks', adminOnly(async (c: AppContext) => {
        return c.json(await wrapTime(c, 'compat_tasks', buildCompatTasksResponse(c.get('db'), c.get('serverConfig'), c.get('env'))));
    }));

    app.post('/compat-tasks/ai-summary', adminOnly(async (c: AppContext) => {
        try {
            const body = c.req.header('content-type')?.includes('application/json')
                ? await wrapTime(c, 'request_body', c.req.json()) as { force?: boolean }
                : {};
            return c.json(await wrapTime(c, 'compat_ai_summary', runCompatAISummaryBackfill(c.get('db'), c.get('cache'), c.get('serverConfig'), c.get('env'), Boolean(body.force))));
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            return c.text(message, 400);
        }
    }));

    app.get('/compat-tasks/blurhash', adminOnly(async (c: AppContext) => {
        return c.json(await wrapTime(c, 'compat_blurhash_list', listBlurhashCompatCandidates(c.get('db'))));
    }));

    app.post('/compat-tasks/blurhash/:id', adminOnly(async (c: AppContext) => {
        const id = Number(c.req.param('id'));
        if (!Number.isInteger(id) || id <= 0) {
            return c.text('Invalid feed id', 400);
        }

        const body = await wrapTime(c, 'request_body', c.req.json()) as { content?: string };
        if (!body.content) {
            return c.text('Content is required', 400);
        }

        try {
            return c.json(await wrapTime(c, 'compat_blurhash_apply', applyBlurhashCompatUpdate(c.get('db'), c.get('cache'), id, body.content)));
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            const status = message === 'Feed not found' ? 404 : 400;
            return c.text(message, status);
        }
    }));

    app.post('/queue-status/:id/retry', adminOnly(async (c: AppContext) => {
        const id = Number(c.req.param('id'));
        if (!Number.isInteger(id) || id <= 0) {
            return c.text('Invalid feed id', 400);
        }

        try {
            await wrapTime(c, 'queue_retry', retryQueueStatusTask(c.get('db'), c.get('cache'), c.get('serverConfig'), c.get('env'), id));
            return c.json({ success: true });
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            const status = message === 'Feed not found' ? 404 : 400;
            return c.text(message, status);
        }
    }));

    app.post('/queue-status/:id/cancel', adminOnly(async (c: AppContext) => {
        const id = Number(c.req.param('id'));
        if (!Number.isInteger(id) || id <= 0) {
            return c.text('Invalid feed id', 400);
        }

        try {
            await wrapTime(c, 'queue_cancel', cancelQueueStatusTask(c.get('db'), c.get('cache'), id));
            return c.json({ success: true });
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            const status = message === 'Feed not found' ? 404 : 400;
            return c.text(message, status);
        }
    }));

    app.delete('/queue-status/:id', adminOnly(async (c: AppContext) => {
        const id = Number(c.req.param('id'));
        if (!Number.isInteger(id) || id <= 0) {
            return c.text('Invalid feed id', 400);
        }

        try {
            await wrapTime(c, 'queue_delete', deleteQueueStatusTask(c.get('db'), c.get('cache'), id));
            return c.json({ success: true });
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            const status = message === 'Feed not found' ? 404 : 400;
            return c.text(message, status);
        }
    }));

    app.get('/client/bootstrap.js', async (c: AppContext) => {
        const clientConfig = c.get('clientConfig');
        const serverConfig = c.get('serverConfig');
        const env = c.get('env');
        const profile = <T>(name: string, task: () => Promise<T>) => profileAsync(c, name, task);
        const config = await profileAsync(c, 'bootstrap_client_config', () => buildClientConfigResponse(clientConfig, serverConfig, env, profile));
        const script = await profileAsync(c, 'bootstrap_script', () => Promise.resolve(serializeBootstrapScript(config)));

        return new Response(script, {
            status: 200,
            headers: {
                'content-type': 'application/javascript; charset=utf-8',
                'cache-control': 'public, max-age=0, must-revalidate',
            },
        });
    });

    // GET /config/:type
    app.get('/:type', async (c: AppContext) => {
        const admin = c.get('admin');
        const type = c.req.param('type');
        
        if (!isConfigType(type)) {
            return c.text('Invalid type', 400);
        }
        
        if (type === 'server' && !admin) {
            return c.text('Unauthorized', 401);
        }
        
        const serverConfig = c.get('serverConfig');
        const clientConfig = c.get('clientConfig');
        const env = c.get('env');
        
        if (type === 'server') {
            return c.json(await buildServerConfigResponse(serverConfig, env));
        }
        
        return c.json(await buildClientConfigResponse(clientConfig, serverConfig, env));
    });

    // POST /config
    app.post('/', adminOnly(async (c: AppContext) => {
        const serverConfig = c.get('serverConfig');
        const clientConfig = c.get('clientConfig');
        const env = c.get('env');
        const body = await c.req.json() as {
            clientConfig?: Record<string, unknown>;
            serverConfig?: Record<string, unknown>;
        };

        const nextClientConfig = body.clientConfig ?? {};
        const nextServerConfig = body.serverConfig ?? {};

        const { regularConfig: rawRegularClientConfig } = splitConfigPayload(nextClientConfig);
        const { regularConfig: regularServerConfig, aiConfigUpdates } = splitConfigPayload(nextServerConfig);
        const regularClientConfig = await mirrorClientConfigMediaFields(env, rawRegularClientConfig);

        await Promise.all([
            persistRegularConfig(clientConfig, regularClientConfig),
            persistRegularConfig(serverConfig, regularServerConfig),
        ]);

        if (Object.keys(aiConfigUpdates).length > 0) {
            await setAIConfig(serverConfig, aiConfigUpdates);
        }

        return c.json(await buildCombinedConfigResponse(clientConfig, serverConfig, env));
    }));

    // POST /config/:type
    app.post('/:type', adminOnly(async (c: AppContext) => {
        const type = c.req.param('type');
        
        if (!isConfigType(type)) {
            return c.text('Invalid type', 400);
        }
        
        const serverConfig = c.get('serverConfig');
        const clientConfig = c.get('clientConfig');
        const body = await c.req.json();
        const { regularConfig: rawRegularConfig, aiConfigUpdates } = splitConfigPayload(body);
        const env = c.get('env');
        const regularConfig = type === 'client'
            ? await mirrorClientConfigMediaFields(env, rawRegularConfig)
            : rawRegularConfig;

        const config = type === 'server' ? serverConfig : clientConfig;
        await persistRegularConfig(config, regularConfig);
        
        if (Object.keys(aiConfigUpdates).length > 0) {
            await setAIConfig(serverConfig, aiConfigUpdates);
        }
        
        return c.text('OK');
    }));

    // DELETE /config/cache
    app.delete('/cache', adminOnly(async (c: AppContext) => {
        const cache = c.get('cache');
        await cache.clear();
        return c.text('OK');
    }));

    return app;
}
