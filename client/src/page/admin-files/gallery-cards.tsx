import { useRef, useState, type DragEvent } from "react";
import type { StorageFileItem } from "../../api/client";
import { formatFileSize, formatLocaleDate, parseUtcDate } from "../../utils/format";

export type FileCategory = "image" | "document" | "video" | "audio" | "archive" | "other";
export type FileTypeFilter = FileCategory | "all";
export type SortOption = "newest" | "oldest" | "largest" | "smallest";
export type UploadWindowFilter = "all" | "latest" | "30m" | "1h" | "3h" | "6h" | "24h" | "7d";
export type CopyFormat = "url" | "html" | "markdown" | "bbcode";
export type GalleryViewMode = "grid" | "list";

export const SORT_OPTIONS: ReadonlyArray<SortOption> = [
    "newest",
    "oldest",
    "largest",
    "smallest",
];

export const UPLOAD_WINDOW_OPTIONS: ReadonlyArray<{
    id: UploadWindowFilter;
    label: string;
    shortLabel: string;
}> = [
    { id: "all", label: "全部时间", shortLabel: "全部" },
    { id: "latest", label: "最近一次", shortLabel: "最近一次" },
    { id: "30m", label: "最近 30 分钟", shortLabel: "30m" },
    { id: "1h", label: "最近 1 小时", shortLabel: "1h" },
    { id: "3h", label: "最近 3 小时", shortLabel: "3h" },
    { id: "6h", label: "最近 6 小时", shortLabel: "6h" },
    { id: "24h", label: "近 24 小时", shortLabel: "24h" },
    { id: "7d", label: "最近 7 天", shortLabel: "7d" },
];

export const LATEST_BATCH_SPAN_MS = 15 * 60_000;

export interface BoxRect {
    left: number;
    top: number;
    right: number;
    bottom: number;
}

