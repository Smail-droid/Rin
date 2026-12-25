// API Client for Rin - Type-safe HTTP client to replace Eden
// This client provides a clean, type-safe interface for all backend API endpoints

import { getAuthToken } from "../utils/auth";

// Import shared types
import type {
  ApiResponse,
  RequestOptions,
  Feed,
  FeedListResponse,
  TimelineItem,
  CreateFeedRequest,
  UpdateFeedRequest,
  AdjacentFeedResponse,
  UserProfile,
  UpdateProfileRequest,
  Tag,
  TagDetail,
  Comment,
  CreateCommentRequest,
  Friend,
  FriendListResponse,
  CreateFriendRequest,
  UpdateFriendRequest,
  Moment,
  CreateMomentRequest,
  ConfigType,
  ConfigResponse,
  UploadResponse,
  MoveFilesResponse,
  AuthStatus,
  LoginRequest,
  LoginResponse,
} from "@rin/api";

export interface SettingsConfigResponse {
  clientConfig: ConfigResponse;
  serverConfig: ConfigResponse;
}

export interface StorageFileItem {
  key: string;
  size: number;
  uploaded: string;
  contentType: string;
  url: string;
  directory?: string;
}

export interface StorageListResponse {
  files: StorageFileItem[];
  directories?: string[];
  cursor?: string;
  truncated: boolean;
}

export interface ConfigHealthItem {
  id: string;
  title: {
    key: string;
    values?: Record<string, string | number | boolean>;
  };
  status: "success" | "warning" | "danger";
  configured: boolean;
  impact: {
    key: string;
    values?: Record<string, string | number | boolean>;
  };
  summary: {
    key: string;
    values?: Record<string, string | number | boolean>;
  };
  suggestion?: {
    key: string;
    values?: Record<string, string | number | boolean>;
  };
  details?: Array<{
    key: string;
    values?: Record<string, string | number | boolean>;
  }>;
}

export interface ConfigHealthResponse {
  generatedAt: string;
  summary: Record<"success" | "warning" | "danger", number>;
  items: ConfigHealthItem[];
}

export interface QueueStatusItem {
  id: number;
  title: string | null;
  aiSummaryStatus: "idle" | "pending" | "processing" | "completed" | "failed";
  aiSummaryError: string;
  top?: number;
  coverImage?: string | null;
  updatedAt: string;
  createdAt: string;
}

export interface QueueStatusResponse {
  queueConfigured: boolean;
  generatedAt: string;
  summary: Record<"idle" | "pending" | "processing" | "completed" | "failed", number>;
  items: QueueStatusItem[];
}

export interface QueueTaskActionResponse {
  success: boolean;
}

export interface CompatTasksResponse {
  generatedAt: string;
  aiSummary: {
    enabled: boolean;
    queueConfigured: boolean;
    eligible: number;
    forceEligible: number;
  };
  blurhash: {
    eligible: number;
  };
}

export interface SeoEngineResult {
  engine: "indexnow" | "websub" | "baidu";
  label: string;
  ok: boolean;
  skipped?: boolean;
  status: number;
  message: string;
  remain?: number;
  endpoint?: string;
  fallbackUrl?: string;
}

export interface SeoDiagnosticCheck {
  id: "frontend_url" | "sitemap" | "robots" | "rss" | "indexnow_key";
  label: string;
  ok: boolean;
  status: "pass" | "warn" | "fail";
  detail: string;
}

export interface SeoDiagnosticsPayload {
  checkedAt: string;
  baseUrl: string;
  frontendUrlConfigured: boolean;
  hostMatchesFrontendUrl: boolean;
  indexnowCooldownUntil: string | null;
  checks: SeoDiagnosticCheck[];
  gscHints: string[];
}

export interface SeoPushSummary {
  timestamp: string;
  trigger: "auto" | "manual";
  mode: "recent" | "all";
  baseUrl: string;
  urlCount: number;
  sampleUrls: string[];
  engines: {
    indexnow: SeoEngineResult;
    websub: SeoEngineResult;
    baidu: SeoEngineResult;
  };
}

