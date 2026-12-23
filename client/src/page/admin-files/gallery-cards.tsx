import { useState, type DragEvent } from "react";
import type { StorageFileItem } from "../../api/client";
import { formatFileSize, formatLocaleDate } from "../../utils/format";

export type FileCategory = "image" | "document" | "video" | "audio" | "archive" | "other";
export type FileTypeFilter = FileCategory | "all";
export type SortOption = "newest" | "oldest" | "largest" | "smallest";
export type CopyFormat = "url" | "html" | "markdown" | "bbcode";
export type GalleryViewMode = "grid" | "list";

export const SORT_OPTIONS: ReadonlyArray<SortOption> = [
    "newest",
    "oldest",
    "largest",
    "smallest",
];

export const COPY_FORMATS: ReadonlyArray<{
    id: CopyFormat;
    label: string;
    shortLabel: string;
}> = [
    { id: "url", label: "URL 直链", shortLabel: "URL" },
    { id: "markdown", label: "Markdown", shortLabel: "MD" },
    { id: "html", label: "HTML", shortLabel: "HTML" },
    { id: "bbcode", label: "BBCode", shortLabel: "BB" },
];

/**
 * Type guard validating sort query values from select elements.
 */
export function isSortOption(value: string): value is SortOption {
    return (SORT_OPTIONS as ReadonlyArray<string>).includes(value);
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

function getNextCopyFormat(current: CopyFormat): CopyFormat {
    const idx = COPY_FORMATS.findIndex((f) => f.id === current);
    return COPY_FORMATS[(idx + 1) % COPY_FORMATS.length].id;
}

function getCopyFormatShortLabel(format: CopyFormat): string {
    return COPY_FORMATS.find((f) => f.id === format)?.shortLabel || "URL";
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

export interface GalleryCardProps {
    file: StorageFileItem;
    readOnly: boolean;
    isSelected: boolean;
    isCopied: boolean;
    copyFormat: CopyFormat;
    onToggleSelect: (key: string) => void;
    onPreview: (file: StorageFileItem) => void;
    onCopy: (file: StorageFileItem) => void;
    onFormatChange: (key: string, format: CopyFormat) => void;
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
    isCopied,
    copyFormat,
    onToggleSelect,
    onPreview,
    onCopy,
    onFormatChange,
    onMove,
    onDelete,
}: GalleryCardProps) {
    const [imageFailed, setImageFailed] = useState(false);
    const fileName = file.key.split("/").pop() || file.key;
    const category = getFileCategory(file.contentType, file.key);
    const isImage = category === "image";
    const ext = file.key.split(".").pop() || "FILE";
    const shortFormat = getCopyFormatShortLabel(copyFormat);

    return (
        <article
            className={`group relative flex flex-col rounded-xl overflow-hidden bg-surface/50 transition-all duration-300 hover:shadow-xl ${
                isSelected
                    ? "ring-2 ring-theme shadow-md"
                    : "ring-1 ring-hairline/55 hover:ring-theme/35"
            }`}
        >
            {/* Admin multi-select checkbox: visible when selected, otherwise revealed cleanly on hover/focus */}
            {!readOnly ? (
                <label
                    className={`absolute left-2.5 top-2.5 z-20 flex h-6 w-6 items-center justify-center rounded-lg border border-hairline bg-surface/85 backdrop-blur-md shadow-sm transition-opacity duration-200 cursor-pointer ${
                        isSelected
                            ? "opacity-100 ring-1 ring-theme/40"
                            : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"
                    }`}
                    title="选择此文件"
                >
                    <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => onToggleSelect(file.key)}
                        aria-label={`选择 ${fileName}`}
                        className="h-3.5 w-3.5 rounded accent-theme cursor-pointer"
                    />
                </label>
            ) : null}

            {/* Clean matted print frame */}
            <div className="relative aspect-[4/3] w-full overflow-hidden p-2.5 sm:p-3 flex items-center justify-center">
                <button
                    type="button"
                    onClick={() => onPreview(file)}
                    title={isImage ? "点击画廊大图全屏预览" : "点击在新标签页打开文件"}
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

                {/* Hover/focus dark translucent bottom scrim actions */}
                <div
                    className={`pointer-events-none absolute inset-x-0 bottom-0 z-10 flex items-end justify-between gap-1.5 bg-gradient-to-t from-dark/85 via-dark/50 to-transparent px-2.5 pb-2.5 pt-9 transition-opacity duration-200 ${
                        isCopied
                            ? "opacity-100"
                            : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"
                    }`}
                >
                    <div className="pointer-events-auto flex items-center gap-1">
                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                onPreview(file);
                            }}
                            title={isImage ? "放大预览" : "打开文件"}
                            aria-label={isImage ? `放大预览 ${fileName}` : `打开 ${fileName}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-dark/75 text-white backdrop-blur-md hover:bg-theme transition cursor-pointer"
                        >
                            <i
                                className={isImage ? "ri-zoom-in-line text-xs" : "ri-external-link-line text-xs"}
                                aria-hidden="true"
                            />
                        </button>

                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                onCopy(file);
                            }}
                            title={`复制 ${shortFormat} 链接`}
                            aria-label={`复制 ${fileName} ${shortFormat} 链接`}
                            className={`inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs font-medium backdrop-blur-md transition cursor-pointer ${
                                isCopied
                                    ? "bg-emerald-500 text-white"
                                    : "bg-dark/75 text-white hover:bg-theme"
                            }`}
                        >
                            <i
                                className={isCopied ? "ri-check-line text-xs" : "ri-file-copy-line text-xs"}
                                aria-hidden="true"
                            />
                            <span>{isCopied ? "已复制" : shortFormat}</span>
                        </button>

                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                onFormatChange(file.key, getNextCopyFormat(copyFormat));
                            }}
                            title="切换复制格式 (URL / MD / HTML / BB)"
                            aria-label={`切换 ${fileName} 复制格式`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-dark/75 text-white/90 backdrop-blur-md hover:bg-dark hover:text-white transition cursor-pointer"
                        >
                            <i className="ri-code-s-slash-line text-xs" aria-hidden="true" />
                        </button>
                    </div>

                    {!readOnly ? (
                        <div className="pointer-events-auto flex items-center gap-1">
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onMove(file.key);
                                }}
                                title="移动至相册"
                                aria-label={`移动 ${fileName} 至相册`}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-dark/75 text-white backdrop-blur-md hover:bg-theme transition cursor-pointer"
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
                                className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-dark/75 text-rose-200 backdrop-blur-md hover:bg-rose-500 hover:text-white transition cursor-pointer"
                            >
                                <i className="ri-delete-bin-line text-xs" aria-hidden="true" />
                            </button>
                        </div>
                    ) : null}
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
    copyFormat,
    onToggleSelect,
    onPreview,
    onCopy,
    onFormatChange,
    onMove,
    onDelete,
}: GalleryCardProps) {
    const [imageFailed, setImageFailed] = useState(false);
    const fileName = file.key.split("/").pop() || file.key;
    const category = getFileCategory(file.contentType, file.key);
    const isImage = category === "image";
    const ext = file.key.split(".").pop() || "FILE";
    const shortFormat = getCopyFormatShortLabel(copyFormat);

    return (
        <div
            className={`group flex items-center justify-between gap-3 px-3.5 py-2.5 transition-colors ${
                isSelected ? "bg-theme/[0.06]" : "hover:bg-canvas/60"
            }`}
        >
            <div className="flex items-center gap-3 min-w-0 flex-1">
                {!readOnly ? (
                    <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => onToggleSelect(file.key)}
                        aria-label={`选择 ${fileName}`}
                        className="h-3.5 w-3.5 rounded accent-theme shrink-0 cursor-pointer"
                    />
                ) : null}

                <button
                    type="button"
                    onClick={() => onPreview(file)}
                    title={isImage ? "点击放大预览" : "点击打开文件"}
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

            <div className="flex items-center gap-1.5 shrink-0">
                <select
                    value={copyFormat}
                    onChange={(e) => onFormatChange(file.key, e.target.value as CopyFormat)}
                    aria-label={`选择 ${fileName} 复制格式`}
                    className="hidden sm:inline-block h-7 rounded-lg border border-hairline bg-canvas/70 px-1.5 font-mono text-xs text-ink-muted focus:border-theme focus:text-ink outline-none cursor-pointer"
                >
                    {COPY_FORMATS.map((fmt) => (
                        <option key={fmt.id} value={fmt.id}>
                            {fmt.shortLabel}
                        </option>
                    ))}
                </select>

                <button
                    type="button"
                    onClick={() => onCopy(file)}
                    title={`复制 ${shortFormat} 格式链接`}
                    aria-label={`复制 ${fileName} ${shortFormat} 链接`}
                    className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition cursor-pointer whitespace-nowrap ${
                        isCopied
                            ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            : "border-hairline bg-surface text-ink-muted hover:border-theme/50 hover:text-theme"
                    }`}
                >
                    <i
                        className={isCopied ? "ri-check-line text-xs" : "ri-file-copy-line text-xs"}
                        aria-hidden="true"
                    />
                    <span>{isCopied ? "已复制" : `复制 ${shortFormat}`}</span>
                </button>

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