export function rectsIntersect(a: BoxRect, b: BoxRect): boolean {
    return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

/**
 * Finds the newest valid upload timestamp (epoch ms) among scoped items.
 */
export function resolveLatestUploadedMs(files: ReadonlyArray<StorageFileItem>): number | null {
    let latest: number | null = null;
    for (const file of files) {
        const dt = parseUtcDate(file.uploaded);
        if (!dt) continue;
        const ms = dt.getTime();
        if (Number.isFinite(ms) && (latest === null || ms > latest)) {
            latest = ms;
        }
    }
    return latest;
}

export const COPY_FORMATS: ReadonlyArray<{
    id: CopyFormat;
    label: string;
    shortLabel: string;
    icon: string;
}> = [
    { id: "url", label: "URL 直链", shortLabel: "URL", icon: "ri-link" },
    { id: "markdown", label: "Markdown", shortLabel: "MD", icon: "ri-markdown-line" },
    { id: "html", label: "HTML", shortLabel: "HTML", icon: "ri-code-s-slash-line" },
    { id: "bbcode", label: "BBCode", shortLabel: "BB", icon: "ri-brackets-line" },
];

/**
 * Type guard validating sort query values from select elements.
 */
export function isSortOption(value: string): value is SortOption {
    return (SORT_OPTIONS as ReadonlyArray<string>).includes(value);
}

/**
 * Type guard validating upload time window values from select elements.
 */
export function isUploadWindowFilter(value: string): value is UploadWindowFilter {
    return UPLOAD_WINDOW_OPTIONS.some((opt) => opt.id === value);
}

/**
 * Evaluates whether a file timestamp falls inside the selected recent-upload window.
 */
export function matchesUploadWindow(
    uploadedRaw: string | null | undefined,
    windowFilter: UploadWindowFilter,
    nowMs = Date.now(),
    latestUploadedMs: number | null = null,
): boolean {
    if (windowFilter === "all") return true;
    const uploadedDate = parseUtcDate(uploadedRaw);
    if (!uploadedDate) return false;
    const uploadedMs = uploadedDate.getTime();
    if (!Number.isFinite(uploadedMs)) return false;

    switch (windowFilter) {
        case "latest":
            if (latestUploadedMs === null || !Number.isFinite(latestUploadedMs)) return false;
            return uploadedMs >= latestUploadedMs - LATEST_BATCH_SPAN_MS;
        case "30m":
            return uploadedMs >= nowMs - 30 * 60_000;
        case "1h":
            return uploadedMs >= nowMs - 1 * 3600_000;
        case "3h":
            return uploadedMs >= nowMs - 3 * 3600_000;
        case "6h":
            return uploadedMs >= nowMs - 6 * 3600_000;
        case "24h":
            return uploadedMs >= nowMs - 24 * 3600_000;
        case "7d":
            return uploadedMs >= nowMs - 7 * 24 * 3600_000;
    }
}

/**
 * Extracts a human-readable error message from unknown API or runtime errors.
 */
export function getErrorMessage(value: unknown, fallback = "未知错误"): string {
    if (typeof value === "string" && value.trim()) {
        return value;
    }
    if (value instanceof Error && value.message.trim()) {
        return value.message;
    }
    if (value && typeof value === "object" && "message" in value) {
        const msg = (value as { message?: unknown }).message;
        if (typeof msg === "string" && msg.trim()) {
            return msg;
        }
    }
    return fallback;
}

/**
 * Copies text to clipboard safely without throwing in restricted contexts.
 */
export async function copyToClipboard(text: string): Promise<boolean> {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch (err) {
        console.warn("Clipboard write failed:", err);
        return false;
    }
}

/**
 * Classifies a stored file into a media category by MIME type or extension.
 */
export function getFileCategory(contentType: string, key: string): FileCategory {
    if (contentType?.startsWith("image/")) return "image";
    if (contentType?.startsWith("video/")) return "video";
    if (contentType?.startsWith("audio/")) return "audio";
    const ext = key.split(".").pop()?.toLowerCase() || "";
    if (["jpg", "jpeg", "png", "gif", "webp", "svg", "bmp", "ico", "avif"].includes(ext)) return "image";
    if (["mp4", "webm", "mkv", "mov", "avi"].includes(ext)) return "video";
    if (["mp3", "wav", "flac", "aac", "ogg", "m4a"].includes(ext)) return "audio";
    if (["zip", "rar", "7z", "tar", "gz", "bz2"].includes(ext)) return "archive";
    if (["pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "md", "csv", "json"].includes(ext)) return "document";
    return "other";
}

/**
 * Generates formatted embed code or raw URL for a stored file item.
 */
export function getCodeForFormat(file: StorageFileItem, format: CopyFormat): string {
    const fileName = file.key.split("/").pop() || file.key;
    const rawUrl = file.url;
    switch (format) {
        case "url":
            return rawUrl;
        case "html":
            return `<img src="${rawUrl}" alt="${fileName}">`;
        case "markdown":
            return `![${fileName}](${rawUrl})`;
        case "bbcode":
            return `[img]${rawUrl}[/img]`;
    }
}

/**
 * Generates newline-joined embed codes or raw URLs for a batch of selected files.
 */
export function getBatchCodeForFormat(
    files: ReadonlyArray<StorageFileItem>,
    format: CopyFormat,
): string {
    return files.map((file) => getCodeForFormat(file, format)).join("\n");
}

function MediaTypeGlyph({ category, ext }: { category: FileCategory; ext: string }) {
    const iconClass =
        category === "video"
            ? "ri-movie-2-line text-sky-500"
            : category === "audio"
            ? "ri-music-2-line text-emerald-500"
            : category === "archive"
            ? "ri-folder-zip-line text-amber-500"
            : category === "document"
            ? "ri-file-text-line text-indigo-500"
            : "ri-file-3-line text-ink-muted";

    return (
        <div className="flex h-full w-full flex-col items-center justify-center rounded-lg bg-canvas/55 text-ink-muted p-3 text-center">
            <i className={`${iconClass} text-3xl mb-1.5`} aria-hidden="true" />
            <span className="rounded-full border border-hairline bg-surface px-2.5 py-0.5 font-mono text-xs font-semibold uppercase tracking-wider text-ink-muted">
                {ext || "FILE"}
            </span>
        </div>
    );
}

export interface GalleryEmptyStateProps {
    hasActiveFilters: boolean;
    onResetFilters: () => void;
}

/**
 * Calm gallery empty state displayed when no assets match current filters.
 */
export function GalleryEmptyState({
    hasActiveFilters,
    onResetFilters,
}: GalleryEmptyStateProps) {
    return (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-hairline bg-surface/50 py-16 px-4 text-center">
            <i className="ri-image-line text-3xl text-ink-muted/60 mb-2.5" aria-hidden="true" />
            <p className="text-xs font-medium text-ink-muted">当前筛选条件下暂无文件</p>
            {hasActiveFilters ? (
                <button
                    type="button"
                    onClick={onResetFilters}
                    className="mt-3.5 inline-flex items-center gap-1.5 rounded-xl border border-hairline bg-surface px-3.5 py-1.5 text-xs font-medium text-ink hover:border-theme/50 hover:text-theme transition cursor-pointer whitespace-nowrap shrink-0"
                >
                    <i className="ri-restart-line text-xs" aria-hidden="true" />
                    <span>查看全部文件</span>
                </button>
            ) : null}
        </div>
    );
}

export interface GalleryUploadTileProps {
    isDragging: boolean;
    isUploading: boolean;
    uploadLabel: string;
    onDragOver: (e: DragEvent<HTMLDivElement>) => void;
    onDragLeave: (e: DragEvent<HTMLDivElement>) => void;
    onDrop: (e: DragEvent<HTMLDivElement>) => void;
    onClick: () => void;
}

/**
 * First-slot exhibition upload card supporting drag-and-drop and click upload.
 */
export function GalleryUploadTile({
    isDragging,
    isUploading,
    uploadLabel,
    onDragOver,
    onDragLeave,
    onDrop,
    onClick,
}: GalleryUploadTileProps) {
    return (
        <div
            role="button"
            tabIndex={0}
            onDragOver={onDragOver}
            onDragLeave={onDragLeave}
            onDrop={onDrop}
            onClick={onClick}
            onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onClick();
                }
            }}
            aria-label={uploadLabel}
            className={`group relative flex flex-col items-center justify-center min-h-[220px] rounded-xl border-2 border-dashed cursor-pointer transition-all duration-200 p-4 select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-theme ${
                isDragging
                    ? "border-theme bg-theme/10 scale-[1.01]"
                    : "border-hairline bg-surface/50 hover:border-theme/60 hover:bg-theme/[0.04]"
            }`}
        >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-canvas border border-hairline text-ink-muted group-hover:text-theme group-hover:border-theme/40 transition-all mb-2.5">
                <i
                    className={`text-xl ${
                        isUploading ? "ri-loader-4-line animate-spin text-theme" : "ri-upload-cloud-2-line"
                    }`}
                    aria-hidden="true"
                />
            </div>
            <span className="font-semibold text-xs text-ink group-hover:text-theme transition-colors text-center">
                {uploadLabel}
            </span>
            <span className="text-xs text-ink-muted mt-1 text-center">
                支持 JPG/PNG/WebP，可直接 Ctrl+V 粘贴
            </span>
        </div>
    );
}