export interface SeoStatusPayload {
  baseUrl: string;
  canonicalUrl?: string;
  frontendUrlConfigured?: boolean;
  frontendUrlEnvConfigured?: boolean;
  isPublicHost: boolean;
  sitemapUrl: string;
  robotsUrl: string;
  rssUrl: string;
  indexableCount: number;
  indexnowKey: string;
  indexnowKeyUrl: string;
  autoPushEnabled: boolean;
  baiduSite: string;
  baiduTokenConfigured: boolean;
  indexnowCooldownUntil?: string | null;
  directBingPingUrl?: string;
  lastPush: SeoPushSummary | null;
}

export interface MirrorMediaResponse {
  success: boolean;
  url: string;
  key?: string;
  mirrored: boolean;
  error?: string;
}

export interface MirrorFriendAvatarsResponse {
  success: boolean;
  total: number;
  migrated: number;
  alreadyLocal: number;
  failed: number;
  failedItems: Array<{ id: number; name: string; avatar: string; nsUid?: string }>;
}

export interface CompatAISummaryActionResponse {
  queued: number;
  skipped: number;
  forced: boolean;
}

export interface CompatBlurhashCandidate {
  id: number;
  title: string | null;
  content: string;
}

export interface CompatBlurhashCandidatesResponse {
  generatedAt: string;
  items: CompatBlurhashCandidate[];
}

export interface CompatBlurhashApplyResponse {
  updated: boolean;
}

// Re-export for external use
export type {
  ApiResponse,
  RequestOptions,
  Feed,
  FeedListResponse,
  TimelineItem,
  CreateFeedRequest,
  UpdateFeedRequest,
  AdjacentFeedResponse,
  UserProfile,
  UpdateProfileRequest,
  Tag,
  TagDetail,
  Comment,
  CreateCommentRequest,
  Friend,
  FriendListResponse,
  CreateFriendRequest,
  UpdateFriendRequest,
  Moment,
  CreateMomentRequest,
  ConfigType,
  ConfigResponse,
  AIConfig,
  UploadResponse,
  AuthStatus,
  LoginRequest,
  LoginResponse,
} from "@rin/api";


/**
 * HTTP client for making API requests
 */
class HttpClient {
  constructor(private baseUrl: string) {}

  private async request<T>(
    method: string,
    path: string,
    body?: unknown,
    options?: RequestOptions
  ): Promise<ApiResponse<T>> {
    const url = `${this.baseUrl}${path}`;
    const headers: Record<string, string> = {
      Accept: "application/json",
      ...options?.headers,
    };

    // Add auth token if available
    const token = getAuthToken();
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }

    if (body !== undefined && !(body instanceof FormData)) {
      headers["Content-Type"] = "application/json";
    }

    try {
      const response = await fetch(url, {
        method,
        headers,
        body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
        credentials: "include",
      });

      // Handle 204 No Content
      if (response.status === 204) {
        return { data: undefined as T };
      }

      if (!response.ok) {
        let errorValue: unknown;
        const responseClone = response.clone();
        try {
          errorValue = await response.json();
        } catch {
          errorValue = await responseClone.text();
        }
        // Extract error message from various formats
        let errorMessage: string;
        if (typeof errorValue === 'string') {
          errorMessage = errorValue;
        } else if (errorValue && typeof errorValue === 'object') {
          // Handle { error: { message: string } } format
          const err = errorValue as any;
          errorMessage = err.error?.message || err.message || err.error || JSON.stringify(errorValue);
        } else {
          errorMessage = String(errorValue ?? response.statusText);
        }
        return {
          error: {
            status: response.status,
            value: errorMessage,
          },
        };
      }

      // Check if response has content
      const contentLength = response.headers.get("content-length");
      if (contentLength === "0") {
        return { data: undefined as T };
      }

      // Try to parse JSON, fallback to text
      const contentType = response.headers.get("content-type");
      if (contentType?.includes("application/json")) {
        const data = await response.json();
        return { data };
      }

      const text = await response.text();
      return { data: text as T };
    } catch (error) {
      return {
        error: {
          status: 0,
          value: error instanceof Error ? error.message : "Network error",
        },
      };
    }
  }

  async get<T>(path: string, options?: RequestOptions): Promise<ApiResponse<T>> {
    return this.request<T>("GET", path, undefined, options);
  }

  async post<T>(path: string, body?: unknown, options?: RequestOptions): Promise<ApiResponse<T>> {
    return this.request<T>("POST", path, body, options);
  }

  async put<T>(path: string, body?: unknown, options?: RequestOptions): Promise<ApiResponse<T>> {
    return this.request<T>("PUT", path, body, options);
  }

  async patch<T>(path: string, body?: unknown, options?: RequestOptions): Promise<ApiResponse<T>> {
    return this.request<T>("PATCH", path, body, options);
  }

  async delete<T>(path: string, body?: unknown, options?: RequestOptions): Promise<ApiResponse<T>> {
    return this.request<T>("DELETE", path, body, options);
  }
}

