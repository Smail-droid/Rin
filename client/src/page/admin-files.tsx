import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Modal } from "@rin/ui";
import { client } from "../app/runtime";
import { useConfirm } from "../components/dialog";
import { SegmentedTabs, type SegmentedTabItem } from "../components/segmented-tabs";
import { SeoHead } from "../components/seo-head";
import { useSiteConfig } from "../hooks/useSiteConfig";
import { formatFileSize, parseUtcDate } from "../utils/format";
import { emitToast } from "../utils/toast";
import type { StorageFileItem } from "../api/client";
import {
    COPY_FORMATS,
    GalleryAlbumSegmentedBar,
    GalleryBatchActionBar,
    GalleryEmptyState,
    GalleryExhibitionCard,
    GalleryListRow,
    GalleryUploadTile,
    UPLOAD_WINDOW_OPTIONS,
    copyToClipboard,
    getBatchCodeForFormat,
    getCodeForFormat,
    getErrorMessage,
    getFileCategory,
    isSortOption,
    isUploadWindowFilter,
    matchesUploadWindow,
    rectsIntersect,
    resolveLatestUploadedMs,
    type BoxRect,
    type CopyFormat,
    type FileCategory,
    type FileTypeFilter,
    type GalleryViewMode,
    type SortOption,
    type UploadWindowFilter,
} from "./admin-files/gallery-cards";

function mergeUniqueFiles(
    existing: ReadonlyArray<StorageFileItem>,
    incoming: ReadonlyArray<StorageFileItem>,
): StorageFileItem[] {
    if (incoming.length === 0) return [...existing];
    const mergedMap = new Map<string, StorageFileItem>();
    for (const item of existing) {
        mergedMap.set(item.key, item);
    }
    for (const item of incoming) {
        mergedMap.set(item.key, item);
    }
    return Array.from(mergedMap.values());
}

export type { FileCategory };

const LazyGalleryLightbox = lazy(() => import("../components/gallery-lightbox"));