export interface GalleryBatchActionBarProps {
    selectedCount: number;
    copiedFormat: CopyFormat | null;
    onCopyBatch: (format: CopyFormat) => void;
    onInvertSelection: () => void;
    onClearSelection: () => void;
    onMoveSelected: () => void;
    onDeleteSelected: () => void;
}

/**
 * Floating sticky batch workbench bar appearing when assets are selected,
 * uniting batch format copy (URL/MD/HTML/BBCode), album move, and deletion.
 */
export function GalleryBatchActionBar({
    selectedCount,
    copiedFormat,
    onCopyBatch,
    onInvertSelection,
    onClearSelection,
    onMoveSelected,
    onDeleteSelected,
}: GalleryBatchActionBarProps) {
    if (selectedCount <= 0) return null;

    return (
        <div
            data-gallery-batch-bar="true"
            role="region"
            aria-label="批量操作栏"
            className="sticky top-2 z-30 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-theme/30 bg-surface/90 px-3 py-2 backdrop-blur-md shadow-md ani-show-fast select-none"
        >
            <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                    <span className="h-2 w-2 rounded-full bg-theme" />
                    <span className="font-mono tabular-nums">已选 {selectedCount} 项</span>
                </span>
                <button
                    type="button"
                    onClick={onInvertSelection}
                    className="rounded-lg border border-hairline bg-canvas/70 px-2 py-1 text-xs font-medium text-ink-muted hover:border-theme/50 hover:text-ink transition cursor-pointer whitespace-nowrap shrink-0"
                >
                    反选
                </button>
                <button
                    type="button"
                    onClick={onClearSelection}
                    className="rounded-lg border border-hairline bg-canvas/70 px-2 py-1 text-xs font-medium text-ink-muted hover:border-theme/50 hover:text-ink transition cursor-pointer whitespace-nowrap shrink-0"
                >
                    取消选择
                </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
                <div
                    role="group"
                    aria-label="批量复制所选格式"
                    className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-hairline bg-canvas/60 p-0.5"
                >
                    <span className="hidden sm:inline px-1.5 text-xs font-medium text-ink-muted">
                        批量复制
                    </span>
                    {COPY_FORMATS.map((fmt) => {
                        const isFormatCopied = copiedFormat === fmt.id;
                        return (
                            <button
                                key={fmt.id}
                                type="button"
                                onClick={() => onCopyBatch(fmt.id)}
                                title={`批量复制 ${selectedCount} 项为 ${fmt.label}`}
                                aria-label={`批量复制 ${fmt.shortLabel} 格式`}
                                className={`inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium transition cursor-pointer whitespace-nowrap shrink-0 ${
                                    isFormatCopied
                                        ? "bg-emerald-500 text-white shadow-sm"
                                        : "bg-surface text-ink hover:bg-theme/10 hover:text-theme"
                                }`}
                            >
                                <i
                                    className={isFormatCopied ? "ri-check-line text-xs" : `${fmt.icon} text-xs`}
                                    aria-hidden="true"
                                />
                                <span className="font-mono">
                                    {isFormatCopied ? "已复制" : fmt.shortLabel}
                                </span>
                            </button>
                        );
                    })}
                </div>

                <span className="hidden sm:block h-4 w-px bg-hairline shrink-0" />

                <button
                    type="button"
                    onClick={onMoveSelected}
                    aria-label="批量移动至相册"
                    className="inline-flex h-7 items-center gap-1 rounded-lg bg-theme/10 px-2.5 text-xs font-semibold text-theme hover:bg-theme/20 transition cursor-pointer whitespace-nowrap shrink-0"
                >
                    <i className="ri-folder-transfer-line text-xs" aria-hidden="true" />
                    <span>移动 ({selectedCount})</span>
                </button>

                <button
                    type="button"
                    onClick={onDeleteSelected}
                    aria-label="批量删除所选文件"
                    className="inline-flex h-7 items-center gap-1 rounded-lg bg-rose-500/10 px-2.5 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 transition cursor-pointer whitespace-nowrap shrink-0"
                >
                    <i className="ri-delete-bin-line text-xs" aria-hidden="true" />
                    <span>删除</span>
                </button>
            </div>
        </div>
    );
}