/**
 * Feed API methods
 */
class FeedAPI {
  constructor(private http: HttpClient) {}

  // GET /api/feed
  async list(params?: { page?: number; limit?: number; type?: 'draft' | 'unlisted' | 'normal' }): Promise<ApiResponse<FeedListResponse>> {
    const searchParams = new URLSearchParams();
    if (params?.page) searchParams.set("page", params.page.toString());
    if (params?.limit) searchParams.set("limit", params.limit.toString());
    if (params?.type) searchParams.set("type", params.type);
    
    const query = searchParams.toString();
    return this.http.get<FeedListResponse>(`/api/feed${query ? `?${query}` : ""}`);
  }

  // GET /api/feed/timeline
  async timeline(): Promise<ApiResponse<TimelineItem[]>> {
    return this.http.get<TimelineItem[]>("/api/feed/timeline");
  }

  // GET /api/feed/:id
  async get(id: number | string): Promise<ApiResponse<Feed>> {
    return this.http.get<Feed>(`/api/feed/${id}`);
  }

  // POST /api/feed
  async create(body: CreateFeedRequest): Promise<ApiResponse<{ insertedId: number }>> {
    return this.http.post<{ insertedId: number }>("/api/feed", body);
  }

  // POST /api/feed/:id
  async update(id: number, body: UpdateFeedRequest): Promise<ApiResponse<void>> {
    return this.http.post<void>(`/api/feed/${id}`, body);
  }

  // DELETE /api/feed/:id
  async delete(id: number): Promise<ApiResponse<void>> {
    return this.http.delete<void>(`/api/feed/${id}`);
  }

  // GET /api/feed/adjacent/:id
  async adjacent(id: number | string): Promise<ApiResponse<AdjacentFeedResponse>> {
    return this.http.get<AdjacentFeedResponse>(`/api/feed/adjacent/${id}`);
  }

  // POST /api/feed/top/:id
  async setTop(id: number, top: number): Promise<ApiResponse<void>> {
    return this.http.post<void>(`/api/feed/top/${id}`, { top });
  }

  // POST /api/feed/cover/:id
  async setCover(id: number, cover: string): Promise<ApiResponse<{ success: boolean; cover: string }>> {
    return this.http.post<{ success: boolean; cover: string }>(`/api/feed/cover/${id}`, { cover });
  }
}

/**
 * Tag API methods
 */
class TagAPI {
  constructor(private http: HttpClient) {}

  // GET /api/tag
  async list(): Promise<ApiResponse<Tag[]>> {
    return this.http.get<Tag[]>("/api/tag");
  }

  // GET /api/tag/:name
  async get(name: string): Promise<ApiResponse<TagDetail>> {
    return this.http.get<TagDetail>(`/api/tag/${encodeURIComponent(name)}`);
  }

  // POST /api/tag
  async create(name: string): Promise<ApiResponse<Tag>> {
    return this.http.post<Tag>("/api/tag", { name });
  }

  // PUT /api/tag/:id
  async update(id: number, name: string): Promise<ApiResponse<Tag>> {
    return this.http.put<Tag>(`/api/tag/${id}`, { name });
  }

  // DELETE /api/tag/:id
  async delete(id: number): Promise<ApiResponse<string>> {
    return this.http.delete<string>(`/api/tag/${id}`);
  }

  // DELETE /api/tag/unlinked
  async deleteUnlinked(): Promise<ApiResponse<{ success: boolean; count: number; deletedIds: number[] }>> {
    return this.http.delete<{ success: boolean; count: number; deletedIds: number[] }>("/api/tag/unlinked");
  }
}

/**
 * Comment API methods
 */
class CommentAPI {
  constructor(private http: HttpClient) {}

  // GET /api/comment/:feed
  async list(feedId: number): Promise<ApiResponse<Comment[]>> {
    return this.http.get<Comment[]>(`/api/comment/${feedId}`);
  }

