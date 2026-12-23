import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Modal } from "@rin/ui";
import Lightbox from "yet-another-react-lightbox";
import Zoom from "yet-another-react-lightbox/plugins/zoom";
import Download from "yet-another-react-lightbox/plugins/download";
import Counter from "yet-another-react-lightbox/plugins/counter";
import "yet-another-react-lightbox/styles.css";
import { client } from "../app/runtime";
import { useConfirm } from "../components/dialog";
import { useSiteConfig } from "../hooks/useSiteConfig";
import { emitToast } from "../utils/toast";
import type { StorageFileItem } from "../api/client";

function formatFileSize(bytes: number): string {
    if (bytes <= 0) return "0 B";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDate(isoString: string): string {
    const normalized =
        isoString.includes("T") || isoString.endsWith("Z")
            ? isoString
            : `${isoString.replace(" ", "T")}Z`;
    const d = new Date(normalized);
    if (Number.isNaN(d.getTime())) {
        return isoString.slice(0, 10);
    }
    return d.toLocaleDateString(undefined, {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    });
}

function getErrorMessage(value: unknown, fallback = "未知错误"): string {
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

async function copyToClipboard(text: string): Promise<boolean> {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch (err) {
        console.warn("Clipboard write failed:", err);
        return false;
    }
}

export type FileCategory = "image" | "document" | "video" | "audio" | "archive" | "other";

type FileTypeFilter = FileCategory | "all";
type SortOption = "newest" | "oldest" | "largest" | "smallest";
type CopyFormat = "url" | "html" | "markdown" | "bbcode";

const SORT_OPTIONS: ReadonlyArray<SortOption> = ["newest", "oldest", "largest", "smallest"];

function isSortOption(value: string): value is SortOption {
    return (SORT_OPTIONS as ReadonlyArray<string>).includes(value);
}

function getFileCategory(contentType: string, key: string): FileCategory {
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

    // Filters and sorting - 默认优先展示图片，非图片通过选项分类切换
    const [searchQuery, setSearchQuery] = useState("");
    const [typeFilter, setTypeFilter] = useState<FileTypeFilter>("image");
    const [sortBy, setSortBy] = useState<SortOption>("newest");

    // 相册目录状态 (Album Directories)
    const [directories, setDirectories] = useState<string[]>([]);
    const [selectedDir, setSelectedDir] = useState<string>("all"); // "all" | "_root_" | album name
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

    // Per-card format selection: key -> "url" | "html" | "markdown" | "bbcode"
    const [cardFormats, setCardFormats] = useState<Record<string, CopyFormat>>({});
    // Recently copied card key (for highlight animation)
    const [copiedKey, setCopiedKey] = useState<string | null>(null);

    // Fullscreen image preview lightbox
    const [previewIndex, setPreviewIndex] = useState<number | null>(null);

    // API guide modal
    const [isApiModalOpen, setIsApiModalOpen] = useState(false);

    const fetchFiles = useCallback(async (isRefresh = false, appendCursor?: string) => {
        if (isRefresh) {
            setRefreshing(true);
        } else if (!appendCursor) {
            setLoading(true);
        }

        try {
            const [filesRes, dirsRes] = await Promise.all([
                client.storage.listFiles({
                    cursor: appendCursor,
                    limit: 100,
                }),
                client.storage.listDirectories(),
            ]);

            if (filesRes.data) {
                const resData = filesRes.data;
                if (appendCursor) {
                    setFiles((prev) => [...prev, ...resData.files]);
                } else {
                    setFiles(resData.files);
                }
                setCursor(resData.cursor);
                setHasMore(Boolean(resData.truncated && resData.cursor));
            } else if (filesRes.error) {
                console.error("List files error:", filesRes.error);
            }

            const discovered = new Set<string>();
            if (dirsRes.data?.directories) {
                dirsRes.data.directories.forEach((d) => discovered.add(d));
            }
            if (filesRes.data?.directories) {
                filesRes.data.directories.forEach((d) => discovered.add(d));
            }
            if (filesRes.data?.files) {
                filesRes.data.files.forEach((f) => {
                    if (f.directory) discovered.add(f.directory);
                });
            }
            if (discovered.size > 0) {
                setDirectories(Array.from(discovered).sort());
            }
        } catch (err) {
            console.error("Fetch files failed:", err);
        } finally {
            setLoading(false);
            setRefreshing(false);
            setLoadingMore(false);
        }
    }, []);

    useEffect(() => {
        fetchFiles();
    }, [fetchFiles]);

    // Handle file upload
    const uploadFiles = useCallback(async (fileList: FileList | File[]) => {
        const filesToUpload = Array.from(fileList);
        if (filesToUpload.length === 0) return;

        setIsUploading(true);
        let successCount = 0;
        let failedCount = 0;
        let lastUrl = "";

        // Determine effective target directory
        const effectiveDir = uploadTargetDir === "_root_"
            ? ""
            : (uploadTargetDir || (selectedDir === "all" || selectedDir === "_root_" ? "" : selectedDir));

        for (const file of filesToUpload) {
            try {
                const { data, error } = await client.storage.upload(file, file.name, effectiveDir || undefined);
                if (data && data.url) {
                    lastUrl = data.url;
                    successCount++;
                    const newItem: StorageFileItem = {
                        key: data.key || (effectiveDir ? `${effectiveDir}/${file.name}` : file.name),
                        size: file.size,
                        uploaded: new Date().toISOString(),
                        contentType: file.type || "application/octet-stream",
                        url: data.url,
                        directory: effectiveDir || undefined,
                    };
                    setFiles((prev) => [newItem, ...prev]);
                    if (effectiveDir) {
                        setDirectories((prev) => (prev.includes(effectiveDir) ? prev : [...prev, effectiveDir].sort()));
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
    }, [uploadTargetDir, selectedDir]);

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
        fetchFiles(true);
    };

    const handleLoadMore = () => {
        if (!cursor || loadingMore) return;
        setLoadingMore(true);
        fetchFiles(false, cursor);
    };

    // Filter & Sort
    const filteredFiles = useMemo(() => {
        return files
            .filter((file) => {
                const fileName = file.key.split("/").pop() || file.key;
                const matchesSearch = searchQuery.trim() === "" || fileName.toLowerCase().includes(searchQuery.toLowerCase());
                const category = getFileCategory(file.contentType, file.key);
                const matchesType = typeFilter === "all" || category === typeFilter;

                let matchesAlbum = true;
                if (selectedDir === "_root_") {
                    matchesAlbum = !file.directory;
                } else if (selectedDir !== "all") {
                    matchesAlbum = file.directory === selectedDir;
                }

                return matchesSearch && matchesType && matchesAlbum;
            })
            .sort((a, b) => {
                if (sortBy === "newest") {
                    return new Date(b.uploaded).getTime() - new Date(a.uploaded).getTime();
                }
                if (sortBy === "oldest") {
                    return new Date(a.uploaded).getTime() - new Date(b.uploaded).getTime();
                }
                if (sortBy === "largest") {
                    return b.size - a.size;
                }
                if (sortBy === "smallest") {
                    return a.size - b.size;
                }
                return 0;
            });
    }, [files, searchQuery, typeFilter, selectedDir, sortBy]);

    // Statistics
    const totalCount = files.length;
    const totalSize = useMemo(() => {
        return files.reduce((acc, f) => acc + (f.size || 0), 0);
    }, [files]);

    // 相册目录统计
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
        return counts;
    }, [files, directories]);

    // 分类统计 (各类型数量分布，为分类Tab提供数字Badge)
    const categoryCounts = useMemo(() => {
        const counts: Record<FileTypeFilter, number> = {
            image: 0,
            document: 0,
            video: 0,
            audio: 0,
            archive: 0,
            other: 0,
            all: files.length,
        };
        for (const f of files) {
            const cat = getFileCategory(f.contentType, f.key);
            counts[cat] = (counts[cat] || 0) + 1;
        }
        return counts;
    }, [files]);

    const typeFilterTabs = useMemo<ReadonlyArray<{ key: FileTypeFilter; label: string; icon: string; count: number }>>(
        () => [
            { key: "image", label: "图片", icon: "ri-image-line", count: categoryCounts.image },
            { key: "document", label: "文档", icon: "ri-file-text-line", count: categoryCounts.document },
            { key: "video", label: "视频", icon: "ri-movie-line", count: categoryCounts.video },
            { key: "audio", label: "音频", icon: "ri-music-2-line", count: categoryCounts.audio },
            { key: "archive", label: "压缩", icon: "ri-folder-zip-line", count: categoryCounts.archive },
            { key: "other", label: "其他", icon: "ri-file-line", count: categoryCounts.other },
            { key: "all", label: "全部", icon: "ri-archive-line", count: categoryCounts.all },
        ],
        [categoryCounts],
    );

    // 仅针对图片构建全功能画廊交互幻灯片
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

    // Selection handlers
    const toggleSelectAll = () => {
        if (selectedKeys.size === filteredFiles.length && filteredFiles.length > 0) {
            setSelectedKeys(new Set());
        } else {
            setSelectedKeys(new Set(filteredFiles.map((f) => f.key)));
        }
    };

    const toggleSelectKey = (key: string) => {
        setSelectedKeys((prev) => {
            const next = new Set(prev);
            if (next.has(key)) {
                next.delete(key);
            } else {
                next.add(key);
            }
            return next;
        });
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
                        setSelectedKeys((prev) => {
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
        const keysArray = Array.from(selectedKeys);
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
                        setFiles((prev) => prev.filter((f) => !deletedSet.has(f.key)));
                        setSelectedKeys(new Set());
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
        const cleanName = newDirName.trim().replace(/[^a-zA-Z0-9_\-\u4e00-\u9fa5/]/g, "").replace(/^\/+|\/+$/g, "");
        if (!cleanName) {
            emitToast("请输入有效的相册名称（支持中英文、数字、中划线和下划线）", "error");
            return;
        }

        try {
            const { data, error } = await client.storage.createDirectory(cleanName);
            if (data?.success) {
                setDirectories((prev) => Array.from(new Set([...prev, cleanName])).sort());
                setSelectedDir(cleanName);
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
        const msg = count > 0
            ? `确定要删除相册「${dirName}」吗？该相册内包含的 ${count} 个文件也将一并被删除。`
            : `确定要删除相册「${dirName}」吗？`;

        showConfirm("确认删除相册", msg, async () => {
            try {
                const { data, error } = await client.storage.deleteDirectory(dirName);
                if (data?.success) {
                    setDirectories((prev) => prev.filter((d) => d !== dirName));
                    setFiles((prev) => prev.filter((f) => f.directory !== dirName));
                    if (selectedDir === dirName) {
                        setSelectedDir("all");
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
            const cleanTarget = (targetDirName === "_root_" || targetDirName === "root") ? "" : targetDirName.trim();
            const { data, error } = await client.storage.moveFiles(filesToMove, cleanTarget);
            if (data?.success) {
                const movedMap = new Map(data.items.map((it) => [it.oldKey, it]));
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
                setIsMoveModalOpen(false);
                setFilesToMove([]);
                emitToast(`已成功将 ${data.moved} 个文件移动至「${cleanTarget || "默认图床"}」`, "success");
            } else if (error) {
                emitToast(`移动失败: ${getErrorMessage(error.value)}`, "error");
            }
        } catch (err: unknown) {
            emitToast(`移动失败: ${getErrorMessage(err)}`, "error");
        } finally {
            setIsMoving(false);
        }
    };

    // Helper: generate code for a file and format
    const getCodeForFormat = (file: StorageFileItem, format: CopyFormat): string => {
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
    };

    const handleCopy = async (file: StorageFileItem) => {
        const format = cardFormats[file.key] || "html";
        const code = getCodeForFormat(file, format);
        const copied = await copyToClipboard(code);
        if (!copied) {
            emitToast("复制失败，请检查浏览器剪贴板权限", "error");
            return;
        }
        setCopiedKey(file.key);
        emitToast(`${format.toUpperCase()} 格式已复制`, "success");
        setTimeout(() => {
            setCopiedKey((curr) => (curr === file.key ? null : curr));
        }, 1500);
    };

    const activeUploadLabel = isUploading
        ? "上传中..."
        : uploadTargetDir && uploadTargetDir !== "_root_"
        ? `上传至「${uploadTargetDir}」`
        : selectedDir && selectedDir !== "all" && selectedDir !== "_root_"
        ? `上传至「${selectedDir}」`
        : "上传文件";

    return (
        <div className="relative w-full lg:w-[90%] max-w-[1400px] mx-auto px-4 sm:px-6 py-4 sm:py-5 space-y-3 ani-show">
            <ConfirmUI />

            {/* 全功能交互式画廊缩放灯箱 */}
            <Lightbox
                open={previewIndex !== null}
                close={() => setPreviewIndex(null)}
                index={previewIndex ?? 0}
                slides={imageSlides}
                plugins={[Zoom, Download, Counter]}
                controller={{ closeOnBackdropClick: true }}
                zoom={{
                    maxZoomPixelRatio: 8,
                    zoomInMultiplier: 2,
                    doubleTapDelay: 300,
                    doubleClickDelay: 300,
                    scrollToZoom: true,
                }}
                carousel={{ finite: imageSlides.length <= 1 }}
                render={{
                    buttonPrev: imageSlides.length <= 1 ? () => null : undefined,
                    buttonNext: imageSlides.length <= 1 ? () => null : undefined,
                }}
            />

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

            {/* Compact 2-Row Hairline Control Header (<= 115px total height) */}
            <header className="border-b border-hairline pb-2.5 space-y-2">
                {/* Row 1: Eyebrow + Title + Stats + Search + Sort + Upload/Admin Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-col min-w-0">
                        <span
                            data-gallery-eyebrow="true"
                            className="text-xs font-mono uppercase tracking-[0.2em] text-ink-muted leading-none"
                        >
                            ALBUMS · VISUAL ARCHIVE
                        </span>
                        <div className="flex items-baseline gap-2 mt-0.5">
                            <h1 className="flex items-center gap-1.5 text-base sm:text-lg font-bold tracking-tight text-ink whitespace-nowrap shrink-0">
                                <i className="ri-folder-image-line text-theme" />
                                <span>影集</span>
                            </h1>
                            <span className="text-xs font-mono text-ink-muted tabular-nums whitespace-nowrap shrink-0">
                                {totalCount} 项 · {formatFileSize(totalSize)}
                            </span>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 max-w-full">
                        {/* Search input */}
                        <div className="relative w-36 sm:w-48 shrink-0">
                            <i className="ri-search-line absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-muted text-xs pointer-events-none" />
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
                                    <i className="ri-close-line text-xs" />
                                </button>
                            ) : null}
                        </div>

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
                            <option value="newest">{t("admin_files.sort_newest", "最新上传")}</option>
                            <option value="oldest">{t("admin_files.sort_oldest", "最早上传")}</option>
                            <option value="largest">{t("admin_files.sort_largest", "最大文件")}</option>
                            <option value="smallest">{t("admin_files.sort_smallest", "最小文件")}</option>
                        </select>

                        {/* Upload target selector */}
                        {canUpload && directories.length > 0 ? (
                            <select
                                value={uploadTargetDir || (selectedDir === "all" ? "_root_" : selectedDir)}
                                onChange={(e) => setUploadTargetDir(e.target.value)}
                                title="上传目标相册"
                                aria-label="上传目标相册"
                                className="h-7 max-w-[120px] rounded-lg border border-hairline bg-surface px-2 text-xs text-ink focus:outline-none focus:border-theme cursor-pointer shrink-0"
                            >
                                <option value="_root_">默认图床</option>
                                {directories.map((d) => (
                                    <option key={d} value={d}>
                                        {d}
                                    </option>
                                ))}
                            </select>
                        ) : null}

                        {/* Create Album */}
                        {!readOnly ? (
                            <button
                                type="button"
                                onClick={() => {
                                    setNewDirName("");
                                    setIsCreateDirModalOpen(true);
                                }}
                                className="inline-flex h-7 items-center gap-1 rounded-lg border border-hairline bg-surface px-2 text-xs font-medium text-ink hover:border-theme/50 hover:text-theme transition cursor-pointer whitespace-nowrap shrink-0"
                                title="新建相册目录"
                            >
                                <i className="ri-folder-add-line text-theme text-xs" />
                                <span className="hidden sm:inline">新建相册</span>
                            </button>
                        ) : null}

                        {/* Direct Upload & Random API Guide */}
                        {!readOnly ? (
                            <button
                                type="button"
                                onClick={() => setIsApiModalOpen(true)}
                                className="inline-flex h-7 items-center gap-1 rounded-lg border border-hairline bg-surface px-2 text-xs font-medium text-ink hover:border-theme/50 hover:text-theme transition cursor-pointer whitespace-nowrap shrink-0"
                                title="查看 Typora / PicGo 快捷直传与随机图片 API 接口说明"
                            >
                                <i className="ri-key-2-line text-theme text-xs" />
                                <span className="hidden md:inline">直传API</span>
                            </button>
                        ) : null}

                        {/* Upload action */}
                        {canUpload ? (
                            <button
                                type="button"
                                onClick={() => fileInputRef.current?.click()}
                                disabled={isUploading}
                                className="inline-flex h-7 items-center gap-1 rounded-lg bg-theme px-2.5 text-xs font-semibold text-white hover:bg-theme-hover active:scale-95 transition disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                            >
                                <i className={`text-xs ${isUploading ? "ri-loader-4-line animate-spin" : "ri-upload-cloud-line"}`} />
                                <span>{activeUploadLabel}</span>
                            </button>
                        ) : null}

                        {/* Refresh */}
                        <button
                            type="button"
                            onClick={handleRefresh}
                            disabled={refreshing}
                            title={t("admin_files.refresh", "刷新")}
                            aria-label={t("admin_files.refresh", "刷新")}
                            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-hairline bg-surface text-ink hover:border-theme/50 hover:text-theme transition disabled:opacity-50 cursor-pointer"
                        >
                            <i className={`ri-refresh-line text-xs ${refreshing ? "animate-spin" : ""}`} />
                        </button>
                    </div>
                </div>

                {/* Row 2: Merged Album Directories + Media Type Filter + Inline Admin Batch Controls */}
                <div className="flex flex-wrap lg:flex-nowrap items-center justify-between gap-2 pt-0.5 text-xs select-none">
                    {/* Album Directories (相册目录) */}
                    <div className="flex items-center gap-1 overflow-x-auto scrollbar-none min-w-0 max-w-full">
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted whitespace-nowrap shrink-0 pr-1">
                            <i className="ri-folder-3-line text-theme" />
                            <span>相册</span>
                        </span>

                        <button
                            type="button"
                            onClick={() => {
                                setSelectedDir("all");
                                setUploadTargetDir("");
                            }}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium transition whitespace-nowrap shrink-0 cursor-pointer ${
                                selectedDir === "all"
                                    ? "bg-theme text-white"
                                    : "border border-hairline bg-surface text-ink-muted hover:text-ink hover:border-theme/40"
                            }`}
                        >
                            <span>全部</span>
                            <span className={`font-mono text-xs tabular-nums ${selectedDir === "all" ? "text-white/80" : "text-ink-muted"}`}>
                                {albumCounts.all}
                            </span>
                        </button>

                        <button
                            type="button"
                            onClick={() => {
                                setSelectedDir("_root_");
                                setUploadTargetDir("_root_");
                            }}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium transition whitespace-nowrap shrink-0 cursor-pointer ${
                                selectedDir === "_root_"
                                    ? "bg-theme text-white"
                                    : "border border-hairline bg-surface text-ink-muted hover:text-ink hover:border-theme/40"
                            }`}
                        >
                            <span>默认</span>
                            <span className={`font-mono text-xs tabular-nums ${selectedDir === "_root_" ? "text-white/80" : "text-ink-muted"}`}>
                                {albumCounts._root_}
                            </span>
                        </button>

                        {directories.map((dir) => {
                            const active = selectedDir === dir;
                            return (
                                <div
                                    key={dir}
                                    className={`group/album inline-flex items-center rounded-md transition shrink-0 ${
                                        active
                                            ? "bg-theme text-white"
                                            : "border border-hairline bg-surface text-ink-muted hover:text-ink hover:border-theme/40"
                                    }`}
                                >
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setSelectedDir(dir);
                                            setUploadTargetDir(dir);
                                        }}
                                        className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
                                    >
                                        <span>{dir}</span>
                                        <span className={`font-mono text-xs tabular-nums ${active ? "text-white/80" : "text-ink-muted"}`}>
                                            {albumCounts[dir] ?? 0}
                                        </span>
                                    </button>

                                    {!readOnly ? (
                                        <button
                                            type="button"
                                            onClick={(e) => handleDeleteDirectory(dir, e)}
                                            title={`删除相册「${dir}」`}
                                            aria-label={`删除相册「${dir}」`}
                                            className={`px-1 py-0.5 rounded-r-md shrink-0 opacity-0 group-hover/album:opacity-100 focus:opacity-100 transition cursor-pointer ${
                                                active ? "hover:bg-white/20 text-white" : "hover:bg-rose-500/15 text-rose-500"
                                            }`}
                                        >
                                            <i className="ri-close-line text-xs" />
                                        </button>
                                    ) : null}
                                </div>
                            );
                        })}
                    </div>

                    {/* Right Cluster: Media Type Filter + Inline Batch Selection */}
                    <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none shrink-0 max-w-full">
                        <span className="hidden lg:block h-3.5 w-px bg-hairline shrink-0" />

                        {/* Media Type Filter (图片/文档/视频/音频/压缩/其他/全部) */}
                        <div className="flex items-center gap-1 shrink-0">
                            {typeFilterTabs.map((tab) => {
                                const active = typeFilter === tab.key;
                                return (
                                    <button
                                        key={tab.key}
                                        type="button"
                                        onClick={() => setTypeFilter(tab.key)}
                                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium transition whitespace-nowrap shrink-0 cursor-pointer ${
                                            active
                                                ? "bg-theme/15 text-theme border border-theme/40 font-semibold"
                                                : "text-ink-muted hover:text-ink hover:bg-surface border border-transparent"
                                        }`}
                                    >
                                        <i className={`${tab.icon} text-xs`} />
                                        <span>{tab.label}</span>
                                        <span className="font-mono text-xs opacity-75 tabular-nums">
                                            {tab.count}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>

                        {/* Admin Batch Selection Inline */}
                        {!readOnly ? (
                            <>
                                <span className="h-3.5 w-px bg-hairline shrink-0" />
                                <label className="inline-flex items-center gap-1 cursor-pointer text-xs font-medium text-ink-muted hover:text-ink whitespace-nowrap shrink-0">
                                    <input
                                        type="checkbox"
                                        checked={filteredFiles.length > 0 && selectedKeys.size === filteredFiles.length}
                                        onChange={toggleSelectAll}
                                        className="h-3.5 w-3.5 rounded text-theme focus:ring-theme cursor-pointer"
                                    />
                                    <span>{t("admin_files.select_all", "全选")}</span>
                                    {selectedKeys.size > 0 ? (
                                        <span className="font-mono text-theme font-semibold">({selectedKeys.size})</span>
                                    ) : null}
                                </label>

                                {selectedKeys.size > 0 ? (
                                    <div className="flex items-center gap-1 shrink-0">
                                        <button
                                            type="button"
                                            onClick={() => openMoveModal(Array.from(selectedKeys))}
                                            className="inline-flex items-center gap-1 rounded-md bg-theme/10 px-2 py-0.5 text-xs font-semibold text-theme transition hover:bg-theme/20 whitespace-nowrap shrink-0 cursor-pointer"
                                        >
                                            <i className="ri-folder-transfer-line text-xs" />
                                            <span>移动</span>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={handleDeleteBatch}
                                            className="inline-flex items-center gap-1 rounded-md bg-rose-500/10 px-2 py-0.5 text-xs font-semibold text-rose-600 dark:text-rose-400 transition hover:bg-rose-500/20 whitespace-nowrap shrink-0 cursor-pointer"
                                        >
                                            <i className="ri-delete-bin-line text-xs" />
                                            <span>删除</span>
                                        </button>
                                    </div>
                                ) : null}
                            </>
                        ) : null}
                    </div>
                </div>
            </header>

            {/* Cards Grid (首格虚线嵌入上传 + 比例克制的画廊卡片网格) */}
            {loading ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3.5 animate-pulse">
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((i) => (
                        <div key={i} className="overflow-hidden rounded-xl border border-hairline bg-surface">
                            <div className="aspect-[4/3] max-h-44 w-full bg-elevated" />
                            <div className="p-2.5 space-y-2">
                                <div className="h-3.5 w-3/4 rounded bg-elevated" />
                                <div className="h-6 w-full rounded-lg bg-elevated" />
                            </div>
                        </div>
                    ))}
                </div>
            ) : !canUpload && filteredFiles.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-xl border border-hairline bg-surface/60 py-14 text-center">
                    <i className="ri-image-line text-3xl text-ink-muted mb-2" />
                    <p className="text-xs font-medium text-ink-muted">当前筛选条件下暂无文件</p>
                    {searchQuery || typeFilter !== "all" || selectedDir !== "all" ? (
                        <button
                            type="button"
                            onClick={() => {
                                setSearchQuery("");
                                setTypeFilter("all");
                                setSelectedDir("all");
                            }}
                            className="mt-3 rounded-lg border border-hairline bg-surface px-3 py-1 text-xs font-medium text-ink hover:border-theme/50 hover:text-theme transition cursor-pointer whitespace-nowrap shrink-0"
                        >
                            查看全部文件
                        </button>
                    ) : null}
                </div>
            ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3.5">
                    {/* 首格虚线内嵌上传卡片 (跟图片等高，点击或拖拽直接上传) */}
                    {canUpload ? (
                        <div
                            onDragOver={handleDragOver}
                            onDragLeave={handleDragLeave}
                            onDrop={handleDrop}
                            onClick={() => fileInputRef.current?.click()}
                            className={`group relative flex flex-col items-center justify-center min-h-[220px] rounded-xl border-2 border-dashed cursor-pointer transition-all duration-150 p-4 select-none ${
                                isDragging
                                    ? "border-theme bg-theme/10 scale-[1.01]"
                                    : "border-hairline bg-surface/60 hover:border-theme hover:bg-theme/5"
                            }`}
                        >
                            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-canvas border border-hairline text-ink-muted group-hover:text-theme group-hover:border-theme/40 transition-all mb-2">
                                <i className={`text-xl ${isUploading ? "ri-loader-4-line animate-spin text-theme" : "ri-upload-cloud-2-line"}`} />
                            </div>
                            <span className="font-semibold text-xs text-ink group-hover:text-theme transition-colors text-center">
                                {isUploading
                                    ? "上传处理中..."
                                    : uploadTargetDir && uploadTargetDir !== "_root_"
                                    ? `上传至「${uploadTargetDir}」`
                                    : selectedDir && selectedDir !== "all" && selectedDir !== "_root_"
                                    ? `上传至「${selectedDir}」`
                                    : "上传或拖拽图片"}
                            </span>
                            <span className="text-xs text-ink-muted mt-1 text-center">
                                支持 JPG/PNG/WebP，可直接 Ctrl+V 粘贴
                            </span>
                        </div>
                    ) : null}

                    {filteredFiles.map((file) => {
                        const fileName = file.key.split("/").pop() || file.key;
                        const category = getFileCategory(file.contentType, file.key);
                        const isImage = category === "image";
                        const isSelected = selectedKeys.has(file.key);
                        const currentFormat = cardFormats[file.key] || "html";
                        const displayCode = getCodeForFormat(file, currentFormat);
                        const isCopied = copiedKey === file.key;

                        return (
                            <div
                                key={file.key}
                                className={`group relative flex flex-col justify-between overflow-hidden rounded-xl border bg-surface transition hover:border-theme/40 hover:shadow-sm ${
                                    isSelected
                                        ? "border-theme ring-2 ring-theme/20"
                                        : "border-hairline"
                                }`}
                            >
                                {/* Top Overlay Controls: Checkbox, Move, Delete (admin-only) */}
                                {!readOnly ? (
                                    <>
                                        <div className="absolute left-2 top-2 z-10">
                                            <input
                                                type="checkbox"
                                                checked={isSelected}
                                                onChange={() => toggleSelectKey(file.key)}
                                                className="h-3.5 w-3.5 rounded text-theme focus:ring-theme cursor-pointer shadow-sm"
                                            />
                                        </div>
                                        <div className="absolute right-2 top-2 z-10 flex items-center gap-1">
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    openMoveModal([file.key]);
                                                }}
                                                title="移动至相册"
                                                className="flex h-6 w-6 items-center justify-center rounded-md border border-hairline bg-surface/90 text-ink-muted shadow-sm backdrop-blur-sm transition hover:border-theme hover:bg-theme hover:text-white cursor-pointer"
                                            >
                                                <i className="ri-folder-transfer-line text-xs" />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    handleDeleteSingle(file);
                                                }}
                                                title={t("admin_files.delete", "删除")}
                                                className="flex h-6 w-6 items-center justify-center rounded-md border border-hairline bg-surface/90 text-rose-500 shadow-sm backdrop-blur-sm transition hover:border-rose-500 hover:bg-rose-500 hover:text-white cursor-pointer"
                                            >
                                                <i className="ri-delete-bin-line text-xs" />
                                            </button>
                                        </div>
                                    </>
                                ) : null}

                                {/* Preview Area (图片点击直接画廊大图预览并翻页，非图片点击在新标签打开直链) */}
                                <div
                                    onClick={() => {
                                        if (isImage) {
                                            const idx = imageFilesOnly.findIndex((f) => f.key === file.key);
                                            if (idx !== -1) setPreviewIndex(idx);
                                        } else {
                                            window.open(file.url, "_blank");
                                        }
                                    }}
                                    className="aspect-[4/3] max-h-44 w-full overflow-hidden bg-canvas/70 flex items-center justify-center relative cursor-pointer group/img border-b border-hairline"
                                    title={isImage ? "点击画廊大图全屏预览 (支持左右切换翻页)" : "点击在新标签页打开文件"}
                                >
                                    {isImage ? (
                                        <img
                                            src={file.url}
                                            alt={fileName}
                                            loading="lazy"
                                            className="max-h-full max-w-full object-contain p-1.5 transition duration-300 group-hover/img:scale-105"
                                            onError={(e) => {
                                                (e.target as HTMLElement).style.display = "none";
                                            }}
                                        />
                                    ) : (
                                        <div className="flex flex-col items-center justify-center text-ink-muted p-2 text-center group-hover/img:scale-105 transition-transform">
                                            {category === "video" ? <i className="ri-movie-2-line text-3xl text-sky-500 mb-1" /> : null}
                                            {category === "audio" ? <i className="ri-music-2-line text-3xl text-emerald-500 mb-1" /> : null}
                                            {category === "archive" ? <i className="ri-folder-zip-line text-3xl text-amber-500 mb-1" /> : null}
                                            {category === "document" ? <i className="ri-file-text-line text-3xl text-indigo-500 mb-1" /> : null}
                                            {category === "other" ? <i className="ri-file-3-line text-3xl text-ink-muted mb-1" /> : null}
                                            <span className="text-xs uppercase font-mono font-semibold tracking-wider px-2 py-0.5 rounded-full border border-hairline bg-surface text-ink-muted">
                                                {file.key.split(".").pop() || "FILE"}
                                            </span>
                                        </div>
                                    )}
                                </div>

                                {/* Crisp Compact Metadata & Copy Footer */}
                                <div className="p-2.5 flex flex-col gap-1.5">
                                    {/* Metadata: Filename, size, date */}
                                    <div>
                                        <p
                                            className="truncate text-xs font-medium text-ink"
                                            title={fileName}
                                        >
                                            {fileName}
                                        </p>
                                        <div className="mt-0.5 flex items-center justify-between gap-1 text-xs text-ink-muted tabular-nums">
                                            <div className="flex items-center gap-1 min-w-0">
                                                <span className="whitespace-nowrap shrink-0">{formatDate(file.uploaded)}</span>
                                                {file.directory ? (
                                                    <span className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded bg-theme/10 text-theme font-medium text-xs leading-none truncate max-w-[76px] whitespace-nowrap" title={`所属相册: ${file.directory}`}>
                                                        <i className="ri-folder-line text-xs shrink-0" />
                                                        <span className="truncate">{file.directory}</span>
                                                    </span>
                                                ) : null}
                                            </div>
                                            <span className="whitespace-nowrap shrink-0 font-mono">{formatFileSize(file.size)}</span>
                                        </div>
                                    </div>

                                    {/* Link code box: Click to copy & turns green on copy */}
                                    <div
                                        onClick={(e) => {
                                            e.preventDefault();
                                            e.stopPropagation();
                                            void handleCopy(file);
                                        }}
                                        title="点击一键复制当前格式代码"
                                        className={`w-full select-none rounded-lg px-2 py-1 text-xs font-mono cursor-pointer transition-all duration-200 truncate ${
                                            isCopied
                                                ? "border border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-semibold"
                                                : "border border-hairline bg-canvas/60 text-ink-muted hover:text-ink hover:border-theme/40"
                                        }`}
                                    >
                                        {displayCode}
                                    </div>

                                    {/* 4-Color Format Switcher Buttons */}
                                    <div className="grid grid-cols-4 gap-1 pt-1.5 border-t border-hairline text-xs">
                                        {/* 1. Raw URL (Lime Green) */}
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setCardFormats((prev) => ({
                                                    ...prev,
                                                    [file.key]: "url",
                                                }))
                                            }
                                            title="切换为 URL 格式"
                                            className={`flex items-center justify-center rounded-md py-0.5 transition text-xs font-semibold cursor-pointer ${
                                                currentFormat === "url"
                                                    ? "bg-lime-500 text-white font-bold shadow-sm"
                                                    : "border border-hairline text-ink-muted hover:border-lime-500 hover:text-lime-600"
                                            }`}
                                        >
                                            <i className="ri-link text-xs" />
                                        </button>

                                        {/* 2. HTML (Amber Yellow) */}
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setCardFormats((prev) => ({
                                                    ...prev,
                                                    [file.key]: "html",
                                                }))
                                            }
                                            title="切换为 HTML 格式"
                                            className={`flex items-center justify-center rounded-md py-0.5 transition text-xs font-bold cursor-pointer ${
                                                currentFormat === "html"
                                                    ? "bg-amber-400 text-neutral-900 font-bold shadow-sm"
                                                    : "border border-hairline text-ink-muted hover:border-amber-400 hover:text-amber-500"
                                            }`}
                                        >
                                            &lt;/&gt;
                                        </button>

                                        {/* 3. Markdown (Sky Blue) */}
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setCardFormats((prev) => ({
                                                    ...prev,
                                                    [file.key]: "markdown",
                                                }))
                                            }
                                            title="切换为 Markdown 格式"
                                            className={`flex items-center justify-center rounded-md py-0.5 transition text-xs font-bold cursor-pointer ${
                                                currentFormat === "markdown"
                                                    ? "bg-sky-400 text-white font-bold shadow-sm"
                                                    : "border border-hairline text-ink-muted hover:border-sky-400 hover:text-sky-500"
                                            }`}
                                        >
                                            M&darr;
                                        </button>

                                        {/* 4. BBCode (Rose Red) */}
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setCardFormats((prev) => ({
                                                    ...prev,
                                                    [file.key]: "bbcode",
                                                }))
                                            }
                                            title="切换为 BBCode 格式"
                                            className={`flex items-center justify-center rounded-md py-0.5 transition text-xs font-bold cursor-pointer ${
                                                currentFormat === "bbcode"
                                                    ? "bg-rose-400 text-white font-bold shadow-sm"
                                                    : "border border-hairline text-ink-muted hover:border-rose-400 hover:text-rose-500"
                                            }`}
                                        >
                                            BB
                                        </button>
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {/* Load more button */}
            {hasMore ? (
                <div className="flex justify-center pt-3">
                    <button
                        type="button"
                        onClick={handleLoadMore}
                        disabled={loadingMore}
                        className="inline-flex items-center gap-2 rounded-full border border-hairline bg-surface px-5 py-2 text-xs font-medium text-ink shadow-sm transition hover:border-theme/50 hover:text-theme disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                    >
                        {loadingMore ? <i className="ri-loader-4-line animate-spin" /> : null}
                        <span>{t("admin_files.load_more", "加载更多")}</span>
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
                                <i className="ri-folder-add-line" />
                            </span>
                            <h3 className="font-semibold text-sm text-ink">新建相册目录</h3>
                        </div>
                        <button
                            type="button"
                            onClick={() => setIsCreateDirModalOpen(false)}
                            className="text-ink-muted hover:text-ink cursor-pointer"
                        >
                            <i className="ri-close-line text-lg font-bold" />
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
                                <i className="ri-folder-transfer-line" />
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
                        >
                            <i className="ri-close-line text-lg font-bold" />
                        </button>
                    </div>

                    <div className="mt-4 flex flex-col gap-3">
                        <p className="text-xs text-ink-muted">
                            请选择要将所选文件移动到的目标相册：
                        </p>

                        <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1">
                            {/* 默认根目录 */}
                            <div
                                onClick={() => setMoveTargetDir("_root_")}
                                className={`flex items-center justify-between p-2.5 rounded-xl border text-xs cursor-pointer transition select-none ${
                                    moveTargetDir === "_root_"
                                        ? "border-theme bg-theme/10 font-semibold text-theme"
                                        : "border-hairline hover:border-theme/40 text-ink"
                                }`}
                            >
                                <div className="flex items-center gap-2">
                                    <i className="ri-home-4-line text-sm" />
                                    <span>默认图床 (根目录)</span>
                                </div>
                                {moveTargetDir === "_root_" ? (
                                    <i className="ri-check-line text-theme font-bold" />
                                ) : null}
                            </div>

                            {/* 各自定义相册 */}
                            {directories.map((dir) => (
                                <div
                                    key={dir}
                                    onClick={() => setMoveTargetDir(dir)}
                                    className={`flex items-center justify-between p-2.5 rounded-xl border text-xs cursor-pointer transition select-none ${
                                        moveTargetDir === dir
                                            ? "border-theme bg-theme/10 font-semibold text-theme"
                                            : "border-hairline hover:border-theme/40 text-ink"
                                    }`}
                                >
                                    <div className="flex items-center gap-2">
                                        <i className="ri-folder-3-line text-sm text-theme" />
                                        <span>{dir}</span>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <span className="text-xs text-ink-muted font-mono font-normal">
                                            {albumCounts[dir] ?? 0} 个文件
                                        </span>
                                        {moveTargetDir === dir ? (
                                            <i className="ri-check-line text-theme font-bold" />
                                        ) : null}
                                    </div>
                                </div>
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
                                    <i className="ri-folder-add-line" />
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
                                    const finalTarget = moveTargetDir === "__custom__" ? customMoveDirName.trim() : moveTargetDir;
                                    if (moveTargetDir === "__custom__" && !finalTarget) {
                                        emitToast("请输入新相册名称", "error");
                                        return;
                                    }
                                    void handleExecuteMove(finalTarget);
                                }}
                                disabled={isMoving || (moveTargetDir === "__custom__" && !customMoveDirName.trim())}
                                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-theme text-white text-xs font-semibold shadow-sm hover:bg-theme-hover transition active:scale-95 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                            >
                                {isMoving ? <i className="ri-loader-4-line animate-spin" /> : null}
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
                                <i className="ri-key-2-line" />
                            </span>
                            <h3 className="font-semibold text-sm text-ink">第三方写作软件直传 & 随机图 API</h3>
                        </div>
                        <button type="button" onClick={() => setIsApiModalOpen(false)} className="text-ink-muted hover:text-ink cursor-pointer">
                            <i className="ri-close-line text-lg font-bold" />
                        </button>
                    </div>

                    <div className="flex-1 overflow-y-auto space-y-3.5 py-3 text-xs leading-relaxed text-ink-muted">
                        {/* 1. Typora / 本地编辑器一键配置 */}
                        <div className="p-3.5 rounded-xl bg-canvas/70 border border-hairline space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-semibold text-xs text-ink flex items-center gap-1.5 min-w-0">
                                    <i className="ri-quill-pen-line text-theme shrink-0" />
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
                                <i className="ri-image-add-line text-theme" />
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
                                    <i className="ri-shuffle-line text-theme shrink-0" />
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