export interface GalleryAlbumSegmentedBarProps {
    directories: ReadonlyArray<string>;
    selectedDir: string;
    albumCounts: Record<string, number>;
    readOnly: boolean;
    hasMore?: boolean;
    onSelectDir: (dir: string) => void;
    onDeleteDir: (dir: string, e?: React.MouseEvent) => void;
    onCreateDir?: () => void;
}

const DEFAULT_VISIBLE_ALBUMS = 8;

/**
 * Linked macOS segmented album directory group that wraps gracefully instead of
 * clipping trailing albums off-screen when many albums exist.
 */
export function GalleryAlbumSegmentedBar({
    directories,
    selectedDir,
    albumCounts,
    readOnly,
    hasMore = false,
    onSelectDir,
    onDeleteDir,
    onCreateDir,
}: GalleryAlbumSegmentedBarProps) {
    const [expanded, setExpanded] = useState(false);

    const hiddenCount = Math.max(0, directories.length - DEFAULT_VISIBLE_ALBUMS);
    const visibleDirectories =
        expanded || hiddenCount === 0
            ? directories
            : directories.filter((dir, index) => index < DEFAULT_VISIBLE_ALBUMS || dir === selectedDir);

    const countSuffix = hasMore ? "+" : "";

    return (
        <div
            data-gallery-album-segmented="true"
            role="group"
            aria-label="相册目录联动分组"
            className="flex flex-wrap items-center gap-1 rounded-xl border border-hairline/70 bg-ink/[0.05] p-1 w-full lg:w-auto lg:flex-1 min-w-0"
        >
            <span className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-ink-muted whitespace-nowrap shrink-0">
                <i className="ri-folder-3-line text-theme" aria-hidden="true" />
                <span>相册</span>
            </span>

            <button
                type="button"
                aria-pressed={selectedDir === "all"}
                onClick={() => onSelectDir("all")}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs transition cursor-pointer whitespace-nowrap shrink-0 ${
                    selectedDir === "all"
                        ? "bg-surface text-ink font-semibold shadow-sm ring-1 ring-hairline/70"
                        : "font-medium text-ink-muted hover:text-ink hover:bg-surface/45"
                }`}
            >
                <span>全部</span>
                <span className="font-mono text-xs tabular-nums text-ink-muted">
                    {albumCounts.all ?? 0}{countSuffix}
                </span>
            </button>

            <button
                type="button"
                aria-pressed={selectedDir === "_root_"}
                onClick={() => onSelectDir("_root_")}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs transition cursor-pointer whitespace-nowrap shrink-0 ${
                    selectedDir === "_root_"
                        ? "bg-surface text-ink font-semibold shadow-sm ring-1 ring-hairline/70"
                        : "font-medium text-ink-muted hover:text-ink hover:bg-surface/45"
                }`}
            >
                <span>默认</span>
                <span className="font-mono text-xs tabular-nums text-ink-muted">
                    {albumCounts._root_ ?? 0}
                </span>
            </button>

            {visibleDirectories.map((dir) => {
                const active = selectedDir === dir;
                const dirCount = albumCounts[dir] ?? 0;
                return (
                    <div
                        key={dir}
                        className={`group/album inline-flex items-center rounded-lg transition shrink-0 ${
                            active
                                ? "bg-surface text-ink font-semibold shadow-sm ring-1 ring-theme/30"
                                : "font-medium text-ink-muted hover:text-ink hover:bg-surface/45"
                        }`}
                    >
                        <button
                            type="button"
                            aria-pressed={active}
                            onClick={() => onSelectDir(dir)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs whitespace-nowrap shrink-0 cursor-pointer"
                        >
                            <span>{dir}</span>
                            <span
                                className={`font-mono text-xs tabular-nums ${
                                    active ? "text-theme" : "text-ink-muted"
                                }`}
                            >
                                {dirCount}
                            </span>
                        </button>

                        {!readOnly ? (
                            <button
                                type="button"
                                onClick={(e) => onDeleteDir(dir, e)}
                                title={`删除相册「${dir}」`}
                                aria-label={`删除相册「${dir}」`}
                                className="pr-1.5 py-1 rounded-r-lg shrink-0 opacity-0 group-hover/album:opacity-100 focus:opacity-100 transition cursor-pointer text-rose-500 hover:text-rose-600"
                            >
                                <i className="ri-close-line text-xs" aria-hidden="true" />
                            </button>
                        ) : null}
                    </div>
                );
            })}

            {hiddenCount > 0 ? (
                <button
                    type="button"
                    onClick={() => setExpanded((prev) => !prev)}
                    aria-expanded={expanded}
                    className="inline-flex items-center gap-1 rounded-lg border border-dashed border-hairline bg-surface/75 px-2.5 py-1 text-xs font-medium text-theme hover:border-theme/50 transition cursor-pointer whitespace-nowrap shrink-0"
                >
                    <i
                        className={expanded ? "ri-arrow-up-s-line text-xs" : "ri-arrow-down-s-line text-xs"}
                        aria-hidden="true"
                    />
                    <span>{expanded ? "收起相册" : `展开全部 (+${hiddenCount})`}</span>
                </button>
            ) : null}

            {!readOnly && onCreateDir ? (
                <button
                    type="button"
                    onClick={onCreateDir}
                    title="新建相册目录"
                    aria-label="新建相册目录"
                    className="inline-flex items-center gap-1 rounded-lg border border-dashed border-hairline bg-surface/70 px-2 py-1 text-xs font-medium text-ink-muted hover:border-theme/50 hover:text-theme transition cursor-pointer whitespace-nowrap shrink-0"
                >
                    <i className="ri-folder-add-line text-xs" aria-hidden="true" />
                    <span>新建相册</span>
                </button>
            ) : null}
        </div>
    );
}