  // POST /api/comment/:feed
  async create(feedId: number, body: CreateCommentRequest): Promise<ApiResponse<Comment>> {
    return this.http.post<Comment>(`/api/comment/${feedId}`, body);
  }

  // DELETE /api/comment/:id
  async delete(id: number): Promise<ApiResponse<void>> {
    return this.http.delete<void>(`/api/comment/${id}`);
  }
}

/**
 * User API methods
 */
class UserAPI {
  constructor(private http: HttpClient) {}

  // GET /api/user/session
  async session(): Promise<ApiResponse<{ authenticated: boolean; user: UserProfile | null }>> {
    return this.http.get<{ authenticated: boolean; user: UserProfile | null }>("/api/user/session");
  }

  // GET /api/user/profile
  async profile(): Promise<ApiResponse<UserProfile>> {
    return this.http.get<UserProfile>("/api/user/profile");
  }

  // PUT /api/user/profile
  async updateProfile(body: UpdateProfileRequest): Promise<ApiResponse<{ success: boolean }>> {
    return this.http.put<{ success: boolean }>("/api/user/profile", body);
  }

  // POST /api/user/logout
  async logout(): Promise<ApiResponse<void>> {
    return this.http.post<void>("/api/user/logout");
  }
}

/**
 * Friend API methods
 */
class FriendAPI {
  constructor(private http: HttpClient) {}

  // GET /api/friend
  async list(): Promise<ApiResponse<FriendListResponse>> {
    return this.http.get<FriendListResponse>("/api/friend");
  }

  // POST /api/friend/inspect
  async inspect(url: string): Promise<ApiResponse<{ name: string; desc: string; avatar: string; url: string; domain: string; category?: string }>> {
    return this.http.post("/api/friend/inspect", { url });
  }

  // POST /api/friend/apply
  async apply(body: CreateFriendRequest): Promise<ApiResponse<string>> {
    return this.http.post("/api/friend/apply", body);
  }

  // POST /api/friend
  async create(body: CreateFriendRequest): Promise<ApiResponse<Friend>> {
    return this.http.post<Friend>("/api/friend", body);
  }

  // PUT /api/friend/:id
  async update(id: number, body: UpdateFriendRequest): Promise<ApiResponse<Friend>> {
    return this.http.put<Friend>(`/api/friend/${id}`, body);
  }

  // DELETE /api/friend/:id
  async delete(id: number): Promise<ApiResponse<void>> {
    return this.http.delete<void>(`/api/friend/${id}`);
  }

  // POST /api/friend/mirror-avatars
  async mirrorAvatars(body?: {
    friendIds?: number[];
    clientImages?: Record<string, string>;
  }): Promise<ApiResponse<MirrorFriendAvatarsResponse>> {
    return this.http.post<MirrorFriendAvatarsResponse>("/api/friend/mirror-avatars", body || {});
  }
}

/**
 * Moments API methods
 */
class MomentsAPI {
  constructor(private http: HttpClient) {}

  // GET /api/moments
  async list(params?: { page?: number; limit?: number }): Promise<ApiResponse<{ data: Moment[]; hasNext: boolean }>> {
    const searchParams = new URLSearchParams();
    if (params?.page) searchParams.set("page", params.page.toString());
    if (params?.limit) searchParams.set("limit", params.limit.toString());
    
    const query = searchParams.toString();
    return this.http.get<{ data: Moment[]; hasNext: boolean }>(`/api/moments${query ? `?${query}` : ""}`);
  }

  // POST /api/moments
  async create(body: CreateMomentRequest): Promise<ApiResponse<Moment>> {
    return this.http.post<Moment>("/api/moments", body);
  }

  // POST /api/moments/:id
  async update(id: number, body: CreateMomentRequest): Promise<ApiResponse<Moment>> {
    return this.http.post<Moment>(`/api/moments/${id}`, body);
  }

  // DELETE /api/moments/:id
  async delete(id: number): Promise<ApiResponse<void>> {
    return this.http.delete<void>(`/api/moments/${id}`);
  }

  // POST /api/moments/:id/comments
  async createComment(
    momentId: number,
    body: { content: string; guestName?: string; guestEmail?: string }
  ): Promise<ApiResponse<{ id: number; approved: number; message: string }>> {
    return this.http.post<{ id: number; approved: number; message: string }>(
      `/api/moments/${momentId}/comments`,
      body
    );
  }