export function AdminFilesPage({ readOnly = false }: { readOnly?: boolean } = {}) {
    const { t } = useTranslation();
    const siteConfig = useSiteConfig();
    const { showConfirm, ConfirmUI } = useConfirm();
    const canUpload = !readOnly || Boolean(siteConfig.storageAllowPublicUpload);

    const [files, setFiles] = useState<StorageFileItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [cursor, setCursor] = useState<string | undefined>(undefined);
    const [hasMore, setHasMore] = useState(false);
    const [loadingMore, setLoadingMore] = useState(false);
    const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());

    // Upload state
    const [isDragging, setIsDragging] = useState(false);
    const [isUploading, setIsUploading] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);

    // Filters, sorting, and exhibition layout mode
    const [searchQuery, setSearchQuery] = useState("");
    const [typeFilter, setTypeFilter] = useState<FileTypeFilter>("image");
    const [uploadWindow, setUploadWindow] = useState<UploadWindowFilter>("all");
    const [sortBy, setSortBy] = useState<SortOption>("newest");
    const [viewMode, setViewMode] = useState<GalleryViewMode>("grid");
    const [recentUploadedKeys, setRecentUploadedKeys] = useState<Set<string>>(() => new Set());
    const [marqueeRect, setMarqueeRect] = useState<BoxRect | null>(null);
    const lastSelectedKeyRef = useRef<string | null>(null);
    const loadedAlbumsRef = useRef<Set<string>>(new Set());
    const albumPaginationRef = useRef<Map<string, { cursor?: string; hasMore: boolean }>>(new Map());
    const loadMoreSentinelRef = useRef<HTMLDivElement>(null);
    const gridContainerRef = useRef<HTMLDivElement>(null);
    const marqueeJustFinishedRef = useRef(false);

    // 相册目录状态 (Album Directories & Bucket-Wide Counts)
    const [directories, setDirectories] = useState<string[]>([]);
    const [serverDirectoryCounts, setServerDirectoryCounts] = useState<Record<string, number> | null>(null);
    const [serverTotalBytes, setServerTotalBytes] = useState<number | null>(null);
    const [selectedDir, setSelectedDir] = useState<string>("_root_"); // "_root_" | "all" | album name
    const selectedDirRef = useRef<string>(selectedDir);
    selectedDirRef.current = selectedDir;
    const [uploadTargetDir, setUploadTargetDir] = useState<string>(""); // "" means auto/root, or album name

    // 新建相册弹窗状态
    const [isCreateDirModalOpen, setIsCreateDirModalOpen] = useState(false);
    const [newDirName, setNewDirName] = useState("");

    // 移动至相册弹窗状态
    const [isMoveModalOpen, setIsMoveModalOpen] = useState(false);
    const [filesToMove, setFilesToMove] = useState<string[]>([]);
    const [moveTargetDir, setMoveTargetDir] = useState<string>("_root_");
    const [isMoving, setIsMoving] = useState(false);
    const [customMoveDirName, setCustomMoveDirName] = useState("");

    // Copied target highlight state (key + exact format button)
    const [copiedState, setCopiedState] = useState<{ key: string; format: CopyFormat } | null>(null);
    const [batchCopiedFormat, setBatchCopiedFormat] = useState<CopyFormat | null>(null);
    const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const batchCopyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        return () => {
            if (copyTimerRef.current) {
                clearTimeout(copyTimerRef.current);
            }
            if (batchCopyTimerRef.current) {
                clearTimeout(batchCopyTimerRef.current);
            }
        };
    }, []);

    // Fullscreen image preview lightbox
    const [previewIndex, setPreviewIndex] = useState<number | null>(null);

    const adjustServerCounts = useCallback(
        (deltas: Array<{ dir?: string; countDelta: number; bytesDelta: number }>) => {
            setServerDirectoryCounts((prev) => {
                if (!prev) return prev;
                const next = { ...prev };
                for (const d of deltas) {
                    next.all = Math.max(0, (next.all ?? 0) + d.countDelta);
                    const bucketKey = d.dir ? d.dir : "_root_";
                    next[bucketKey] = Math.max(0, (next[bucketKey] ?? 0) + d.countDelta);
                }
                return next;
            });
            setServerTotalBytes((prev) => {
                if (prev === null) return prev;
                const totalDelta = deltas.reduce((acc, d) => acc + d.bytesDelta, 0);
                return Math.max(0, prev + totalDelta);
            });
        },
        [],
    );

    // API guide modal
    const [isApiModalOpen, setIsApiModalOpen] = useState(false);

    const fetchFiles = useCallback(
        async (isRefresh = false, appendCursor?: string, dirOverride?: string) => {
            const targetScope = dirOverride ?? selectedDirRef.current;
            if (isRefresh) {
                setRefreshing(true);
            } else if (!appendCursor) {
                setLoading(true);
            }

            try {
                const [filesRes, dirsRes] = await Promise.all([
                    client.storage.listFiles({
                        dir: targetScope === "all" ? undefined : targetScope,
                        cursor: appendCursor,
                        limit: 100,
                    }),
                    client.storage.listDirectories(),
                ]);

                if (filesRes.data) {
                    const resData = filesRes.data;
                    const nextPageState = {
                        cursor: resData.cursor,
                        hasMore: Boolean(resData.truncated && resData.cursor),
                    };
                    if (appendCursor) {
                        setFiles((prev) => mergeUniqueFiles(prev, resData.files));
                    } else {
                        loadedAlbumsRef.current.clear();
                        albumPaginationRef.current.clear();
                        loadedAlbumsRef.current.add(targetScope);
                        setFiles(resData.files);
                    }
                    albumPaginationRef.current.set(targetScope, nextPageState);
                    if (selectedDirRef.current === targetScope) {
                        setCursor(nextPageState.cursor);
                        setHasMore(nextPageState.hasMore);
                    }
                } else if (filesRes.error) {
                    console.error("List files error:", filesRes.error);
                }

                const discovered = new Set<string>();
                if (dirsRes.data?.directories) {
                    dirsRes.data.directories.forEach((d) => discovered.add(d));
                }
                if (!appendCursor) {
                    if (dirsRes.data?.counts) {
                        setServerDirectoryCounts(dirsRes.data.counts);
                    } else {
                        setServerDirectoryCounts(null);
                    }
                    setServerTotalBytes(
                        typeof dirsRes.data?.totalBytes === "number" ? dirsRes.data.totalBytes : null,
                    );
                }
                if (filesRes.data?.directories) {
                    filesRes.data.directories.forEach((d) => discovered.add(d));
                }
                if (filesRes.data?.files) {
                    filesRes.data.files.forEach((f) => {
                        if (f.directory) discovered.add(f.directory);
                    });
                }
                setDirectories(Array.from(discovered).sort());
            } catch (err) {
                console.error("Fetch files failed:", err);
            } finally {
                setLoading(false);
                setRefreshing(false);
                setLoadingMore(false);
            }
        },
        [],
    );

    useEffect(() => {
        void fetchFiles(false, undefined, "_root_");
    }, [fetchFiles]);

    // Handle file upload
    const uploadFiles = useCallback(
        async (fileList: FileList | File[]) => {
            const filesToUpload = Array.from(fileList);
            if (filesToUpload.length === 0) return;

            setIsUploading(true);
            let successCount = 0;
            let failedCount = 0;
            let lastUrl = "";
            const uploadedKeysThisBatch: string[] = [];

            const effectiveDir =
                uploadTargetDir === "_root_"
                    ? ""
                    : uploadTargetDir ||
                      (selectedDir === "all" || selectedDir === "_root_" ? "" : selectedDir);

            for (const file of filesToUpload) {
                try {
                    const { data, error } = await client.storage.upload(
                        file,
                        file.name,
                        effectiveDir || undefined,
                    );
                    if (data && data.url) {
                        lastUrl = data.url;
                        successCount++;
                        const resolvedKey =
                            data.key || (effectiveDir ? `${effectiveDir}/${file.name}` : file.name);
                        uploadedKeysThisBatch.push(resolvedKey);
                        const newItem: StorageFileItem = {
                            key: resolvedKey,
                            size: file.size,
                            uploaded: new Date().toISOString(),
                            contentType: file.type || "application/octet-stream",
                            url: data.url,
                            directory: effectiveDir || undefined,
                        };
                        setFiles((prev) => [newItem, ...prev]);
                        adjustServerCounts([
                            { dir: effectiveDir || undefined, countDelta: 1, bytesDelta: file.size },
                        ]);
                        if (effectiveDir) {
                            setDirectories((prev) =>
                                prev.includes(effectiveDir) ? prev : [...prev, effectiveDir].sort(),
                            );
                        }
                    } else if (error) {
                        failedCount++;
                        console.error("Upload error:", error);
                    }
                } catch (err) {
                    failedCount++;
                    console.error("Upload failed:", err);
                }
            }

            setIsUploading(false);

            if (uploadedKeysThisBatch.length > 0) {
                setRecentUploadedKeys((prev) => new Set([...prev, ...uploadedKeysThisBatch]));
            }

            if (successCount > 0) {
                const albumDesc = effectiveDir ? ` 至「${effectiveDir}」相册` : "";
                if (lastUrl) {
                    const copied = await copyToClipboard(lastUrl);
                    emitToast(
                        copied
                            ? `上传成功 (${successCount} 个文件${albumDesc})，链接已复制`
                            : `上传成功 (${successCount} 个文件${albumDesc})`,
                        "success",
                    );
                } else {
                    emitToast(`上传成功 (${successCount} 个文件${albumDesc})`, "success");
                }
            } else if (failedCount > 0) {
                emitToast("上传失败，请检查文件格式或网络状态", "error");
            }
        },
        [uploadTargetDir, selectedDir, adjustServerCounts],
    );

    // Drag and drop handlers
    const handleDragOver = (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(true);
    };

    const handleDragLeave = (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(false);
    };

    const handleDrop = (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(false);
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            uploadFiles(e.dataTransfer.files);
        }
    };

    const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files.length > 0) {
            uploadFiles(e.target.files);
            e.target.value = "";
        }
    };

    // Global Paste (Ctrl+V) handler
    useEffect(() => {
        if (!canUpload) return;
        const handlePaste = (e: ClipboardEvent) => {
            if (!e.clipboardData) return;
            const items = e.clipboardData.items;
            const pastedFiles: File[] = [];

            for (let i = 0; i < items.length; i++) {
                const item = items[i];
                if (item.kind === "file") {
                    const file = item.getAsFile();
                    if (file) {
                        pastedFiles.push(file);
                    }
                }
            }

            if (pastedFiles.length > 0) {
                uploadFiles(pastedFiles);
            }
        };

        window.addEventListener("paste", handlePaste);
        return () => window.removeEventListener("paste", handlePaste);
    }, [canUpload, uploadFiles]);

    const handleRefresh = () => {
        setSelectedKeys(new Set());
        void fetchFiles(true, undefined, selectedDirRef.current);
    };

    const handleLoadMore = useCallback(() => {
        if (!cursor || loadingMore) return;
        setLoadingMore(true);
        void fetchFiles(false, cursor, selectedDirRef.current);
    }, [cursor, loadingMore, fetchFiles]);

    // Auto-load subsequent file batches when bottom sentinel enters viewport
    useEffect(() => {
        if (!hasMore || loading || loadingMore) return;
        if (typeof IntersectionObserver === "undefined") return;
        const target = loadMoreSentinelRef.current;
        if (!target) return;

        const observer = new IntersectionObserver(
            (entries) => {
                if (entries.some((entry) => entry.isIntersecting)) {
                    handleLoadMore();
                }
            },
            { rootMargin: "280px 0px" },
        );
        observer.observe(target);
        return () => observer.disconnect();
    }, [hasMore, loading, loadingMore, handleLoadMore]);

    // Synchronizes top dropdown and Row 2 linked album tabs cleanly, lazily loading uncached album entries on demand
    const handleSelectAlbum = useCallback(async (nextDir: string) => {
        selectedDirRef.current = nextDir;
        setSelectedDir(nextDir);
        setUploadTargetDir(nextDir === "all" ? "" : nextDir);

        const cachedPage = albumPaginationRef.current.get(nextDir);
        if (loadedAlbumsRef.current.has(nextDir)) {
            setCursor(cachedPage?.cursor);
            setHasMore(Boolean(cachedPage?.hasMore));
            return;
        }

        loadedAlbumsRef.current.add(nextDir);
        setCursor(undefined);
        setHasMore(false);
        try {
            const { data } = await client.storage.listFiles({
                dir: nextDir === "all" ? undefined : nextDir,
                limit: 100,
            });
            if (data) {
                const nextPageState = {
                    cursor: data.cursor,
                    hasMore: Boolean(data.truncated && data.cursor),
                };
                albumPaginationRef.current.set(nextDir, nextPageState);
                if (data.files?.length) {
                    setFiles((prev) => mergeUniqueFiles(prev, data.files));
                }
                if (selectedDirRef.current === nextDir) {
                    setCursor(nextPageState.cursor);
                    setHasMore(nextPageState.hasMore);
                }
            }
        } catch (err) {
            loadedAlbumsRef.current.delete(nextDir);
            console.warn("[admin-files] Scoped album preload skipped:", err);
        }
    }, []);

    // Base scoped files (search + media type + album), used to compute accurate recent time-window counts
    const baseScopedFiles = useMemo(() => {
        const trimmedSearch = searchQuery.trim().toLowerCase();
        return files.filter((file) => {
            const fileName = file.key.split("/").pop() || file.key;
            const matchesSearch =
                trimmedSearch === "" || fileName.toLowerCase().includes(trimmedSearch);
            const category = getFileCategory(file.contentType, file.key);
            const matchesType = typeFilter === "all" || category === typeFilter;

            let matchesAlbum = true;
            if (selectedDir === "_root_") {
                matchesAlbum = !file.directory;
            } else if (selectedDir !== "all") {
                matchesAlbum = file.directory === selectedDir;
            }

            return matchesSearch && matchesType && matchesAlbum;
        });
    }, [files, searchQuery, typeFilter, selectedDir]);

    const latestUploadedMs = useMemo(
        () => resolveLatestUploadedMs(baseScopedFiles),
        [baseScopedFiles],
    );

    const uploadWindowCounts = useMemo(() => {
        const nowMs = Date.now();
        const counts: Record<UploadWindowFilter, number> = {
            all: baseScopedFiles.length,
            latest: 0,
            "30m": 0,
            "1h": 0,
            "3h": 0,
            "6h": 0,
            "24h": 0,
            "7d": 0,
        };
        for (const file of baseScopedFiles) {
            for (const opt of UPLOAD_WINDOW_OPTIONS) {
                if (
                    opt.id !== "all" &&
                    matchesUploadWindow(file.uploaded, opt.id, nowMs, latestUploadedMs)
                ) {
                    counts[opt.id] += 1;
                }
            }
        }
        return counts;
    }, [baseScopedFiles, latestUploadedMs]);

    // Filter by upload time window & Sort
    const filteredFiles = useMemo(() => {
        const nowMs = Date.now();
        return baseScopedFiles
            .filter((file) =>
                matchesUploadWindow(file.uploaded, uploadWindow, nowMs, latestUploadedMs),
            )
            .sort((a, b) => {
                if (sortBy === "newest") {
                    return (parseUtcDate(b.uploaded)?.getTime() ?? 0) - (parseUtcDate(a.uploaded)?.getTime() ?? 0);
                }
                if (sortBy === "oldest") {
                    return (parseUtcDate(a.uploaded)?.getTime() ?? 0) - (parseUtcDate(b.uploaded)?.getTime() ?? 0);
                }
                if (sortBy === "largest") {
                    return b.size - a.size;
                }
                if (sortBy === "smallest") {
                    return a.size - b.size;
                }
                return 0;
            });
    }, [baseScopedFiles, uploadWindow, latestUploadedMs, sortBy]);

    const selectedFilteredFiles = useMemo(
        () => filteredFiles.filter((file) => selectedKeys.has(file.key)),
        [filteredFiles, selectedKeys],
    );
    const selectedFilteredKeys = useMemo(
        () => selectedFilteredFiles.map((file) => file.key),
        [selectedFilteredFiles],
    );
    const recentUploadedVisibleKeys = useMemo(
        () => filteredFiles.filter((file) => recentUploadedKeys.has(file.key)).map((file) => file.key),
        [filteredFiles, recentUploadedKeys],
    );

    // Desktop shortcuts inside gallery: Ctrl/Cmd+A toggles select-all / deselect-all; Escape clears selection
    useEffect(() => {
        if (
            readOnly ||
            previewIndex !== null ||
            isMoveModalOpen ||
            isCreateDirModalOpen ||
            isApiModalOpen
        ) {
            return;
        }
        const onKeyDown = (e: KeyboardEvent) => {
            const activeTag = document.activeElement?.tagName;
            if (activeTag === "INPUT" || activeTag === "TEXTAREA" || activeTag === "SELECT") {
                return;
            }
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") {
                if (filteredFiles.length > 0) {
                    e.preventDefault();
                    setSelectedKeys((prev) => {
                        const allVisibleSelected = filteredFiles.every((f) => prev.has(f.key));
                        const next = new Set(prev);
                        if (allVisibleSelected) {
                            for (const f of filteredFiles) next.delete(f.key);
                        } else {
                            for (const f of filteredFiles) next.add(f.key);
                        }
                        return next;
                    });
                }
            } else if (e.key === "Escape") {
                setSelectedKeys((prev) => (prev.size > 0 ? new Set() : prev));
            }
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [
        readOnly,
        previewIndex,
        isMoveModalOpen,
        isCreateDirModalOpen,
        isApiModalOpen,
        filteredFiles,
    ]);

    // Desktop left-button marquee lasso drag selection across the print grid
    const handleGridPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
        if (readOnly || viewMode !== "grid" || e.button !== 0 || e.pointerType === "touch") return;
        const targetEl = e.target as HTMLElement | null;
        if (targetEl?.closest("[data-gallery-top-actions], [data-gallery-copy-dock], input, label, a, select")) {
            return;
        }
        const gridEl = gridContainerRef.current;
        if (!gridEl) return;

        const startX = e.clientX;
        const startY = e.clientY;
        const additive = e.ctrlKey || e.metaKey || e.shiftKey;
        const baseSelection = new Set(additive ? selectedKeys : []);
        let draggingMarquee = false;

        const computeSelectionFromClientCoords = (curX: number, curY: number) => {
            const hostRect = gridEl.getBoundingClientRect();
            const viewportSelection: BoxRect = {
                left: Math.min(startX, curX),
                top: Math.min(startY, curY),
                right: Math.max(startX, curX),
                bottom: Math.max(startY, curY),
            };
            setMarqueeRect({
                left: viewportSelection.left - hostRect.left,
                top: viewportSelection.top - hostRect.top,
                right: viewportSelection.right - hostRect.left,
                bottom: viewportSelection.bottom - hostRect.top,
            });

            const next = new Set(baseSelection);
            const cardEls = gridEl.querySelectorAll<HTMLElement>("[data-gallery-card-key]");
            cardEls.forEach((cardEl) => {
                const key = cardEl.getAttribute("data-gallery-card-key");
                if (!key) return;
                const rect = cardEl.getBoundingClientRect();
                if (
                    rectsIntersect(viewportSelection, {
                        left: rect.left,
                        top: rect.top,
                        right: rect.right,
                        bottom: rect.bottom,
                    })
                ) {
                    next.add(key);
                }
            });
            setSelectedKeys(next);
        };

        const onMove = (moveEvent: PointerEvent) => {
            const dist = Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY);
            if (!draggingMarquee && dist >= 10) {
                draggingMarquee = true;
                marqueeJustFinishedRef.current = true;
                window.getSelection()?.removeAllRanges();
            }
            if (draggingMarquee) {
                computeSelectionFromClientCoords(moveEvent.clientX, moveEvent.clientY);
            }
        };

        const onUp = () => {
            window.removeEventListener("pointermove", onMove);
            window.removeEventListener("pointerup", onUp);
            window.removeEventListener("pointercancel", onUp);
            setMarqueeRect(null);
            if (draggingMarquee) {
                setTimeout(() => {
                    marqueeJustFinishedRef.current = false;
                }, 40);
            }
        };

        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
        window.addEventListener("pointercancel", onUp);
    };

    // Statistics
    const loadedBytes = useMemo(() => {
        return files.reduce((acc, f) => acc + (f.size || 0), 0);
    }, [files]);

    const totalCount = serverDirectoryCounts
        ? Math.max(files.length, serverDirectoryCounts.all ?? 0)
        : files.length;

    const totalSize =
        serverTotalBytes !== null
            ? Math.max(loadedBytes, serverTotalBytes)
            : loadedBytes;

    // 相册目录统计（按需懒加载单相册时始终融合服务端精确全桶计数，避免未点开相册显示 0）
    const albumCounts = useMemo(() => {
        const counts: Record<string, number> = {
            all: files.length,
            _root_: 0,
        };
        for (const dir of directories) {
            counts[dir] = 0;
        }
        for (const f of files) {
            if (f.directory) {
                counts[f.directory] = (counts[f.directory] || 0) + 1;
            } else {
                counts._root_ = (counts._root_ || 0) + 1;
            }
        }
        if (serverDirectoryCounts) {
            const merged: Record<string, number> = {
                ...serverDirectoryCounts,
                all: Math.max(counts.all, serverDirectoryCounts.all ?? 0),
                _root_: Math.max(counts._root_, serverDirectoryCounts._root_ ?? 0),
            };
            for (const dir of directories) {
                merged[dir] = Math.max(counts[dir] ?? 0, serverDirectoryCounts[dir] ?? 0);
            }
            return merged;
        }
        return counts;
    }, [files, directories, serverDirectoryCounts]);

    // 分类统计 (按当前所选相册分布统计各媒体类型，确保角标与展墙一一对应)
    const albumScopedFiles = useMemo(() => {
        if (selectedDir === "_root_") {
            return files.filter((file) => !file.directory);
        }
        if (selectedDir !== "all") {
            return files.filter((file) => file.directory === selectedDir);
        }
        return files;
    }, [files, selectedDir]);

    const categoryCounts = useMemo(() => {
        const counts: Record<FileTypeFilter, number> = {
            image: 0,
            document: 0,
            video: 0,
            audio: 0,
            archive: 0,
            other: 0,
            all: albumScopedFiles.length,
        };
        for (const f of albumScopedFiles) {
            const cat = getFileCategory(f.contentType, f.key);
            counts[cat] = (counts[cat] || 0) + 1;
        }
        return counts;
    }, [albumScopedFiles]);

    const typeFilterTabs = useMemo<ReadonlyArray<SegmentedTabItem<FileTypeFilter>>>(
        () => {
            const loadedSuffix = hasMore ? "+" : "";
            const exactScopeCount =
                hasMore && serverDirectoryCounts ? serverDirectoryCounts[selectedDir] : undefined;
            const allTabCount =
                typeof exactScopeCount === "number"
                    ? Math.max(categoryCounts.all, exactScopeCount)
                    : categoryCounts.all;
            const allTabSuffix = typeof exactScopeCount === "number" ? "" : loadedSuffix;
            const allItems: Array<SegmentedTabItem<FileTypeFilter>> = [
                { id: "image", label: "图片", icon: "ri-image-line", badge: <span className="font-mono text-xs opacity-70 tabular-nums">{categoryCounts.image}{loadedSuffix}</span> },
                { id: "document", label: "文档", icon: "ri-file-text-line", badge: <span className="font-mono text-xs opacity-70 tabular-nums">{categoryCounts.document}{loadedSuffix}</span> },
                { id: "video", label: "视频", icon: "ri-movie-line", badge: <span className="font-mono text-xs opacity-70 tabular-nums">{categoryCounts.video}{loadedSuffix}</span> },
                { id: "audio", label: "音频", icon: "ri-music-2-line", badge: <span className="font-mono text-xs opacity-70 tabular-nums">{categoryCounts.audio}{loadedSuffix}</span> },
                { id: "archive", label: "压缩", icon: "ri-folder-zip-line", badge: <span className="font-mono text-xs opacity-70 tabular-nums">{categoryCounts.archive}{loadedSuffix}</span> },
                { id: "other", label: "其他", icon: "ri-file-line", badge: <span className="font-mono text-xs opacity-70 tabular-nums">{categoryCounts.other}{loadedSuffix}</span> },
                { id: "all", label: "全部", icon: "ri-archive-line", badge: <span className="font-mono text-xs opacity-70 tabular-nums">{allTabCount}{allTabSuffix}</span> },
            ];
            return allItems.filter(
                (item) =>
                    item.id === "image" ||
                    item.id === "all" ||
                    item.id === typeFilter ||
                    categoryCounts[item.id] > 0,
            );
        },
        [categoryCounts, typeFilter, hasMore, serverDirectoryCounts, selectedDir],
    );

    const imageFilesOnly = useMemo(() => {
        return filteredFiles.filter((f) => getFileCategory(f.contentType, f.key) === "image");
    }, [filteredFiles]);

    const imageSlides = useMemo(() => {
        return imageFilesOnly.map((f) => ({
            src: f.url,
            title: f.key,
            download: f.url,
        }));
    }, [imageFilesOnly]);

    useEffect(() => {
        if (previewIndex === null) return;
        if (imageFilesOnly.length === 0) {
            setPreviewIndex(null);
        } else if (previewIndex >= imageFilesOnly.length) {
            setPreviewIndex(imageFilesOnly.length - 1);
        }
    }, [previewIndex, imageFilesOnly.length]);

    // Selection handlers (scoped strictly to current filtered view, with Shift range selection)
    const toggleSelectAll = () => {
        const visibleKeys = filteredFiles.map((f) => f.key);
        const allVisibleSelected =
            visibleKeys.length > 0 && visibleKeys.every((key) => selectedKeys.has(key));
        if (allVisibleSelected) {
            setSelectedKeys((prev) => {
                const next = new Set(prev);
                for (const key of visibleKeys) next.delete(key);
                return next;
            });
        } else {
            setSelectedKeys((prev) => {
                const next = new Set(prev);
                for (const key of visibleKeys) next.add(key);
                return next;
            });
        }
    };

    const toggleSelectKey = useCallback(
        (key: string, shiftKey = false) => {
            const anchorKey = lastSelectedKeyRef.current;
            setSelectedKeys((prev) => {
                const next = new Set(prev);
                if (shiftKey && anchorKey && anchorKey !== key) {
                    const orderedKeys = filteredFiles.map((f) => f.key);
                    const anchorIdx = orderedKeys.indexOf(anchorKey);
                    const currentIdx = orderedKeys.indexOf(key);
                    if (anchorIdx !== -1 && currentIdx !== -1) {
                        const [start, end] =
                            anchorIdx <= currentIdx
                                ? [anchorIdx, currentIdx]
                                : [currentIdx, anchorIdx];
                        const shouldSelect = !prev.has(key);
                        for (let i = start; i <= end; i += 1) {
                            if (shouldSelect) {
                                next.add(orderedKeys[i]);
                            } else {
                                next.delete(orderedKeys[i]);
                            }
                        }
                        return next;
                    }
                }
                if (next.has(key)) {
                    next.delete(key);
                } else {
                    next.add(key);
                }
                return next;
            });
            lastSelectedKeyRef.current = key;
        },
        [filteredFiles],
    );

    const handleInvertSelection = () => {
        setSelectedKeys((prev) => {
            const next = new Set(prev);
            for (const f of filteredFiles) {
                if (next.has(f.key)) {
                    next.delete(f.key);
                } else {
                    next.add(f.key);
                }
            }
            return next;
        });
    };

    const handleSelectRecentUploads = () => {
        if (recentUploadedVisibleKeys.length === 0) return;
        setSelectedKeys(new Set(recentUploadedVisibleKeys));
        emitToast(`已选中本次上传的 ${recentUploadedVisibleKeys.length} 个文件`, "info");
    };

    const handleBatchCopy = async (format: CopyFormat) => {
        if (selectedFilteredFiles.length === 0) return;
        const code = getBatchCodeForFormat(selectedFilteredFiles, format);
        const copied = await copyToClipboard(code);
        if (!copied) {
            emitToast("批量复制失败，请检查浏览器剪贴板权限", "error");
            return;
        }
        if (batchCopyTimerRef.current) {
            clearTimeout(batchCopyTimerRef.current);
        }
        setBatchCopiedFormat(format);
        const fmtLabel = COPY_FORMATS.find((item) => item.id === format)?.shortLabel || format.toUpperCase();
        emitToast(`已批量复制 ${selectedFilteredFiles.length} 个文件的 ${fmtLabel} 格式`, "success");
        batchCopyTimerRef.current = setTimeout(() => {
            setBatchCopiedFormat((curr) => (curr === format ? null : curr));
        }, 1600);
    };

    // Delete single file (non-blocking confirm modal)
    const handleDeleteSingle = (file: StorageFileItem) => {
        const fileName = file.key.split("/").pop() || file.key;
        showConfirm(
            t("admin_files.delete_title", "确认删除文件"),
            t("admin_files.delete_confirm", `确定要删除此文件吗？ (${fileName})`),
            async () => {
                try {
                    const { data, error } = await client.storage.deleteFile(file.key);
                    if (data?.success) {
                        setFiles((prev) => prev.filter((f) => f.key !== file.key));
                        adjustServerCounts([
                            {
                                dir: file.directory,
                                countDelta: -1,
                                bytesDelta: -(file.size || 0),
                            },
                        ]);
                        setSelectedKeys((prev) => {
                            const next = new Set(prev);
                            next.delete(file.key);
                            return next;
                        });
                        setRecentUploadedKeys((prev) => {
                            if (!prev.has(file.key)) return prev;
                            const next = new Set(prev);
                            next.delete(file.key);
                            return next;
                        });
                        emitToast(t("admin_files.deleted", "文件已删除"), "success");
                    } else if (error) {
                        emitToast(`删除失败: ${getErrorMessage(error.value)}`, "error");
                    }
                } catch (err: unknown) {
                    emitToast(`删除失败: ${getErrorMessage(err)}`, "error");
                }
            },
        );
    };

    // Delete batch (non-blocking confirm modal)
    const handleDeleteBatch = () => {
        const keysArray = selectedFilteredKeys;
        const count = keysArray.length;
        if (count === 0) return;

        showConfirm(
            t("admin_files.delete_batch_title", "确认批量删除"),
            t("admin_files.delete_batch_confirm", `确定要删除选中的 ${count} 个文件吗？`),
            async () => {
                try {
                    const { data, error } = await client.storage.deleteFiles(keysArray);
                    if (data?.success) {
                        const deletedSet = new Set(keysArray);
                        const deletedDeltas = files
                            .filter((f) => deletedSet.has(f.key))
                            .map((f) => ({
                                dir: f.directory,
                                countDelta: -1,
                                bytesDelta: -(f.size || 0),
                            }));
                        setFiles((prev) => prev.filter((f) => !deletedSet.has(f.key)));
                        if (deletedDeltas.length > 0) {
                            adjustServerCounts(deletedDeltas);
                        }
                        setSelectedKeys((prev) => {
                            const next = new Set(prev);
                            for (const k of keysArray) next.delete(k);
                            return next;
                        });
                        setRecentUploadedKeys((prev) => {
                            const next = new Set(prev);
                            for (const k of keysArray) next.delete(k);
                            return next;
                        });
                        emitToast(
                            t("admin_files.batch_deleted", `已成功删除 ${data.deleted} 个文件`),
                            "success",
                        );
                    } else if (error) {
                        emitToast(`批量删除失败: ${getErrorMessage(error.value)}`, "error");
                    }
                } catch (err: unknown) {
                    emitToast(`批量删除失败: ${getErrorMessage(err)}`, "error");
                }
            },
        );
    };

    // Album and Move Handlers
    const handleCreateDirectory = async (e?: React.FormEvent) => {
        e?.preventDefault();
        const cleanName = newDirName
            .trim()
            .replace(/[^a-zA-Z0-9_\-\u4e00-\u9fa5/]/g, "")
            .replace(/^\/+|\/+$/g, "");
        if (!cleanName) {
            emitToast("请输入有效的相册名称（支持中英文、数字、中划线和下划线）", "error");
            return;
        }

        try {
            const { data, error } = await client.storage.createDirectory(cleanName);
            if (data?.success) {
                setDirectories((prev) => Array.from(new Set([...prev, cleanName])).sort());
                loadedAlbumsRef.current.add(cleanName);
                albumPaginationRef.current.set(cleanName, { cursor: undefined, hasMore: false });
                selectedDirRef.current = cleanName;
                setSelectedDir(cleanName);
                setCursor(undefined);
                setHasMore(false);
                setUploadTargetDir(cleanName);
                setIsCreateDirModalOpen(false);
                setNewDirName("");
                emitToast(`相册「${cleanName}」创建成功`, "success");
            } else if (error) {
                emitToast(`创建相册失败: ${getErrorMessage(error.value)}`, "error");
            }
        } catch (err: unknown) {
            emitToast(`创建相册失败: ${getErrorMessage(err)}`, "error");
        }
    };

    const handleDeleteDirectory = (dirName: string, e?: React.MouseEvent) => {
        e?.stopPropagation();
        const count = albumCounts[dirName] || 0;
        const msg =
            count > 0
                ? `确定要删除相册「${dirName}」吗？该相册内包含的 ${count} 个文件也将一并被删除。`
                : `确定要删除相册「${dirName}」吗？`;

        showConfirm("确认删除相册", msg, async () => {
            try {
                const { data, error } = await client.storage.deleteDirectory(dirName);
                if (data?.success) {
                    setDirectories((prev) => prev.filter((d) => d !== dirName));
                    const removedDeltas = files
                        .filter((f) => f.directory === dirName)
                        .map((f) => ({
                            dir: f.directory,
                            countDelta: -1,
                            bytesDelta: -(f.size || 0),
                        }));
                    setFiles((prev) => prev.filter((f) => f.directory !== dirName));
                    if (removedDeltas.length > 0) {
                        adjustServerCounts(removedDeltas);
                    } else {
                        setServerDirectoryCounts((prev) => {
                            if (!prev) return prev;
                            const next = { ...prev };
                            delete next[dirName];
                            return next;
                        });
                    }
                    if (selectedDir === dirName) {
                        void handleSelectAlbum("_root_");
                    }
                    if (uploadTargetDir === dirName) {
                        setUploadTargetDir("");
                    }
                    emitToast(`相册「${dirName}」已删除`, "success");
                } else if (error) {
                    emitToast(`删除相册失败: ${getErrorMessage(error.value)}`, "error");
                }
            } catch (err: unknown) {
                emitToast(`删除相册失败: ${getErrorMessage(err)}`, "error");
            }
        });
    };

    const openMoveModal = (keys: string[]) => {
        if (keys.length === 0) return;
        setFilesToMove(keys);
        setMoveTargetDir(selectedDir && selectedDir !== "all" ? selectedDir : "_root_");
        setCustomMoveDirName("");
        setIsMoveModalOpen(true);
    };

    const handleExecuteMove = async (targetDirName: string) => {
        if (filesToMove.length === 0) return;
        setIsMoving(true);
        try {
            const cleanTarget =
                targetDirName === "_root_" || targetDirName === "root" ? "" : targetDirName.trim();
            const { data, error } = await client.storage.moveFiles(filesToMove, cleanTarget);
            if (data?.success) {
                const movedMap = new Map(data.items.map((it) => [it.oldKey, it]));
                const moveDeltas: Array<{ dir?: string; countDelta: number; bytesDelta: number }> = [];
                for (const f of files) {
                    if (movedMap.has(f.key)) {
                        moveDeltas.push({ dir: f.directory, countDelta: -1, bytesDelta: 0 });
                        moveDeltas.push({
                            dir: cleanTarget || undefined,
                            countDelta: 1,
                            bytesDelta: 0,
                        });
                    }
                }
                if (moveDeltas.length > 0) {
                    adjustServerCounts(moveDeltas);
                }
                setFiles((prev) =>
                    prev.map((f) => {
                        const moved = movedMap.get(f.key);
                        if (moved) {
                            return {
                                ...f,
                                key: moved.newKey,
                                url: moved.url,
                                directory: cleanTarget || undefined,
                            };
                        }
                        return f;
                    }),
                );

                if (cleanTarget && !directories.includes(cleanTarget)) {
                    setDirectories((prev) => Array.from(new Set([...prev, cleanTarget])).sort());
                }

                setSelectedKeys(new Set());
                setRecentUploadedKeys((prev) => {
                    const next = new Set(prev);
                    for (const it of data.items) {
                        if (next.has(it.oldKey)) {
                            next.delete(it.oldKey);
                            next.add(it.newKey);
                        }
                    }
                    return next;
                });
                setIsMoveModalOpen(false);
                setFilesToMove([]);
                emitToast(
                    `已成功将 ${data.moved} 个文件移动至「${cleanTarget || "默认图床"}」`,
                    "success",
                );
            } else if (error) {
                emitToast(`移动失败: ${getErrorMessage(error.value)}`, "error");
            }
        } catch (err: unknown) {
            emitToast(`移动失败: ${getErrorMessage(err)}`, "error");
        } finally {
            setIsMoving(false);
        }
    };

    const handleCopy = async (file: StorageFileItem, format: CopyFormat = "url") => {
        const code = getCodeForFormat(file, format);
        const copied = await copyToClipboard(code);
        if (!copied) {
            emitToast("复制失败，请检查浏览器剪贴板权限", "error");
            return;
        }
        if (copyTimerRef.current) {
            clearTimeout(copyTimerRef.current);
        }
        setCopiedState({ key: file.key, format });
        emitToast(`${format.toUpperCase()} 格式已复制`, "success");
        copyTimerRef.current = setTimeout(() => {
            setCopiedState((curr) =>
                curr?.key === file.key && curr?.format === format ? null : curr,
            );
        }, 1500);
    };

    const handlePreviewFile = (file: StorageFileItem) => {
        if (getFileCategory(file.contentType, file.key) === "image") {
            const idx = imageFilesOnly.findIndex((f) => f.key === file.key);
            if (idx !== -1) setPreviewIndex(idx);
        } else {
            window.open(file.url, "_blank");
        }
    };

    const handleResetFilters = () => {
        setSearchQuery("");
        setTypeFilter("all");
        setUploadWindow("all");
        void handleSelectAlbum("all");
    };

    const hasActiveFilters = Boolean(
        searchQuery.trim() ||
            typeFilter !== "all" ||
            selectedDir !== "all" ||
            uploadWindow !== "all",
    );

    const activeUploadLabel = isUploading
        ? "上传中..."
        : uploadTargetDir && uploadTargetDir !== "_root_"
        ? `上传至「${uploadTargetDir}」`
        : selectedDir && selectedDir !== "all" && selectedDir !== "_root_"
        ? `上传至「${selectedDir}」`
        : "上传文件";

    const tileUploadLabel = isUploading
        ? "上传处理中..."
        : uploadTargetDir && uploadTargetDir !== "_root_"
        ? `上传至「${uploadTargetDir}」`
        : selectedDir && selectedDir !== "all" && selectedDir !== "_root_"
        ? `上传至「${selectedDir}」`
        : "上传或拖拽图片";

    return (
        <div className="relative w-full lg:w-[90%] max-w-[1400px] mx-auto px-4 sm:px-6 py-4 sm:py-5 space-y-4 ani-show">
            <SeoHead
                title={`影集 - ${siteConfig.name}`}
                description={siteConfig.description || "影集画廊与媒体展示"}
                canonicalPath="/gallery"
            />
            <ConfirmUI />

            {/* 全功能交互式画廊缩放灯箱（仅在打开预览时按需异步加载） */}
            {previewIndex !== null ? (
                <Suspense fallback={null}>
                    <LazyGalleryLightbox
                        open
                        index={previewIndex}
                        slides={imageSlides}
                        onClose={() => setPreviewIndex(null)}
                    />
                </Suspense>
            ) : null}

            {/* Hidden file input (允许任意非危险扩展名上传) */}
            {canUpload ? (
                <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    className="hidden"
                    onChange={handleFileInputChange}
                />
            ) : null}

            {/* Clean 3-Zone Header: Fixed-Width Masthead + Non-Shifting Filter Toolbar + Linked Wrapping Album Rail */}
            <header className="border-b border-hairline pb-3 space-y-2.5">
                {/* Zone 1: Top-Left Brand + Media Tabs | Top-Right Fixed-Width Primary Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2 min-w-0 max-w-full">
                        <div className="flex flex-col min-w-0">
                            <span
                                data-gallery-eyebrow="true"
                                className="text-xs font-mono uppercase tracking-[0.2em] text-ink-muted leading-none"
                            >
                                ALBUMS · VISUAL ARCHIVE
                            </span>
                            <div className="flex items-baseline gap-2 mt-0.5">
                                <h1 className="flex items-center gap-1.5 text-base sm:text-lg font-bold tracking-tight text-ink whitespace-nowrap shrink-0">
                                    <i className="ri-folder-image-line text-theme" aria-hidden="true" />
                                    <span>影集</span>
                                </h1>
                                <span className="text-xs font-mono text-ink-muted tabular-nums whitespace-nowrap shrink-0">
                                    {totalCount} 项 · {formatFileSize(totalSize)}
                                </span>
                            </div>
                        </div>

                        <div data-gallery-media-tabs="true" className="max-w-full">
                            <SegmentedTabs<FileTypeFilter>
                                ariaLabel="媒体类型筛选"
                                value={typeFilter}
                                onChange={setTypeFilter}
                                tone="surface"
                                className="max-w-full"
                                items={typeFilterTabs}
                            />
                        </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                        {/* Primary Upload CTA (fixed width in header so album switching never causes toolbar reflow) */}
                        {canUpload ? (
                            <button
                                type="button"
                                onClick={() => fileInputRef.current?.click()}
                                disabled={isUploading}
                                title={activeUploadLabel}
                                aria-label={activeUploadLabel}
                                className="inline-flex h-7 items-center gap-1 rounded-lg bg-theme px-2.5 text-xs font-semibold text-white hover:bg-theme-hover active:scale-95 transition disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                            >
                                <i
                                    className={`text-xs ${
                                        isUploading ? "ri-loader-4-line animate-spin" : "ri-upload-cloud-line"
                                    }`}
                                    aria-hidden="true"
                                />
                                <span>{isUploading ? "上传中..." : "上传"}</span>
                            </button>
                        ) : null}

                        {/* Direct Upload & Random API Guide */}
                        {!readOnly ? (
                            <button
                                type="button"
                                onClick={() => setIsApiModalOpen(true)}
                                aria-label="直传与随机图 API"
                                title="查看 Typora / PicGo 快捷直传与随机图片 API 接口说明"
                                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-hairline bg-surface text-ink-muted hover:border-theme/50 hover:text-theme transition cursor-pointer"
                            >
                                <i className="ri-key-2-line text-xs" aria-hidden="true" />
                            </button>
                        ) : null}

                        {/* Refresh */}
                        <button
                            type="button"
                            onClick={handleRefresh}
                            disabled={refreshing}
                            title={t("admin_files.refresh", "刷新")}
                            aria-label={t("admin_files.refresh", "刷新")}
                            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-hairline bg-surface text-ink-muted hover:border-theme/50 hover:text-theme transition disabled:opacity-50 cursor-pointer"
                        >
                            <i className={`ri-refresh-line text-xs ${refreshing ? "animate-spin" : ""}`} aria-hidden="true" />
                        </button>
                    </div>
                </div>

                {/* Zone 2: Dedicated Non-Shifting Search + Time/Sort/Album Utility Bar + View/SelectAll */}
                <div
                    data-gallery-filter-bar="true"
                    className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-xs select-none"
                >
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0 flex-1">
                        {/* Search input anchored at bar start */}
                        <div className="relative w-40 sm:w-48 shrink-0">
                            <i className="ri-search-line absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-muted text-xs pointer-events-none" aria-hidden="true" />
                            <input
                                type="text"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder={t("admin_files.search_placeholder", "搜索文件名...")}
                                className="w-full h-7 rounded-lg border border-hairline bg-surface pl-7 pr-6 text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:border-theme transition"
                            />
                            {searchQuery ? (
                                <button
                                    type="button"
                                    onClick={() => setSearchQuery("")}
                                    aria-label="清除搜索"
                                    className="absolute right-1.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink cursor-pointer"
                                >
                                    <i className="ri-close-line text-xs" aria-hidden="true" />
                                </button>
                            ) : null}
                        </div>

                        {/* Recent Upload Time Window Filter */}
                        <select
                            value={uploadWindow}
                            onChange={(e) => {
                                if (isUploadWindowFilter(e.target.value)) {
                                    setUploadWindow(e.target.value);
                                }
                            }}
                            aria-label="上传时间筛选"
                            title="按最新上传时段筛选（支持最近一次 / 30 分钟 / 1~24 小时，配合全选更高效）"
                            className={`h-7 rounded-lg border px-2 text-xs focus:outline-none focus:border-theme cursor-pointer shrink-0 ${
                                uploadWindow !== "all"
                                    ? "border-theme/60 bg-theme/10 font-medium text-theme"
                                    : "border-hairline bg-surface text-ink"
                            }`}
                        >
                            {UPLOAD_WINDOW_OPTIONS.map((opt) => (
                                <option key={opt.id} value={opt.id}>
                                    {opt.label} ({uploadWindowCounts[opt.id]})
                                </option>
                            ))}
                        </select>

                        {/* Sort selector */}
                        <select
                            value={sortBy}
                            onChange={(e) => {
                                if (isSortOption(e.target.value)) {
                                    setSortBy(e.target.value);
                                }
                            }}
                            aria-label="排序方式"
                            className="h-7 rounded-lg border border-hairline bg-surface px-2 text-xs text-ink focus:outline-none focus:border-theme cursor-pointer shrink-0"
                        >
                            <option value="newest">{t("admin_files.sort_newest", "最新优先")}</option>
                            <option value="oldest">{t("admin_files.sort_oldest", "最早优先")}</option>
                            <option value="largest">{t("admin_files.sort_largest", "最大文件")}</option>
                            <option value="smallest">{t("admin_files.sort_smallest", "最小文件")}</option>
                        </select>

                        {/* Unified Album Switcher Dropdown (capped fixed width to avoid jitter) */}
                        {directories.length > 0 ? (
                            <select
                                value={selectedDir}
                                onChange={(e) => {
                                    void handleSelectAlbum(e.target.value);
                                }}
                                title="切换相册目录（并同步上传目标目录）"
                                aria-label="切换相册目录"
                                className={`h-7 w-[126px] truncate rounded-lg border px-2 text-xs focus:outline-none focus:border-theme cursor-pointer shrink-0 ${
                                    selectedDir !== "_root_"
                                        ? "border-theme/60 bg-theme/10 font-medium text-theme"
                                        : "border-hairline bg-surface text-ink"
                                }`}
                            >
                                <option value="_root_">默认图床 ({albumCounts._root_ ?? 0})</option>
                                <option value="all">全部相册 ({albumCounts.all ?? 0})</option>
                                {directories.map((d) => (
                                    <option key={d} value={d}>
                                        {d} ({albumCounts[d] ?? 0})
                                    </option>
                                ))}
                            </select>
                        ) : null}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                        {/* Grid / List exhibition view switcher */}
                        <div
                            role="group"
                            aria-label="视图布局"
                            className="inline-flex h-7 items-center rounded-lg border border-hairline bg-surface p-0.5 shrink-0"
                        >
                            <button
                                type="button"
                                onClick={() => setViewMode("grid")}
                                aria-pressed={viewMode === "grid"}
                                aria-label="展墙网格视图"
                                title="展墙网格视图"
                                className={`inline-flex h-full w-6 items-center justify-center rounded-md text-xs transition cursor-pointer ${
                                    viewMode === "grid"
                                        ? "bg-theme text-white shadow-sm"
                                        : "text-ink-muted hover:text-ink"
                                }`}
                            >
                                <i className="ri-layout-grid-line" aria-hidden="true" />
                            </button>
                            <button
                                type="button"
                                onClick={() => setViewMode("list")}
                                aria-pressed={viewMode === "list"}
                                aria-label="紧凑列表视图"
                                title="紧凑列表视图"
                                className={`inline-flex h-full w-6 items-center justify-center rounded-md text-xs transition cursor-pointer ${
                                    viewMode === "list"
                                        ? "bg-theme text-white shadow-sm"
                                        : "text-ink-muted hover:text-ink"
                                }`}
                            >
                                <i className="ri-list-check" aria-hidden="true" />
                            </button>
                        </div>

                        {!readOnly ? (
                            <>
                                {recentUploadedVisibleKeys.length > 0 ? (
                                    <button
                                        type="button"
                                        onClick={handleSelectRecentUploads}
                                        title="一键全选本次新上传的图片"
                                        className="inline-flex h-7 items-center gap-1 rounded-lg border border-theme/30 bg-theme/10 px-2.5 text-xs font-semibold text-theme hover:bg-theme/20 transition whitespace-nowrap shrink-0 cursor-pointer"
                                    >
                                        <i className="ri-sparkling-line text-xs" aria-hidden="true" />
                                        <span>选中刚上传 ({recentUploadedVisibleKeys.length})</span>
                                    </button>
                                ) : null}

                                <label
                                    className="inline-flex h-7 items-center gap-1.5 cursor-pointer rounded-lg px-2 text-xs font-medium text-ink-muted hover:bg-ink/[0.04] hover:text-ink transition whitespace-nowrap shrink-0"
                                    title="全选当前展示图片（支持 Ctrl+A 切换全选、鼠标拖拽框选、Ctrl/Shift 点击多选）"
                                >
                                    <input
                                        type="checkbox"
                                        checked={
                                            filteredFiles.length > 0 &&
                                            selectedFilteredKeys.length === filteredFiles.length
                                        }
                                        onChange={toggleSelectAll}
                                        className="h-3.5 w-3.5 rounded accent-theme cursor-pointer"
                                    />
                                    <span>{t("admin_files.select_all", "全选")}</span>
                                    {selectedFilteredKeys.length > 0 ? (
                                        <span className="font-mono text-theme font-semibold">
                                            ({selectedFilteredKeys.length})
                                        </span>
                                    ) : null}
                                </label>
                            </>
                        ) : null}
                    </div>
                </div>

                {/* Zone 3: Full-Width Wrapping Linked Album Segmented Rail */}
                <GalleryAlbumSegmentedBar
                    directories={directories}
                    selectedDir={selectedDir}
                    albumCounts={albumCounts}
                    readOnly={readOnly}
                    hasMore={hasMore}
                    onSelectDir={(dir) => {
                        void handleSelectAlbum(dir);
                    }}
                    onDeleteDir={handleDeleteDirectory}
                    onCreateDir={() => {
                        setNewDirName("");
                        setIsCreateDirModalOpen(true);
                    }}
                />
            </header>

            {/* Sticky Batch Action Bar: Batch Format Copy (URL / MD / HTML / BB) + Move + Delete */}
            {!readOnly ? (
                <GalleryBatchActionBar
                    selectedCount={selectedFilteredKeys.length}
                    copiedFormat={batchCopiedFormat}
                    onCopyBatch={handleBatchCopy}
                    onInvertSelection={handleInvertSelection}
                    onClearSelection={() => setSelectedKeys(new Set())}
                    onMoveSelected={() => openMoveModal(selectedFilteredKeys)}
                    onDeleteSelected={handleDeleteBatch}
                />
            ) : null}

            {/* Exhibition Print Wall Grid or Compact List View */}
            {loading ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4 animate-pulse">
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((i) => (
                        <div key={i} className="overflow-hidden rounded-xl bg-surface/50 ring-1 ring-hairline/50">
                            <div className="aspect-[4/3] w-full bg-elevated" />
                            <div className="px-3 py-2.5">
                                <div className="h-3.5 w-2/3 rounded bg-elevated" />
                            </div>
                        </div>
                    ))}
                </div>
            ) : !canUpload && filteredFiles.length === 0 ? (
                <GalleryEmptyState
                    hasActiveFilters={hasActiveFilters}
                    onResetFilters={handleResetFilters}
                />
            ) : viewMode === "list" ? (
                <div className="space-y-3">
                    {canUpload ? (
                        <div
                            role="button"
                            tabIndex={0}
                            onDragOver={handleDragOver}
                            onDragLeave={handleDragLeave}
                            onDrop={handleDrop}
                            onClick={() => fileInputRef.current?.click()}
                            onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                    e.preventDefault();
                                    fileInputRef.current?.click();
                                }
                            }}
                            className={`flex items-center justify-between gap-3 rounded-xl border-2 border-dashed px-4 py-3 cursor-pointer transition select-none ${
                                isDragging
                                    ? "border-theme bg-theme/10"
                                    : "border-hairline bg-surface/50 hover:border-theme/60 hover:bg-theme/[0.04]"
                            }`}
                        >
                            <div className="flex items-center gap-2.5 min-w-0">
                                <i
                                    className={`text-base ${
                                        isUploading
                                            ? "ri-loader-4-line animate-spin text-theme"
                                            : "ri-upload-cloud-2-line text-theme"
                                    }`}
                                    aria-hidden="true"
                                />
                                <span className="text-xs font-semibold text-ink truncate">
                                    {tileUploadLabel}
                                </span>
                            </div>
                            <span className="hidden sm:inline text-xs text-ink-muted shrink-0">
                                支持拖拽或 Ctrl+V 粘贴上传
                            </span>
                        </div>
                    ) : null}

                    {filteredFiles.length === 0 ? (
                        <GalleryEmptyState
                            hasActiveFilters={hasActiveFilters}
                            onResetFilters={handleResetFilters}
                        />
                    ) : (
                        <div className="divide-y divide-hairline/70 rounded-xl border border-hairline bg-surface overflow-hidden shadow-sm">
                            {filteredFiles.map((file) => (
                                <GalleryListRow
                                    key={file.key}
                                    file={file}
                                    readOnly={readOnly}
                                    isSelected={selectedKeys.has(file.key)}
                                    selectionActive={selectedFilteredKeys.length > 0}
                                    isCopied={copiedState?.key === file.key}
                                    copiedFormat={copiedState?.key === file.key ? copiedState.format : null}
                                    onToggleSelect={toggleSelectKey}
                                    onPreview={handlePreviewFile}
                                    onCopy={handleCopy}
                                    onMove={(key) => openMoveModal([key])}
                                    onDelete={handleDeleteSingle}
                                />
                            ))}
                        </div>
                    )}
                </div>
            ) : (
                <div
                    ref={gridContainerRef}
                    onPointerDown={handleGridPointerDown}
                    onClickCapture={(e) => {
                        if (marqueeJustFinishedRef.current) {
                            e.preventDefault();
                            e.stopPropagation();
                            marqueeJustFinishedRef.current = false;
                        }
                    }}
                    className="relative grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4 select-none"
                >
                    {marqueeRect ? (
                        <div
                            data-gallery-marquee="true"
                            aria-hidden="true"
                            style={{
                                left: `${marqueeRect.left}px`,
                                top: `${marqueeRect.top}px`,
                                width: `${Math.max(0, marqueeRect.right - marqueeRect.left)}px`,
                                height: `${Math.max(0, marqueeRect.bottom - marqueeRect.top)}px`,
                            }}
                            className="pointer-events-none absolute z-30 rounded-lg border border-theme bg-theme/15 shadow-sm"
                        />
                    ) : null}
                    {canUpload ? (
                        <GalleryUploadTile
                            isDragging={isDragging}
                            isUploading={isUploading}
                            uploadLabel={tileUploadLabel}
                            onDragOver={handleDragOver}
                            onDragLeave={handleDragLeave}
                            onDrop={handleDrop}
                            onClick={() => fileInputRef.current?.click()}
                        />
                    ) : null}

                    {filteredFiles.map((file) => (
                        <GalleryExhibitionCard
                            key={file.key}
                            file={file}
                            readOnly={readOnly}
                            isSelected={selectedKeys.has(file.key)}
                            selectionActive={selectedFilteredKeys.length > 0}
                            isCopied={copiedState?.key === file.key}
                            copiedFormat={copiedState?.key === file.key ? copiedState.format : null}
                            onToggleSelect={toggleSelectKey}
                            onPreview={handlePreviewFile}
                            onCopy={handleCopy}
                            onMove={(key) => openMoveModal([key])}
                            onDelete={handleDeleteSingle}
                        />
                    ))}
                </div>
            )}

            {/* Infinite scroll auto-load sentinel + manual fallback trigger */}
            {hasMore ? (
                <div ref={loadMoreSentinelRef} className="flex justify-center pt-3">
                    <button
                        type="button"
                        onClick={handleLoadMore}
                        disabled={loadingMore}
                        className="inline-flex items-center gap-2 rounded-full border border-hairline bg-surface px-5 py-2 text-xs font-medium text-ink shadow-sm transition hover:border-theme/50 hover:text-theme disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                    >
                        {loadingMore ? <i className="ri-loader-4-line animate-spin" aria-hidden="true" /> : null}
                        <span>{loadingMore ? "自动加载中..." : t("admin_files.load_more", "加载更多")}</span>
                    </button>
                </div>
            ) : null}

            {/* 新建相册目录弹窗 */}
            {isCreateDirModalOpen ? (
                <Modal
                    isOpen={isCreateDirModalOpen}
                    onRequestClose={() => setIsCreateDirModalOpen(false)}
                    contentLabel="新建相册目录"
                    panelClassName="p-4 sm:p-6 max-w-[94vw] sm:max-w-md w-full bg-surface text-ink border border-hairline rounded-2xl shadow-2xl font-sans"
                >
                    <div className="flex items-center justify-between pb-3 border-b border-hairline">
                        <div className="flex items-center gap-2">
                            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-theme/15 text-theme text-sm">
                                <i className="ri-folder-add-line" aria-hidden="true" />
                            </span>
                            <h3 className="font-semibold text-sm text-ink">新建相册目录</h3>
                        </div>
                        <button
                            type="button"
                            onClick={() => setIsCreateDirModalOpen(false)}
                            className="text-ink-muted hover:text-ink cursor-pointer"
                            aria-label="关闭弹窗"
                        >
                            <i className="ri-close-line text-lg font-bold" aria-hidden="true" />
                        </button>
                    </div>

                    <form onSubmit={handleCreateDirectory} className="mt-4 flex flex-col gap-3.5">
                        <div>
                            <label className="block text-xs font-medium text-ink-muted mb-1.5">
                                相册目录名称
                            </label>
                            <input
                                type="text"
                                value={newDirName}
                                onChange={(e) => setNewDirName(e.target.value)}
                                placeholder="例如: wallpapers 或 桌面壁纸"
                                autoFocus
                                className="w-full rounded-xl border border-hairline bg-canvas/60 px-3.5 py-2 text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:border-theme"
                            />
                            <p className="mt-1 text-xs text-ink-muted">
                                支持中英文、数字、中划线和下划线。创建后会自动与随机图片接口 <code>?dir=名称</code> 无缝连通。
                            </p>
                        </div>

                        <div className="flex items-center justify-end gap-2 pt-2 border-t border-hairline">
                            <button
                                type="button"
                                onClick={() => setIsCreateDirModalOpen(false)}
                                className="px-3.5 py-1.5 rounded-xl border border-hairline bg-surface text-xs font-medium text-ink hover:border-theme/40 transition cursor-pointer whitespace-nowrap shrink-0"
                            >
                                取消
                            </button>
                            <button
                                type="submit"
                                disabled={!newDirName.trim()}
                                className="px-4 py-1.5 rounded-xl bg-theme text-white text-xs font-semibold shadow-sm hover:bg-theme-hover transition active:scale-95 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                            >
                                确认创建
                            </button>
                        </div>
                    </form>
                </Modal>
            ) : null}

            {/* 移动文件至相册弹窗 */}
            {isMoveModalOpen ? (
                <Modal
                    isOpen={isMoveModalOpen}
                    onRequestClose={() => {
                        if (!isMoving) setIsMoveModalOpen(false);
                    }}
                    contentLabel="移动文件至相册"
                    panelClassName="p-4 sm:p-6 max-w-[94vw] sm:max-w-md w-full bg-surface text-ink border border-hairline rounded-2xl shadow-2xl font-sans"
                >
                    <div className="flex items-center justify-between pb-3 border-b border-hairline">
                        <div className="flex items-center gap-2">
                            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-theme/15 text-theme text-sm">
                                <i className="ri-folder-transfer-line" aria-hidden="true" />
                            </span>
                            <h3 className="font-semibold text-sm text-ink">
                                移动至相册 ({filesToMove.length} 个文件)
                            </h3>
                        </div>
                        <button
                            type="button"
                            onClick={() => setIsMoveModalOpen(false)}
                            disabled={isMoving}
                            className="text-ink-muted hover:text-ink cursor-pointer disabled:opacity-50"
                            aria-label="关闭弹窗"
                        >
                            <i className="ri-close-line text-lg font-bold" aria-hidden="true" />
                        </button>
                    </div>

                    <div className="mt-4 flex flex-col gap-3">
                        <p className="text-xs text-ink-muted">
                            请选择要将所选文件移动到的目标相册：
                        </p>

                        <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1">
                            {/* 默认根目录 */}
                            <button
                                type="button"
                                onClick={() => setMoveTargetDir("_root_")}
                                className={`flex w-full items-center justify-between p-2.5 rounded-xl border text-xs text-left cursor-pointer transition select-none ${
                                    moveTargetDir === "_root_"
                                        ? "border-theme bg-theme/10 font-semibold text-theme"
                                        : "border-hairline hover:border-theme/40 text-ink"
                                }`}
                            >
                                <div className="flex items-center gap-2">
                                    <i className="ri-home-4-line text-sm" aria-hidden="true" />
                                    <span>默认图床 (根目录)</span>
                                </div>
                                {moveTargetDir === "_root_" ? (
                                    <i className="ri-check-line text-theme font-bold" aria-hidden="true" />
                                ) : null}
                            </button>

                            {/* 各自定义相册 */}
                            {directories.map((dir) => (
                                <button
                                    key={dir}
                                    type="button"
                                    onClick={() => setMoveTargetDir(dir)}
                                    className={`flex w-full items-center justify-between p-2.5 rounded-xl border text-xs text-left cursor-pointer transition select-none ${
                                        moveTargetDir === dir
                                            ? "border-theme bg-theme/10 font-semibold text-theme"
                                            : "border-hairline hover:border-theme/40 text-ink"
                                    }`}
                                >
                                    <div className="flex items-center gap-2">
                                        <i className="ri-folder-3-line text-sm text-theme" aria-hidden="true" />
                                        <span>{dir}</span>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <span className="text-xs text-ink-muted font-mono font-normal">
                                            {albumCounts[dir] ?? 0} 个文件
                                        </span>
                                        {moveTargetDir === dir ? (
                                            <i className="ri-check-line text-theme font-bold" aria-hidden="true" />
                                        ) : null}
                                    </div>
                                </button>
                            ))}

                            {/* 新建并移入 */}
                            <div
                                onClick={() => setMoveTargetDir("__custom__")}
                                className={`p-2.5 rounded-xl border text-xs cursor-pointer transition ${
                                    moveTargetDir === "__custom__"
                                        ? "border-theme bg-theme/10"
                                        : "border-dashed border-hairline hover:border-theme"
                                }`}
                            >
                                <div className="flex items-center gap-2 text-theme font-semibold">
                                    <i className="ri-folder-add-line" aria-hidden="true" />
                                    <span>新建相册并移入</span>
                                </div>
                                {moveTargetDir === "__custom__" ? (
                                    <input
                                        type="text"
                                        value={customMoveDirName}
                                        onChange={(e) => setCustomMoveDirName(e.target.value)}
                                        placeholder="输入新相册名称 (如: wallpapers)"
                                        className="mt-2 w-full rounded-lg border border-hairline bg-canvas px-2.5 py-1.5 text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:border-theme"
                                        autoFocus
                                    />
                                ) : null}
                            </div>
                        </div>

                        <div className="flex items-center justify-end gap-2 pt-2 border-t border-hairline">
                            <button
                                type="button"
                                onClick={() => setIsMoveModalOpen(false)}
                                disabled={isMoving}
                                className="px-3.5 py-1.5 rounded-xl border border-hairline bg-surface text-xs font-medium text-ink hover:border-theme/40 transition cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                            >
                                取消
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    const finalTarget =
                                        moveTargetDir === "__custom__" ? customMoveDirName.trim() : moveTargetDir;
                                    if (moveTargetDir === "__custom__" && !finalTarget) {
                                        emitToast("请输入新相册名称", "error");
                                        return;
                                    }
                                    void handleExecuteMove(finalTarget);
                                }}
                                disabled={isMoving || (moveTargetDir === "__custom__" && !customMoveDirName.trim())}
                                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-theme text-white text-xs font-semibold shadow-sm hover:bg-theme-hover transition active:scale-95 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                            >
                                {isMoving ? <i className="ri-loader-4-line animate-spin" aria-hidden="true" /> : null}
                                <span>{isMoving ? "正在移动..." : "确认移动"}</span>
                            </button>
                        </div>
                    </div>
                </Modal>
            ) : null}

            {/* Typora / PicGo / 随机图片 API 快捷指南弹窗 */}
            {isApiModalOpen ? (
                <Modal
                    isOpen={isApiModalOpen}
                    onRequestClose={() => setIsApiModalOpen(false)}
                    contentLabel="图床 API 与随机图片调用指南"
                    panelClassName="p-4 sm:p-6 max-w-[94vw] sm:max-w-xl w-full bg-surface text-ink border border-hairline rounded-2xl shadow-2xl max-h-[85vh] flex flex-col font-sans"
                >
                    <div className="flex items-center justify-between pb-3 border-b border-hairline shrink-0">
                        <div className="flex items-center gap-2">
                            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-theme/15 text-theme text-sm">
                                <i className="ri-key-2-line" aria-hidden="true" />
                            </span>
                            <h3 className="font-semibold text-sm text-ink">第三方写作软件直传 & 随机图 API</h3>
                        </div>
                        <button
                            type="button"
                            onClick={() => setIsApiModalOpen(false)}
                            className="text-ink-muted hover:text-ink cursor-pointer"
                            aria-label="关闭弹窗"
                        >
                            <i className="ri-close-line text-lg font-bold" aria-hidden="true" />
                        </button>
                    </div>

                    <div className="flex-1 overflow-y-auto space-y-3.5 py-3 text-xs leading-relaxed text-ink-muted">
                        {/* 1. Typora / 本地编辑器一键配置 */}
                        <div className="p-3.5 rounded-xl bg-canvas/70 border border-hairline space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-semibold text-xs text-ink flex items-center gap-1.5 min-w-0">
                                    <i className="ri-quill-pen-line text-theme shrink-0" aria-hidden="true" />
                                    <span>Typora / 本地 Markdown 编辑器一键上传命令</span>
                                </span>
                                <button
                                    type="button"
                                    onClick={async () => {
                                        const cmd = `curl -F "file=@$filepath" "${typeof window !== "undefined" ? window.location.origin : ""}/api/storage/upload?token=sk-7dd8-18e341d3b1c51710&dir=posts"`;
                                        const copied = await copyToClipboard(cmd);
                                        emitToast(
                                            copied ? "Typora 上传命令已复制到剪贴板" : "复制失败，请手动复制",
                                            copied ? "success" : "error",
                                        );
                                    }}
                                    className="px-2 py-0.5 rounded-md bg-theme/15 text-theme text-xs font-semibold hover:bg-theme/25 transition cursor-pointer whitespace-nowrap shrink-0"
                                >
                                    复制命令
                                </button>
                            </div>
                            <p className="text-xs text-ink-muted">
                                打开 Typora 设置 → 图像 → 上传服务选择 <code>Custom Command</code>，填入命令 (支持 <code>&dir=目录名</code> 自动归类)：
                            </p>
                            <pre className="p-2.5 rounded-lg bg-surface border border-hairline font-mono text-xs text-ink overflow-x-auto whitespace-pre-wrap break-all select-all">
                                {`curl -F "file=@$filepath" "${typeof window !== "undefined" ? window.location.origin : ""}/api/storage/upload?token=sk-7dd8-18e341d3b1c51710&dir=posts"`}
                            </pre>
                        </div>

                        {/* 2. PicGo 自定义 Web 图床配置 */}
                        <div className="p-3.5 rounded-xl bg-canvas/70 border border-hairline space-y-2">
                            <span className="font-semibold text-xs text-ink flex items-center gap-1.5">
                                <i className="ri-image-add-line text-theme" aria-hidden="true" />
                                <span>PicGo / Web 图床插件配置规范</span>
                            </span>
                            <div className="space-y-1 font-mono text-xs bg-surface border border-hairline p-2.5 rounded-lg text-ink">
                                <div><strong className="text-ink-muted">API URL:</strong> <span className="text-theme">{typeof window !== "undefined" ? window.location.origin : ""}/api/storage/upload?dir=posts</span></div>
                                <div><strong className="text-ink-muted">POST 参数名:</strong> file (支持 file, image, smfile)</div>
                                <div><strong className="text-ink-muted">Header:</strong> Authorization: Bearer sk-7dd8-18e341d3b1c51710</div>
                                <div><strong className="text-ink-muted">JSON 路径:</strong> url 或 data.url</div>
                            </div>
                        </div>

                        {/* 3. 全局与指定目录随机图片 API */}
                        <div className="p-3.5 rounded-xl bg-canvas/70 border border-hairline space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-semibold text-xs text-ink flex items-center gap-1.5 min-w-0">
                                    <i className="ri-shuffle-line text-theme shrink-0" aria-hidden="true" />
                                    <span>随机图片 API 接口 (支持指定专属壁纸/封面目录)</span>
                                </span>
                                <button
                                    type="button"
                                    onClick={async () => {
                                        const url = `${typeof window !== "undefined" ? window.location.origin : ""}/api/storage/random?dir=wallpapers`;
                                        const copied = await copyToClipboard(url);
                                        emitToast(
                                            copied ? "壁纸专属随机图链接已复制" : "复制失败，请手动复制",
                                            copied ? "success" : "error",
                                        );
                                    }}
                                    className="px-2 py-0.5 rounded-md bg-theme/15 text-theme text-xs font-semibold hover:bg-theme/25 transition cursor-pointer whitespace-nowrap shrink-0"
                                >
                                    复制壁纸接口
                                </button>
                            </div>
                            <p className="text-xs text-ink-muted">
                                传入 <code>?dir=目录名</code> 可彻底隔离文章插图，仅从你专门收集的壁纸或背景目录中随机抽取：
                            </p>
                            <div className="space-y-1 font-mono text-xs bg-surface border border-hairline p-2.5 rounded-lg text-ink">
                                <div><strong className="text-ink-muted">精选壁纸专属随机:</strong> <code className="text-theme">{typeof window !== "undefined" ? window.location.origin : ""}/api/storage/random?dir=wallpapers</code></div>
                                <div><strong className="text-ink-muted">封面背景专属随机:</strong> <code className="text-theme">{typeof window !== "undefined" ? window.location.origin : ""}/api/storage/random?dir=backgrounds</code></div>
                                <div><strong className="text-ink-muted">纯文本直链模式:</strong> <code className="text-ink-muted">{typeof window !== "undefined" ? window.location.origin : ""}/api/storage/random?dir=wallpapers&type=url</code></div>
                            </div>
                        </div>
                    </div>
                </Modal>
            ) : null}
        </div>
    );
}