export interface GalleryCardProps {
    file: StorageFileItem;
    readOnly: boolean;
    isSelected: boolean;
    selectionActive?: boolean;
    isCopied: boolean;
    copiedFormat?: CopyFormat | null;
    onToggleSelect: (key: string, shiftKey?: boolean) => void;
    onPreview: (file: StorageFileItem) => void;
    onCopy: (file: StorageFileItem, format?: CopyFormat) => void;
    onMove: (key: string) => void;
    onDelete: (file: StorageFileItem) => void;
}

/**
 * Exhibition Print Wall card: clean museum-matted print at rest with
 * dark translucent bottom scrim actions revealed smoothly on hover/focus.
 */
export function GalleryExhibitionCard({
    file,
    readOnly,
    isSelected,
    selectionActive = false,
    isCopied,
    copiedFormat = null,
    onToggleSelect,
    onPreview,
    onCopy,
    onMove,
    onDelete,
}: GalleryCardProps) {
    const [imageFailed, setImageFailed] = useState(false);
    const shiftKeyRef = useRef(false);
    const fileName = file.key.split("/").pop() || file.key;
    const category = getFileCategory(file.contentType, file.key);
    const isImage = category === "image";
    const ext = file.key.split(".").pop() || "FILE";
    const multiSelectHint = !readOnly && selectionActive;

    return (
        <article
            data-gallery-card-key={file.key}
            className={`group relative flex flex-col rounded-xl overflow-hidden bg-surface/65 transition-all duration-200 hover:shadow-xl select-none ${
                isSelected
                    ? "ring-2 ring-theme shadow-md bg-theme/[0.04]"
                    : "ring-1 ring-hairline/60 hover:ring-theme/40"
            }`}
        >
            {/* Admin multi-select checkbox: visible when selected or in active multi-select mode, with Shift range support */}
            {!readOnly ? (
                <label
                    className={`absolute left-2.5 top-2.5 z-20 flex h-6 w-6 items-center justify-center rounded-lg border border-hairline bg-surface/90 backdrop-blur-md shadow-sm transition-opacity duration-200 cursor-pointer ${
                        isSelected
                            ? "opacity-100 ring-1 ring-theme/40"
                            : multiSelectHint
                            ? "opacity-95"
                            : "opacity-75 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100"
                    }`}
                    title="勾选此文件（按住 Shift 连选范围，Ctrl/Cmd 点击复选）"
                >
                    <input
                        type="checkbox"
                        checked={isSelected}
                        onMouseDown={(e) => {
                            shiftKeyRef.current = e.shiftKey;
                        }}
                        onClick={(e) => {
                            shiftKeyRef.current = e.shiftKey;
                        }}
                        onChange={() => {
                            const useRange = shiftKeyRef.current;
                            shiftKeyRef.current = false;
                            onToggleSelect(file.key, useRange);
                        }}
                        aria-label={`选择 ${fileName}`}
                        className="h-3.5 w-3.5 rounded accent-theme cursor-pointer"
                    />
                </label>
            ) : null}

            {/* Top-right translucent frosted actions: preview/zoom, move, delete */}
            <div
                data-gallery-top-actions="true"
                className={`pointer-events-auto absolute right-2.5 top-2.5 z-20 inline-flex items-center gap-0.5 rounded-xl border border-hairline/75 bg-surface/75 p-0.5 backdrop-blur-md shadow-sm transition-opacity duration-200 ${
                    isCopied
                        ? "opacity-100"
                        : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"
                }`}
            >
                <button
                    type="button"
                    onClick={(e) => {
                        e.stopPropagation();
                        onPreview(file);
                    }}
                    title={isImage ? "放大预览" : "打开文件"}
                    aria-label={isImage ? `放大预览 ${fileName}` : `打开 ${fileName}`}
                    className="inline-flex h-6 w-6 items-center justify-center rounded-lg text-ink-muted hover:bg-theme/15 hover:text-theme transition cursor-pointer"
                >
                    <i
                        className={isImage ? "ri-zoom-in-line text-xs" : "ri-external-link-line text-xs"}
                        aria-hidden="true"
                    />
                </button>

                {!readOnly ? (
                    <>
                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                onMove(file.key);
                            }}
                            title="移动至相册"
                            aria-label={`移动 ${fileName} 至相册`}
                            className="inline-flex h-6 w-6 items-center justify-center rounded-lg text-ink-muted hover:bg-theme/15 hover:text-theme transition cursor-pointer"
                        >
                            <i className="ri-folder-transfer-line text-xs" aria-hidden="true" />
                        </button>
                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                onDelete(file);
                            }}
                            title="删除文件"
                            aria-label={`删除 ${fileName}`}
                            className="inline-flex h-6 w-6 items-center justify-center rounded-lg text-rose-500 hover:bg-rose-500 hover:text-white transition cursor-pointer"
                        >
                            <i className="ri-delete-bin-line text-xs" aria-hidden="true" />
                        </button>
                    </>
                ) : null}
            </div>

            {/* Clean matted print frame */}
            <div className="relative aspect-[4/3] w-full overflow-hidden p-2.5 sm:p-3 flex items-center justify-center">
                <button
                    type="button"
                    onClick={(e) => {
                        if (!readOnly && (e.ctrlKey || e.metaKey || e.shiftKey)) {
                            e.preventDefault();
                            onToggleSelect(file.key, e.shiftKey);
                            return;
                        }
                        onPreview(file);
                    }}
                    title={
                        !readOnly
                            ? isImage
                                ? "点击预览（拖拽框选，按住 Ctrl/Shift 点击多选）"
                                : "点击打开（拖拽框选，按住 Ctrl/Shift 点击多选）"
                            : isImage
                            ? "点击画廊大图全屏预览"
                            : "点击在新标签页打开文件"
                    }
                    aria-label={isImage ? `预览 ${fileName}` : `打开 ${fileName}`}
                    className="flex h-full w-full items-center justify-center overflow-hidden rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-theme cursor-pointer"
                >
                    {isImage && !imageFailed ? (
                        <img
                            src={file.url}
                            alt={fileName}
                            loading="lazy"
                            onError={() => setImageFailed(true)}
                            className="max-h-full max-w-full object-contain rounded-lg transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                        />
                    ) : (
                        <MediaTypeGlyph category={category} ext={ext} />
                    )}
                </button>

                {/* Hover/focus translucent glass 4-format copy dock */}
                <div
                    data-gallery-copy-dock="true"
                    className={`pointer-events-none absolute inset-x-2.5 bottom-2.5 z-10 flex justify-center transition-all duration-200 ${
                        isCopied
                            ? "opacity-100 translate-y-0"
                            : "opacity-0 translate-y-0.5 group-hover:opacity-100 group-hover:translate-y-0 group-focus-within:opacity-100 group-focus-within:translate-y-0"
                    }`}
                >
                    <div
                        role="group"
                        aria-label={`复制 ${fileName} 链接格式`}
                        className="pointer-events-auto grid w-full grid-cols-4 gap-1 rounded-xl border border-hairline/70 bg-surface/55 p-1 backdrop-blur-md shadow-sm"
                    >
                        {COPY_FORMATS.map((fmt) => {
                            const isFormatCopied = isCopied && copiedFormat === fmt.id;
                            return (
                                <button
                                    key={fmt.id}
                                    type="button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        onCopy(file, fmt.id);
                                    }}
                                    title={`复制 ${fmt.label}`}
                                    aria-label={`复制 ${fileName} ${fmt.shortLabel} 链接`}
                                    className={`inline-flex h-7 items-center justify-center rounded-lg px-1 text-xs font-medium transition cursor-pointer ${
                                        isFormatCopied
                                            ? "bg-emerald-500/85 text-white shadow-sm"
                                            : "bg-canvas/35 text-ink hover:bg-surface/85 hover:text-theme"
                                    }`}
                                >
                                    <i
                                        className={isFormatCopied ? "ri-check-line text-xs" : `${fmt.icon} text-xs`}
                                        aria-hidden="true"
                                    />
                                </button>
                            );
                        })}
                    </div>
                </div>
            </div>

            {/* Quiet museum placard caption */}
            <div className="px-3 pb-2.5 pt-0.5 flex items-center justify-between gap-2">
                <p
                    className="min-w-0 truncate text-xs font-medium text-ink tracking-tight"
                    title={fileName}
                >
                    {fileName}
                </p>
                <div className="flex items-center gap-1.5 shrink-0 text-xs text-ink-muted font-mono tabular-nums">
                    {file.directory ? (
                        <span
                            className="hidden sm:inline-flex items-center gap-0.5 rounded bg-theme/10 px-1.5 py-0.5 text-theme font-sans font-medium truncate max-w-[72px]"
                            title={`所属相册: ${file.directory}`}
                        >
                            <span className="truncate">{file.directory}</span>
                        </span>
                    ) : null}
                    <span className="whitespace-nowrap">{formatFileSize(file.size)}</span>
                </div>
            </div>
        </article>
    );
}