  // POST /api/moments/:id/comments/:commentId/approve
  async approveComment(
    momentId: number,
    commentId: number
  ): Promise<ApiResponse<{ success: boolean; message: string }>> {
    return this.http.post<{ success: boolean; message: string }>(
      `/api/moments/${momentId}/comments/${commentId}/approve`,
      {}
    );
  }

  // DELETE /api/moments/:id/comments/:commentId
  async deleteComment(
    momentId: number,
    commentId: number
  ): Promise<ApiResponse<{ success: boolean; message: string }>> {
    return this.http.delete<{ success: boolean; message: string }>(
      `/api/moments/${momentId}/comments/${commentId}`
    );
  }
}

/**
 * Config API methods
 */
class ConfigAPI {
  constructor(private http: HttpClient) {}

  // GET /api/config
  async getAll(): Promise<ApiResponse<SettingsConfigResponse>> {
    return this.http.get<SettingsConfigResponse>("/api/config");
  }

  // GET /api/config/:type
  async get(type: ConfigType): Promise<ApiResponse<ConfigResponse>> {
    return this.http.get<ConfigResponse>(`/api/config/${type}`);
  }

  // POST /api/config
  async updateAll(body: SettingsConfigResponse): Promise<ApiResponse<SettingsConfigResponse>> {
    return this.http.post<SettingsConfigResponse>("/api/config", body);
  }

  // POST /api/config/:type
  async update(type: ConfigType, body: Record<string, unknown>): Promise<ApiResponse<void>> {
    return this.http.post<void>(`/api/config/${type}`, body);
  }

  // DELETE /api/config/cache
  async clearCache(): Promise<ApiResponse<void>> {
    return this.http.delete<void>("/api/config/cache");
  }

  // GET /api/config/health
  async getHealth(): Promise<ApiResponse<ConfigHealthResponse>> {
    return this.http.get<ConfigHealthResponse>("/api/config/health");
  }

  // GET /api/config/seo
  async getSeoStatus(): Promise<ApiResponse<SeoStatusPayload>> {
    return this.http.get<SeoStatusPayload>("/api/config/seo");
  }

  // POST /api/config/seo
  async updateSeoConfig(body: {
    autoPushEnabled?: boolean;
    canonicalUrl?: string;
    regenerateIndexNowKey?: boolean;
    baiduSite?: string;
    baiduToken?: string;
    clearBaiduToken?: boolean;
  }): Promise<ApiResponse<SeoStatusPayload>> {
    return this.http.post<SeoStatusPayload>("/api/config/seo", body);
  }

  // POST /api/config/seo/push
  async pushSeoUrls(body?: {
    mode?: "recent" | "all";
    urls?: string[];
  }): Promise<ApiResponse<{ success: boolean; summary: SeoPushSummary }>> {
    return this.http.post<{ success: boolean; summary: SeoPushSummary }>("/api/config/seo/push", body || {});
  }

  // POST /api/config/seo/diagnose
  async diagnoseSeoEndpoints(): Promise<ApiResponse<SeoDiagnosticsPayload>> {
    return this.http.post<SeoDiagnosticsPayload>("/api/config/seo/diagnose", {});
  }

  // GET /api/config/queue-status
  async getQueueStatus(): Promise<ApiResponse<QueueStatusResponse>> {
    return this.http.get<QueueStatusResponse>("/api/config/queue-status");
  }

  async getCompatTasks(): Promise<ApiResponse<CompatTasksResponse>> {
    return this.http.get<CompatTasksResponse>("/api/config/compat-tasks");
  }

  async getDashboardStats(): Promise<ApiResponse<{
    feeds: { total: number; published: number; draft: number };
    moments: number;
    comments: { total: number; pending: number };
    storage: { count: number; totalBytes: number; status: string };
  }>> {
    return this.http.get("/api/config/dashboard/stats");
  }

  async runCompatAISummary(force = false): Promise<ApiResponse<CompatAISummaryActionResponse>> {
    return this.http.post<CompatAISummaryActionResponse>("/api/config/compat-tasks/ai-summary", { force });
  }

  async getCompatBlurhashCandidates(): Promise<ApiResponse<CompatBlurhashCandidatesResponse>> {
    return this.http.get<CompatBlurhashCandidatesResponse>("/api/config/compat-tasks/blurhash");
  }

  async applyCompatBlurhash(feedId: number, content: string): Promise<ApiResponse<CompatBlurhashApplyResponse>> {
    return this.http.post<CompatBlurhashApplyResponse>(`/api/config/compat-tasks/blurhash/${feedId}`, { content });
  }

  async retryQueueTask(feedId: number): Promise<ApiResponse<QueueTaskActionResponse>> {
    return this.http.post<QueueTaskActionResponse>(`/api/config/queue-status/${feedId}/retry`);
  }

  // POST /api/config/queue-status/:feedId/cancel
  async cancelQueueTask(feedId: number): Promise<ApiResponse<QueueTaskActionResponse>> {
    return this.http.post<QueueTaskActionResponse>(`/api/config/queue-status/${feedId}/cancel`);
  }

  async deleteQueueTask(feedId: number): Promise<ApiResponse<QueueTaskActionResponse>> {
    return this.http.delete<QueueTaskActionResponse>(`/api/config/queue-status/${feedId}`);
  }

  // POST /api/config/test-ai - Test AI model configuration
  async testAI(body: {
    provider?: string;
    model?: string;
    api_url?: string;
    api_key?: string;
    testPrompt?: string;
  }): Promise<ApiResponse<{ success: boolean; response?: string; error?: string; details?: string; provider?: string; model?: string }>> {
    return this.http.post<any>("/api/config/test-ai", body);
  }

  // POST /api/config/ai/models - Fetch available models from provider /models endpoint
  async fetchAIModels(body: {
    provider?: string;
    api_url?: string;
    api_key?: string;
  }): Promise<ApiResponse<{ success: boolean; models?: string[]; error?: string }>> {
    return this.http.post<any>("/api/config/ai/models", body);
  }

  // POST /api/config/ai/pipeline - Run multi-stage AI pipeline on article
  async runAIPipeline(body: {
    content: string;
    stages?: string[];
  }): Promise<ApiResponse<{ success: boolean; result: string; summary?: string; error?: string }>> {
    return this.http.post<any>("/api/config/ai/pipeline", body);
  }

  // POST /api/config/ai/chat - AI interactive chat conversation
  async chatAI(body: {
    messages: { role: "system" | "user" | "assistant"; content: string }[];
  }): Promise<ApiResponse<{ success: boolean; reply: string; error?: string }>> {
    return this.http.post<any>("/api/config/ai/chat", body);
  }

  async testWebhook(body: {
    webhook_url?: string;
    "webhook.method"?: string;
    "webhook.content_type"?: string;
    "webhook.headers"?: string;
    "webhook.body_template"?: string;
    test_message?: string;
  }): Promise<ApiResponse<{ success: boolean; error?: string; details?: string }>> {
    return this.http.post("/api/config/test-webhook", body);
  }
}

/**
 * Storage API methods
 */
class StorageAPI {
  constructor(private http: HttpClient) {}

  // POST /api/storage
  async upload(file: File, key?: string, dir?: string): Promise<ApiResponse<UploadResponse>> {
    const formData = new FormData();
    formData.append("file", file);
    if (key) formData.append("key", key);
    if (dir) formData.append("dir", dir);
    
    return this.http.post<UploadResponse>("/api/storage", formData);
  }

  // GET /api/storage/files
  async listFiles(params?: { prefix?: string; cursor?: string; limit?: number; dir?: string }): Promise<ApiResponse<StorageListResponse>> {
    const searchParams = new URLSearchParams();
    if (params?.prefix) searchParams.set("prefix", params.prefix);
    if (params?.cursor) searchParams.set("cursor", params.cursor);
    if (params?.limit) searchParams.set("limit", params.limit.toString());
    if (params?.dir) searchParams.set("dir", params.dir);
    const query = searchParams.toString();
    return this.http.get<StorageListResponse>(`/api/storage/files${query ? `?${query}` : ""}`);
  }

  // GET /api/storage/directories
  async listDirectories(): Promise<
    ApiResponse<{ directories: string[]; counts?: Record<string, number>; totalBytes?: number }>
  > {
    return this.http.get<{
      directories: string[];
      counts?: Record<string, number>;
      totalBytes?: number;
    }>("/api/storage/directories");
  }