/**
 * Compact list row card for dense media inspection and quick format copying.
 */
export function GalleryListRow({
    file,
    readOnly,
    isSelected,
    isCopied,
    copiedFormat = null,
    onToggleSelect,
    onPreview,
    onCopy,
    onMove,
    onDelete,
}: GalleryCardProps) {
    const [imageFailed, setImageFailed] = useState(false);
    const shiftKeyRef = useRef(false);
    const fileName = file.key.split("/").pop() || file.key;
    const category = getFileCategory(file.contentType, file.key);
    const isImage = category === "image";
    const ext = file.key.split(".").pop() || "FILE";

    return (
        <div
            data-gallery-card-key={file.key}
            onClick={(e) => {
                if (readOnly) return;
                const targetEl = e.target as HTMLElement | null;
                if (targetEl?.closest("button, input, label, a")) return;
                if (e.ctrlKey || e.metaKey || e.shiftKey) {
                    onToggleSelect(file.key, e.shiftKey);
                }
            }}
            className={`group flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 sm:gap-3 px-3.5 py-2.5 transition-colors select-none ${
                isSelected ? "bg-theme/[0.08]" : "hover:bg-canvas/60"
            }`}
        >
            <div className="flex items-center gap-3 min-w-0 flex-1">
                {!readOnly ? (
                    <input
                        type="checkbox"
                        checked={isSelected}
                        onMouseDown={(e) => {
                            shiftKeyRef.current = e.shiftKey;
                        }}
                        onClick={(e) => {
                            shiftKeyRef.current = e.shiftKey;
                        }}
                        onChange={() => {
                            const useRange = shiftKeyRef.current;
                            shiftKeyRef.current = false;
                            onToggleSelect(file.key, useRange);
                        }}
                        aria-label={`选择 ${fileName}`}
                        className="h-3.5 w-3.5 rounded accent-theme shrink-0 cursor-pointer"
                    />
                ) : null}

                <button
                    type="button"
                    onClick={(e) => {
                        if (!readOnly && (e.ctrlKey || e.metaKey || e.shiftKey)) {
                            e.preventDefault();
                            onToggleSelect(file.key, e.shiftKey);
                            return;
                        }
                        onPreview(file);
                    }}
                    title={
                        isImage
                            ? "点击放大预览（Ctrl/Shift 点击可多选）"
                            : "点击在新标签页打开文件"
                    }
                    aria-label={isImage ? `预览 ${fileName}` : `打开 ${fileName}`}
                    className="relative h-11 w-11 rounded-lg overflow-hidden border border-hairline bg-surface/60 shrink-0 flex items-center justify-center cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-theme"
                >
                    {isImage && !imageFailed ? (
                        <img
                            src={file.url}
                            alt={fileName}
                            loading="lazy"
                            onError={() => setImageFailed(true)}
                            className="h-full w-full object-cover"
                        />
                    ) : (
                        <span className="font-mono text-xs font-semibold uppercase text-ink-muted">
                            {ext.slice(0, 4)}
                        </span>
                    )}
                </button>

                <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 min-w-0">
                        <span className="truncate text-xs font-semibold text-ink" title={fileName}>
                            {fileName}
                        </span>
                        {file.directory ? (
                            <span className="hidden sm:inline-flex items-center gap-0.5 rounded bg-theme/10 px-1.5 py-0.5 text-xs font-medium text-theme shrink-0">
                                <i className="ri-folder-line text-xs" aria-hidden="true" />
                                <span>{file.directory}</span>
                            </span>
                        ) : null}
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 text-xs text-ink-muted font-mono tabular-nums">
                        <span>{formatLocaleDate(file.uploaded)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatFileSize(file.size)}</span>
                    </div>
                </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                <div
                    role="group"
                    aria-label={`复制 ${fileName} 链接格式`}
                    className="inline-flex items-center gap-1"
                >
                    {COPY_FORMATS.map((fmt) => {
                        const isFormatCopied = isCopied && copiedFormat === fmt.id;
                        return (
                            <button
                                key={fmt.id}
                                type="button"
                                onClick={() => onCopy(file, fmt.id)}
                                title={`复制 ${fmt.label}`}
                                aria-label={`复制 ${fileName} ${fmt.shortLabel} 链接`}
                                className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-xs font-medium transition cursor-pointer whitespace-nowrap ${
                                    isFormatCopied
                                        ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                        : "border-hairline bg-surface text-ink-muted hover:border-theme/50 hover:text-theme"
                                }`}
                            >
                                <i
                                    className={isFormatCopied ? "ri-check-line text-xs" : `${fmt.icon} text-xs`}
                                    aria-hidden="true"
                                />
                                <span className="font-mono">
                                    {isFormatCopied ? "✓" : fmt.shortLabel}
                                </span>
                            </button>
                        );
                    })}
                </div>

                <button
                    type="button"
                    onClick={() => onPreview(file)}
                    title={isImage ? "放大预览" : "打开文件"}
                    aria-label={isImage ? `放大预览 ${fileName}` : `打开 ${fileName}`}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-hairline bg-surface text-ink-muted hover:border-theme/50 hover:text-theme transition cursor-pointer"
                >
                    <i
                        className={isImage ? "ri-zoom-in-line text-xs" : "ri-external-link-line text-xs"}
                        aria-hidden="true"
                    />
                </button>

                {!readOnly ? (
                    <>
                        <button
                            type="button"
                            onClick={() => onMove(file.key)}
                            title="移动至相册"
                            aria-label={`移动 ${fileName} 至相册`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-hairline bg-surface text-ink-muted hover:border-theme/50 hover:text-theme transition cursor-pointer"
                        >
                            <i className="ri-folder-transfer-line text-xs" aria-hidden="true" />
                        </button>
                        <button
                            type="button"
                            onClick={() => onDelete(file)}
                            title="删除文件"
                            aria-label={`删除 ${fileName}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-hairline bg-surface text-rose-500 hover:border-rose-500 hover:bg-rose-500 hover:text-white transition cursor-pointer"
                        >
                            <i className="ri-delete-bin-line text-xs" aria-hidden="true" />
                        </button>
                    </>
                ) : null}
            </div>
        </div>
    );
}