  // POST /api/storage/directory
  async createDirectory(name: string): Promise<ApiResponse<{ success: boolean; name: string }>> {
    return this.http.post<{ success: boolean; name: string }>("/api/storage/directory", { name });
  }

  // DELETE /api/storage/directory/:name
  async deleteDirectory(name: string): Promise<ApiResponse<{ success: boolean; deleted: number }>> {
    return this.http.delete<{ success: boolean; deleted: number }>(`/api/storage/directory/${encodeURIComponent(name)}`);
  }

  // POST /api/storage/move
  async moveFiles(keys: string[], targetDir: string): Promise<ApiResponse<MoveFilesResponse>> {
    return this.http.post<MoveFilesResponse>("/api/storage/move", { keys, targetDir });
  }

  // DELETE /api/storage/file/:key
  async deleteFile(key: string): Promise<ApiResponse<{ success: boolean; key: string }>> {
    return this.http.delete<{ success: boolean; key: string }>(`/api/storage/file/${encodeURIComponent(key)}`);
  }

  // DELETE /api/storage/files
  async deleteFiles(keys: string[]): Promise<ApiResponse<{ success: boolean; deleted: number }>> {
    return this.http.delete<{ success: boolean; deleted: number }>("/api/storage/files", { keys });
  }

  // POST /api/storage/mirror
  async mirrorMedia(body: {
    url?: string;
    dataUrl?: string;
    prefix?: string;
    folder?: string;
  }): Promise<ApiResponse<MirrorMediaResponse>> {
    return this.http.post<MirrorMediaResponse>("/api/storage/mirror", body);
  }
}

/**
 * Search API methods
 */
class SearchAPI {
  constructor(private http: HttpClient) {}

  // GET /api/search/:keyword
  async search(keyword: string, params?: { page?: number; limit?: number }): Promise<ApiResponse<FeedListResponse>> {
    const searchParams = new URLSearchParams();
    if (params?.page) searchParams.set("page", params.page.toString());
    if (params?.limit) searchParams.set("limit", params.limit.toString());

    const query = searchParams.toString();
    return this.http.get<FeedListResponse>(`/api/search/${encodeURIComponent(keyword)}${query ? `?${query}` : ""}`);
  }
}

/**
 * Auth API methods
 */
class AuthAPI {
  constructor(private http: HttpClient) {}

  // GET /api/auth/status
  async status(): Promise<ApiResponse<AuthStatus>> {
    return this.http.get<AuthStatus>("/api/auth/status");
  }

  // POST /api/auth/login
  async login(body: LoginRequest): Promise<ApiResponse<LoginResponse>> {
    return this.http.post<LoginResponse>("/api/auth/login", body);
  }
}

/**
 * WordPress Import API methods
 */
class WordPressAPI {
  constructor(private http: HttpClient) {}

  // POST /api/wp
  async import(xml: string): Promise<ApiResponse<{ imported: number }>> {
    return this.http.post<{ imported: number }>("/api/wp", { xml });
  }
}

// ============================================================================
// Main API Client Class
// ============================================================================

export class ApiClient {
  private http: HttpClient;
  feed: FeedAPI;
  tag: TagAPI;
  comment: CommentAPI;
  user: UserAPI;
  friend: FriendAPI;
  moments: MomentsAPI;
  config: ConfigAPI;
  storage: StorageAPI;
  search: SearchAPI;
  auth: AuthAPI;
  wp: WordPressAPI;

  constructor(baseUrl: string) {
    this.http = new HttpClient(baseUrl);
    this.feed = new FeedAPI(this.http);
    this.tag = new TagAPI(this.http);
    this.comment = new CommentAPI(this.http);
    this.user = new UserAPI(this.http);
    this.friend = new FriendAPI(this.http);
    this.moments = new MomentsAPI(this.http);
    this.config = new ConfigAPI(this.http);
    this.storage = new StorageAPI(this.http);
    this.search = new SearchAPI(this.http);
    this.auth = new AuthAPI(this.http);
    this.wp = new WordPressAPI(this.http);
  }
}

// ============================================================================
// Factory Function (Eden-compatible interface)
// ============================================================================

export function createClient(baseUrl: string): ApiClient {
  return new ApiClient(baseUrl);
}

// Default export
export default ApiClient;
