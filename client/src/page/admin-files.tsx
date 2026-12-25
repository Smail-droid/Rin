import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "wouter";
import { Modal } from "@rin/ui";
import Lightbox from "yet-another-react-lightbox";
import Zoom from "yet-another-react-lightbox/plugins/zoom";
import Download from "yet-another-react-lightbox/plugins/download";
import Counter from "yet-another-react-lightbox/plugins/counter";
import "yet-another-react-lightbox/styles.css";
import { client } from "../app/runtime";
import { useSiteConfig } from "../hooks/useSiteConfig";
import type { StorageFileItem } from "../api/client";

function formatFileSize(bytes: number): string {
    if (bytes <= 0) return "0 B";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDate(isoString: string): string {
    try {
        const d = new Date(isoString);
        return d.toLocaleDateString(undefined, {
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
        });
    } catch {
        return isoString.slice(0, 10);
    }
}

export type FileCategory = "image" | "document" | "video" | "audio" | "archive" | "other";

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

type CopyFormat = "url" | "html" | "markdown" | "bbcode";

export function AdminFilesPage({ readOnly = false }: { readOnly?: boolean } = {}) {
    const { t } = useTranslation();
    const siteConfig = useSiteConfig() as any;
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
    const [typeFilter, setTypeFilter] = useState<FileCategory | "all">("image");
    const [sortBy, setSortBy] = useState<"newest" | "oldest" | "largest" | "smallest">("newest");

    // 相册目录状态 (Album Directories)
    const [directories, setDirectories] = useState<string[]>([]);
    const [selectedDir, setSelectedDir] = useState<string>("all"); // "all" | "_root_" | album name
    const [uploadTargetDir, setUploadTargetDir] = useState<string>(""); // "" means auto/root, or album name

    // 新建相册弹窗状态
    const [isCreateDirModalOpen, setIsCreateDirModalOpen] = useState(false);
    const [newDirName, setNewDirName] = useState("");

    // 重命名相册弹窗状态
    const [renameDirTarget, setRenameDirTarget] = useState<string | null>(null);
    const [renameDirInput, setRenameDirInput] = useState("");
    const [isRenamingDir, setIsRenamingDir] = useState(false);
    const [renameDirError, setRenameDirError] = useState("");

    // 重命名文件弹窗状态
    const [renameFileTarget, setRenameFileTarget] = useState<StorageFileItem | null>(null);
    const [renameFileInput, setRenameFileInput] = useState("");
    const [isRenamingFile, setIsRenamingFile] = useState(false);
    const [renameFileError, setRenameFileError] = useState("");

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

    // Toast state & timer refs
    const [previewIndex, setPreviewIndex] = useState<number | null>(null);
    const [toastMessage, setToastMessage] = useState<string | null>(null);
    const [isApiModalOpen, setIsApiModalOpen] = useState(false);
    const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const showToast = useCallback((msg: string) => {
        if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
        setToastMessage(msg);
        toastTimerRef.current = setTimeout(() => {
            setToastMessage(null);
            toastTimerRef.current = null;
        }, 2500);
    }, []);

    useEffect(() => {
        return () => {
            if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
            if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
        };
    }, []);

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
            if (!appendCursor) {
                setDirectories(Array.from(discovered).sort());
            } else if (discovered.size > 0) {
                setDirectories((prev) => Array.from(new Set([...prev, ...discovered])).sort());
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
                    console.error("Upload error:", error);
                    showToast(`上传失败: ${typeof error.value === "string" ? error.value : "请检查权限或文件格式"}`);
                }
            } catch (err) {
                console.error("Upload failed:", err);
                showToast("上传失败，请检查网络连接");
            }
        }

        setIsUploading(false);

        if (successCount > 0) {
            const albumDesc = effectiveDir ? ` 至「${effectiveDir}」相册` : "";
            if (lastUrl) {
                navigator.clipboard?.writeText(lastUrl).catch(() => {});
                showToast(`上传成功 (${successCount} 个文件${albumDesc})，链接已复制！`);
            } else {
                showToast(`上传成功 (${successCount} 个文件${albumDesc})`);
            }
        }
    }, [showToast, uploadTargetDir, selectedDir]);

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
            const target = e.target as HTMLElement | null;
            if (
                target &&
                (target.tagName === "INPUT" ||
                    target.tagName === "TEXTAREA" ||
                    target.tagName === "SELECT" ||
                    target.isContentEditable)
            ) {
                return;
            }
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
        const counts: Record<string, number> = {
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

    // Delete single file
    const handleDeleteSingle = async (file: StorageFileItem) => {
        const fileName = file.key.split("/").pop() || file.key;
        if (!window.confirm(t("admin_files.delete_confirm", `确定要删除此文件吗？ (${fileName})`))) {
            return;
        }

        try {
            const { data, error } = await client.storage.deleteFile(file.key);
            if (data?.success) {
                setFiles((prev) => prev.filter((f) => f.key !== file.key));
                setSelectedKeys((prev) => {
                    const next = new Set(prev);
                    next.delete(file.key);
                    return next;
                });
                showToast(t("admin_files.deleted", "文件已删除"));
            } else if (error) {
                alert(`删除失败: ${typeof error.value === "string" ? error.value : "未知错误"}`);
            }
        } catch (err: any) {
            alert(`Delete failed: ${err?.message || "Unknown error"}`);
        }
    };

    // Delete batch
    const handleDeleteBatch = async () => {
        const count = selectedKeys.size;
        if (count === 0) return;

        if (!window.confirm(t("admin_files.delete_batch_confirm", `确定要删除选中的 ${count} 个文件吗？`))) {
            return;
        }

        try {
            const keysArray = Array.from(selectedKeys);
            const { data, error } = await client.storage.deleteFiles(keysArray);
            if (data?.success) {
                setFiles((prev) => prev.filter((f) => !selectedKeys.has(f.key)));
                setSelectedKeys(new Set());
                showToast(t("admin_files.batch_deleted", `已成功删除 ${data.deleted} 个文件`));
            } else if (error) {
                alert(`批量删除失败: ${typeof error.value === "string" ? error.value : "未知错误"}`);
            }
        } catch (err: any) {
            alert(`Batch delete failed: ${err?.message || "Unknown error"}`);
        }
    };

    // Album and Move Handlers
    const handleCreateDirectory = async (e?: React.FormEvent) => {
        e?.preventDefault();
        const cleanName = newDirName.trim().replace(/[^a-zA-Z0-9_\-\u4e00-\u9fa5\/]/g, '').replace(/^\/+|\/+$/g, '');
        if (!cleanName) {
            alert("请输入有效的相册名称（支持中英文、数字、中划线和下划线）");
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
                showToast(`相册「${cleanName}」创建成功！`);
            } else if (error) {
                alert(`创建相册失败: ${typeof error.value === "string" ? error.value : "未知错误"}`);
            }
        } catch (err: any) {
            alert(`创建相册失败: ${err?.message || "未知错误"}`);
        }
    };

    const handleDeleteDirectory = async (dirName: string, e?: React.MouseEvent) => {
        e?.stopPropagation();
        const count = albumCounts[dirName] || 0;
        const msg = count > 0
            ? `确定要删除相册「${dirName}」吗？\n注意：该相册内包含的 ${count} 个文件也将一并被删除！`
            : `确定要删除相册「${dirName}」吗？`;
        if (!window.confirm(msg)) return;

        try {
            const { data, error } = await client.storage.deleteDirectory(dirName);
            if (data?.success) {
                const removedKeys = new Set(
                    files
                        .filter((f) => f.directory === dirName || f.directory?.startsWith(`${dirName}/`))
                        .map((f) => f.key)
                );
                setDirectories((prev) => prev.filter((d) => d !== dirName && !d.startsWith(`${dirName}/`)));
                setFiles((prev) => prev.filter((f) => !removedKeys.has(f.key)));
                setSelectedKeys((prev) => {
                    const next = new Set(prev);
                    removedKeys.forEach((k) => next.delete(k));
                    return next;
                });
                if (selectedDir === dirName || selectedDir.startsWith(`${dirName}/`)) {
                    setSelectedDir("all");
                }
                if (uploadTargetDir === dirName || uploadTargetDir.startsWith(`${dirName}/`)) {
                    setUploadTargetDir("");
                }
                showToast(`相册「${dirName}」已删除`);
            } else if (error) {
                alert(`删除相册失败: ${typeof error.value === "string" ? error.value : "未知错误"}`);
            }
        } catch (err: any) {
            alert(`删除相册失败: ${err?.message || "未知错误"}`);
        }
    };

    const openRenameDirectoryModal = (dirName: string, e?: React.MouseEvent) => {
        e?.stopPropagation();
        setRenameDirTarget(dirName);
        setRenameDirInput(dirName);
        setRenameDirError("");
    };

    const handleRenameDirectory = async (e?: React.FormEvent) => {
        e?.preventDefault();
        if (!renameDirTarget) return;
        const cleanNew = renameDirInput
            .trim()
            .replace(/\\/g, "/")
            .replace(/[^a-zA-Z0-9_\-\u4e00-\u9fa5\/]/g, "")
            .replace(/\/+/g, "/")
            .replace(/^\/+|\/+$/g, "");
        if (!cleanNew || cleanNew === "all" || cleanNew === "_root_" || cleanNew === "root") {
            setRenameDirError("请输入有效的相册名称（支持中英文、数字、中划线和下划线）");
            return;
        }
        if (cleanNew === renameDirTarget) {
            setRenameDirTarget(null);
            return;
        }
        if (directories.includes(cleanNew)) {
            setRenameDirError(`相册「${cleanNew}」已存在，请更换其他名称`);
            return;
        }

        setIsRenamingDir(true);
        setRenameDirError("");
        try {
            const { data, error } = await client.storage.renameDirectory(renameDirTarget, cleanNew);
            if (data) {
                const oldDir = data.oldName || renameDirTarget;
                const newDir = data.newName || cleanNew;
                const movedMap = new Map((data.items || []).map((it) => [it.oldKey, it]));

                setDirectories((prev) =>
                    Array.from(
                        new Set(
                            prev.map((d) =>
                                d === oldDir
                                    ? newDir
                                    : d.startsWith(`${oldDir}/`)
                                    ? `${newDir}${d.slice(oldDir.length)}`
                                    : d
                            )
                        )
                    ).sort()
                );

                setFiles((prev) =>
                    prev.map((f) => {
                        const moved = movedMap.get(f.key);
                        if (moved) {
                            const nextDir =
                                f.directory === oldDir
                                    ? newDir
                                    : f.directory?.startsWith(`${oldDir}/`)
                                    ? `${newDir}${f.directory.slice(oldDir.length)}`
                                    : newDir;
                            return {
                                ...f,
                                key: moved.newKey,
                                url: moved.url,
                                directory: nextDir,
                            };
                        }
                        return f;
                    })
                );

                setSelectedKeys((prev) => {
                    const next = new Set<string>();
                    prev.forEach((k) => {
                        const moved = movedMap.get(k);
                        next.add(moved ? moved.newKey : k);
                    });
                    return next;
                });

                setCardFormats((prev) => {
                    const next: Record<string, CopyFormat> = { ...prev };
                    movedMap.forEach((moved, oldK) => {
                        if (next[oldK]) {
                            next[moved.newKey] = next[oldK];
                            delete next[oldK];
                        }
                    });
                    return next;
                });

                if (copiedKey && movedMap.has(copiedKey)) {
                    setCopiedKey(movedMap.get(copiedKey)!.newKey);
                }
                if (selectedDir === oldDir) {
                    setSelectedDir(newDir);
                } else if (selectedDir.startsWith(`${oldDir}/`)) {
                    setSelectedDir(`${newDir}${selectedDir.slice(oldDir.length)}`);
                }
                if (uploadTargetDir === oldDir) {
                    setUploadTargetDir(newDir);
                } else if (uploadTargetDir.startsWith(`${oldDir}/`)) {
                    setUploadTargetDir(`${newDir}${uploadTargetDir.slice(oldDir.length)}`);
                }

                setRenameDirTarget(null);
                showToast(
                    data.failedCount > 0
                        ? `相册已部分迁移至「${newDir}」（失败 ${data.failedCount} 个），正在同步最新列表`
                        : `相册「${oldDir}」已重命名为「${newDir}」`
                );
                if (hasMore || data.failedCount > 0) {
                    fetchFiles(true);
                }
            } else if (error) {
                setRenameDirError(typeof error.value === "string" ? error.value : "重命名相册失败");
            }
        } catch (err: any) {
            setRenameDirError(err?.message || "重命名相册失败");
        } finally {
            setIsRenamingDir(false);
        }
    };

    const openRenameFileModal = (file: StorageFileItem) => {
        const fileName = file.key.split("/").pop() || file.key;
        setRenameFileTarget(file);
        setRenameFileInput(fileName);
        setRenameFileError("");
    };

    const handleRenameFile = async (e?: React.FormEvent) => {
        e?.preventDefault();
        if (!renameFileTarget) return;
        const cleanNew = renameFileInput.trim();
        if (!cleanNew || cleanNew.includes("/") || cleanNew.includes("\\") || cleanNew.includes("..")) {
            setRenameFileError("文件名不能为空，且不能包含 /、\\ 或 ..");
            return;
        }

        const oldName = renameFileTarget.key.split("/").pop() || renameFileTarget.key;
        if (cleanNew === oldName) {
            setRenameFileTarget(null);
            return;
        }

        setIsRenamingFile(true);
        setRenameFileError("");
        try {
            const { data, error } = await client.storage.renameFile(renameFileTarget.key, cleanNew);
            if (data?.success) {
                const { oldKey, newKey, url, fileName } = data;
                setFiles((prev) =>
                    prev.map((f) => (f.key === oldKey ? { ...f, key: newKey, url } : f))
                );
                setSelectedKeys((prev) => {
                    if (!prev.has(oldKey)) return prev;
                    const next = new Set(prev);
                    next.delete(oldKey);
                    next.add(newKey);
                    return next;
                });
                setCardFormats((prev) => {
                    if (!prev[oldKey]) return prev;
                    const next = { ...prev, [newKey]: prev[oldKey] };
                    delete next[oldKey];
                    return next;
                });
                if (copiedKey === oldKey) {
                    setCopiedKey(newKey);
                }
                setRenameFileTarget(null);
                showToast(`已重命名为「${fileName}」`);
            } else if (error) {
                setRenameFileError(typeof error.value === "string" ? error.value : "重命名文件失败");
            }
        } catch (err: any) {
            setRenameFileError(err?.message || "重命名文件失败");
        } finally {
            setIsRenamingFile(false);
        }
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
                    })
                );

                if (cleanTarget && !directories.includes(cleanTarget)) {
                    setDirectories((prev) => Array.from(new Set([...prev, cleanTarget])).sort());
                }

                setSelectedKeys(new Set());
                setIsMoveModalOpen(false);
                setFilesToMove([]);
                showToast(`已成功将 ${data.moved} 个文件移动至「${cleanTarget || "默认图床"}」！`);
            } else if (error) {
                alert(`移动失败: ${typeof error.value === "string" ? error.value : "未知错误"}`);
            }
        } catch (err: any) {
            alert(`移动失败: ${err?.message || "未知错误"}`);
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

    const handleCopy = (file: StorageFileItem) => {
        const format = cardFormats[file.key] || "html";
        const code = getCodeForFormat(file, format);
        navigator.clipboard?.writeText(code).catch(() => {});
        setCopiedKey(file.key);
        showToast(`${format.toUpperCase()} 格式已复制！`);
        if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = setTimeout(() => {
            setCopiedKey((curr) => (curr === file.key ? null : curr));
            copiedTimerRef.current = null;
        }, 1500);
    };

    return (
        <div className="relative flex flex-col gap-6 ani-show">
            {/* Toast Notification */}
            {toastMessage && (
                <div className="fixed bottom-6 right-6 z-50 flex max-w-[90vw] items-center gap-2 rounded-xl bg-neutral-900/90 text-white px-4 py-2.5 text-sm shadow-xl backdrop-blur-md dark:bg-white/90 dark:text-neutral-900 animate-bounce">
                    <i className="ri-check-line text-emerald-400 dark:text-emerald-600 font-bold" />
                    <span>{toastMessage}</span>
                </div>
            )}

            {/* 全功能交互式画廊缩放灯箱 (支持滚轮无级放大、双击缩放、拖拽平移漫游、原图一键下载、数字计数、点击空白处秒速关闭) */}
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

            {/* Read-only gallery mode header */}
            {readOnly && (
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-black/10 dark:border-white/10">
                    <div>
                        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight t-primary flex items-center gap-2">
                            <i className="ri-folder-image-line text-theme" />
                            <span>云端图库漫游</span>
                        </h1>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                            浏览全站图库与素材原图，点击图片或输入框即可快速复制多种格式链接
                        </p>
                    </div>
                    <Link
                        href="/"
                        className="inline-flex items-center gap-1.5 rounded-full border border-black/10 bg-white px-4 py-2 text-xs font-semibold t-primary shadow-2xs transition hover:bg-neutral-50 dark:border-white/10 dark:bg-neutral-900"
                    >
                        <i className="ri-arrow-left-line" />
                        <span>返回主页</span>
                    </Link>
                </div>
            )}

            {/* Hidden file input (允许任意非危险扩展名上传) */}
            {canUpload && (
                <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    className="hidden"
                    onChange={handleFileInputChange}
                />
            )}

            {/* 1. OpenList Worker 紧凑折叠挂载条 (不到一屏绝不独占路由，与图床无缝整合) */}
            {!readOnly && (
                <div className="rounded-xl border border-black/10 bg-white dark:border-white/10 dark:bg-[#161b26] p-3 shadow-2xs">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-theme/10 text-theme text-sm">
                                <i className="ri-hard-drive-2-line" />
                            </span>
                            <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                    <span className="font-bold text-xs t-primary">OpenList 边缘目录挂载</span>
                                    <span className={`text-[10px] font-mono font-bold px-1.5 py-0.2 rounded ${
                                        siteConfig.openlistWorkerUrl ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "bg-neutral-500/10 text-neutral-400"
                                    }`}>
                                        {siteConfig.openlistWorkerUrl ? "已挂载" : "未挂载"}
                                    </span>
                                </div>
                                <p className="text-[11px] text-neutral-400 truncate mt-0.5">
                                    {siteConfig.openlistWorkerUrl ? siteConfig.openlistWorkerUrl : "基于 doc.oplist.org.cn 规范的 Cloudflare Worker 网盘多源目录索引"}
                                </p>
                            </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                            {siteConfig.openlistWorkerUrl && (
                                <a
                                    href={siteConfig.openlistWorkerUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="px-2.5 py-1 rounded-lg border border-black/10 dark:border-white/10 text-xs font-semibold t-primary hover:border-theme transition flex items-center gap-1"
                                >
                                    <i className="ri-external-link-line text-theme" />
                                    <span>浏览网盘</span>
                                </a>
                            )}
                            <Link
                                href="/admin/openlist"
                                className="px-2.5 py-1 rounded-lg bg-theme/10 hover:bg-theme/20 text-theme text-xs font-semibold transition"
                            >
                                挂载配置
                            </Link>
                        </div>
                    </div>
                </div>
            )}

            {/* 2. Upload History & Management */}
            <div className="flex flex-col gap-3">
                {/* Section Header */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/5 pb-2.5 dark:border-white/5">
                    <div className="flex items-center gap-3">
                        <h2 className="flex items-center gap-2 text-base font-bold t-primary">
                            <i className="ri-folder-image-line text-theme" />
                            <span>图库相册</span>
                        </h2>
                        <div className="flex items-center gap-2 text-xs">
                            <span className="rounded-full bg-neutral-100 dark:bg-white/10 px-2 py-0.5 font-semibold text-neutral-600 dark:text-neutral-300 text-[11px]">
                                {loading ? "— 个文件" : `${totalCount} 个文件`}
                            </span>
                            <span className="rounded-full bg-neutral-100 dark:bg-white/10 px-2 py-0.5 font-semibold text-neutral-600 dark:text-neutral-300 text-[11px]">
                                {loading ? "—" : formatFileSize(totalSize)}
                            </span>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        {/* 目标相册快捷选择器 */}
                        {canUpload && directories.length > 0 && (
                            <div className="flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-xl bg-black/5 dark:bg-white/5 border border-black/5 dark:border-white/5">
                                <span className="text-neutral-400 font-medium">目标:</span>
                                <select
                                    value={uploadTargetDir || (selectedDir === "all" ? "_root_" : selectedDir)}
                                    onChange={(e) => setUploadTargetDir(e.target.value)}
                                    className="bg-transparent font-bold t-primary focus:outline-none cursor-pointer text-xs"
                                >
                                    <option value="_root_">默认图床 (根目录)</option>
                                    {directories.map((d) => (
                                        <option key={d} value={d}>
                                            {d}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        )}
                        {!readOnly && (
                            <button
                                type="button"
                                onClick={() => setIsApiModalOpen(true)}
                                className="inline-flex items-center gap-1.5 rounded-xl border border-black/10 dark:border-white/10 bg-w px-2.5 py-1.5 text-xs font-semibold t-primary shadow-2xs hover:border-theme transition cursor-pointer"
                                title="查看 Typora / PicGo 快捷直传与随机图片 API 接口说明"
                            >
                                <i className="ri-key-2-line text-theme" />
                                <span>直传API & 随机图</span>
                            </button>
                        )}
                        {canUpload && (
                            <button
                                type="button"
                                onClick={() => fileInputRef.current?.click()}
                                disabled={isUploading}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-theme px-3.5 py-1.5 text-xs font-bold text-white shadow-2xs hover:bg-theme-hover active:scale-95 transition disabled:opacity-50"
                            >
                                <i className="ri-upload-cloud-line text-sm" />
                                <span>
                                    {isUploading
                                        ? "正在上传..."
                                        : uploadTargetDir && uploadTargetDir !== "_root_"
                                        ? `上传至「${uploadTargetDir}」`
                                        : selectedDir && selectedDir !== "all" && selectedDir !== "_root_"
                                        ? `上传至「${selectedDir}」`
                                        : "上传媒体与文件"}
                                </span>
                            </button>
                        )}
                        <button
                            onClick={handleRefresh}
                            disabled={refreshing}
                            className="inline-flex items-center gap-1 rounded-xl border border-black/10 bg-w px-2.5 py-1.5 text-xs font-semibold t-primary shadow-2xs transition hover:bg-neutral-50 dark:border-white/10 dark:hover:bg-white/5 disabled:opacity-50"
                        >
                            <i className={`ri-refresh-line text-xs ${refreshing ? "animate-spin" : ""}`} />
                            <span>{t("admin_files.refresh", "刷新")}</span>
                        </button>
                    </div>
                </div>

                {/* 相册/目录横向切换与管理栏 */}
                <div className="flex flex-col gap-2 p-3 rounded-2xl bg-black/[0.02] dark:bg-white/[0.02] border border-black/5 dark:border-white/5">
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-xs font-bold t-primary">
                            <i className="ri-folder-image-line text-theme" />
                            <span>相册目录</span>
                            <span className="text-[11px] font-normal text-neutral-400">
                                ({loading ? "—" : `${directories.length + 1} 个相册`})
                            </span>
                        </div>

                        {!readOnly && (
                            <button
                                type="button"
                                onClick={() => {
                                    setNewDirName("");
                                    setIsCreateDirModalOpen(true);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-theme/10 hover:bg-theme/20 text-theme text-xs font-bold transition active:scale-95 cursor-pointer"
                            >
                                <i className="ri-folder-add-line text-xs" />
                                <span>新建相册</span>
                            </button>
                        )}
                    </div>

                    <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none text-xs select-none">
                        {/* 全部相册 */}
                        <button
                            type="button"
                            onClick={() => {
                                setSelectedDir("all");
                                setUploadTargetDir("");
                            }}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-semibold transition whitespace-nowrap cursor-pointer ${
                                selectedDir === "all"
                                    ? "bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 shadow-xs"
                                    : "bg-black/5 dark:bg-white/5 text-neutral-600 dark:text-neutral-300 hover:bg-black/10 dark:hover:bg-white/10"
                            }`}
                        >
                            <i className="ri-apps-2-line" />
                            <span>全部文件</span>
                            <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                                selectedDir === "all" ? "bg-white/20 dark:bg-black/20 text-white dark:text-neutral-900" : "bg-black/10 dark:bg-white/10 text-neutral-500 dark:text-neutral-400"
                            }`}>
                                {albumCounts.all}
                            </span>
                        </button>

                        {/* 默认图床 (未分类) */}
                        <button
                            type="button"
                            onClick={() => {
                                setSelectedDir("_root_");
                                setUploadTargetDir("_root_");
                            }}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-semibold transition whitespace-nowrap cursor-pointer ${
                                selectedDir === "_root_"
                                    ? "bg-theme text-white shadow-xs"
                                    : "bg-black/5 dark:bg-white/5 text-neutral-600 dark:text-neutral-300 hover:bg-black/10 dark:hover:bg-white/10"
                            }`}
                        >
                            <i className="ri-home-4-line" />
                            <span>默认图床 (根目录)</span>
                            <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                                selectedDir === "_root_" ? "bg-white/25 text-white" : "bg-black/10 dark:bg-white/10 text-neutral-500 dark:text-neutral-400"
                            }`}>
                                {albumCounts._root_}
                            </span>
                        </button>

                        {/* 自定义相册列表 */}
                        {directories.map((dir) => {
                            const active = selectedDir === dir;
                            const isWallpaper = dir.toLowerCase().includes("wallpaper") || dir.includes("壁纸");
                            return (
                                <div
                                    key={dir}
                                    className={`group/album inline-flex items-center rounded-xl transition ${
                                        active
                                            ? "bg-theme text-white shadow-xs"
                                            : "bg-black/5 dark:bg-white/5 text-neutral-600 dark:text-neutral-300 hover:bg-black/10 dark:hover:bg-white/10"
                                    }`}
                                >
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setSelectedDir(dir);
                                            setUploadTargetDir(dir);
                                        }}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold whitespace-nowrap cursor-pointer"
                                    >
                                        <i className={isWallpaper ? "ri-image-2-line" : "ri-folder-3-line"} />
                                        <span>{dir}</span>
                                        <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                                            active ? "bg-white/25 text-white" : "bg-black/10 dark:bg-white/10 text-neutral-500 dark:text-neutral-400"
                                        }`}>
                                            {albumCounts[dir] ?? 0}
                                        </span>
                                    </button>

                                    {!readOnly && (
                                        <div
                                            className={`flex items-center gap-0.5 pr-1 transition ${
                                                active ? "opacity-100" : "opacity-100 sm:opacity-0 sm:group-hover/album:opacity-100"
                                            }`}
                                        >
                                            <button
                                                type="button"
                                                onClick={(e) => openRenameDirectoryModal(dir, e)}
                                                title={`重命名相册「${dir}」`}
                                                className={`p-1 rounded-lg transition cursor-pointer ${
                                                    active ? "hover:bg-white/20 text-white" : "hover:bg-theme/15 text-theme"
                                                }`}
                                            >
                                                <i className="ri-edit-line text-xs" />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={(e) => handleDeleteDirectory(dir, e)}
                                                title={`删除相册「${dir}」`}
                                                className={`p-1 rounded-lg transition cursor-pointer ${
                                                    active ? "hover:bg-white/20 text-white" : "hover:bg-rose-500/20 text-rose-500"
                                                }`}
                                            >
                                                <i className="ri-close-line text-xs" />
                                            </button>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </div>

                {/* 分类快捷筛选 Tab 栏 (默认选中图片相册，非图片需点击切换) */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none text-xs select-none">
                    {[
                        { key: "image", label: "图片相册", icon: "ri-image-line", count: categoryCounts.image },
                        { key: "document", label: "文档资料", icon: "ri-file-text-line", count: categoryCounts.document },
                        { key: "video", label: "视频媒体", icon: "ri-movie-line", count: categoryCounts.video },
                        { key: "audio", label: "音频音乐", icon: "ri-music-2-line", count: categoryCounts.audio },
                        { key: "archive", label: "压缩包", icon: "ri-folder-zip-line", count: categoryCounts.archive },
                        { key: "other", label: "其他格式", icon: "ri-file-line", count: categoryCounts.other },
                        { key: "all", label: "全部文件", icon: "ri-archive-line", count: categoryCounts.all },
                    ].map((tab) => {
                        const active = typeFilter === tab.key;
                        return (
                            <button
                                key={tab.key}
                                type="button"
                                onClick={() => setTypeFilter(tab.key as any)}
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-semibold transition whitespace-nowrap cursor-pointer ${
                                    active
                                        ? "bg-theme text-white shadow-xs"
                                        : "bg-black/5 dark:bg-white/5 text-neutral-600 dark:text-neutral-300 hover:bg-black/10 dark:hover:bg-white/10"
                                }`}
                            >
                                <i className={tab.icon} />
                                <span>{tab.label}</span>
                                <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                                    active ? "bg-white/25 text-white" : "bg-black/10 dark:bg-white/10 text-neutral-500 dark:text-neutral-400"
                                }`}>
                                    {loading ? "—" : tab.count}
                                </span>
                            </button>
                        );
                    })}
                </div>

                {/* Search & Filter Toolbar */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                    <div className="relative flex-1">
                        <i className="ri-search-line absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400 text-sm" />
                        <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder={t("admin_files.search_placeholder", "搜索文件名...")}
                            className="w-full rounded-xl border border-black/10 bg-w pl-9 pr-3 py-2 text-sm t-primary placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-theme/30 dark:border-white/10 dark:bg-white/5"
                        />
                        {searchQuery && (
                            <button
                                onClick={() => setSearchQuery("")}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200"
                            >
                                <i className="ri-close-line text-sm" />
                            </button>
                        )}
                    </div>

                    {/* Type Filter */}
                    <select
                        value={typeFilter}
                        onChange={(e) => setTypeFilter(e.target.value as any)}
                        className="rounded-xl border border-black/10 bg-w px-3 py-2 text-sm t-primary focus:outline-none dark:border-white/10 dark:bg-neutral-900 cursor-pointer"
                    >
                        <option value="image">{t("admin_files.filter_images", "图片相册")}</option>
                        <option value="document">{t("admin_files.filter_documents", "文档资料")}</option>
                        <option value="video">视频媒体</option>
                        <option value="audio">音频音乐</option>
                        <option value="archive">压缩包</option>
                        <option value="other">{t("admin_files.filter_other", "其他格式")}</option>
                        <option value="all">{t("admin_files.filter_all", "全部类型")}</option>
                    </select>

                    {/* Sort Dropdown */}
                    <select
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value as any)}
                        className="rounded-xl border border-black/10 bg-w px-3 py-2 text-sm t-primary focus:outline-none dark:border-white/10 dark:bg-neutral-900 cursor-pointer"
                    >
                        <option value="newest">{t("admin_files.sort_newest", "最新上传")}</option>
                        <option value="oldest">{t("admin_files.sort_oldest", "最早上传")}</option>
                        <option value="largest">{t("admin_files.sort_largest", "最大文件")}</option>
                        <option value="smallest">{t("admin_files.sort_smallest", "最小文件")}</option>
                    </select>
                </div>

                {/* Batch selection bar (Admin only) */}
                {!readOnly && (
                    <div className="flex items-center justify-between pt-1">
                        <label className="flex items-center gap-2 cursor-pointer text-xs font-medium text-neutral-600 dark:text-neutral-300 select-none">
                            <input
                                type="checkbox"
                                checked={filteredFiles.length > 0 && selectedKeys.size === filteredFiles.length}
                                onChange={toggleSelectAll}
                                className="rounded text-theme focus:ring-theme"
                            />
                            <span>{t("admin_files.select_all", "全选")}</span>
                            {selectedKeys.size > 0 && (
                                <span className="text-theme font-semibold">({selectedKeys.size})</span>
                            )}
                        </label>

                        {selectedKeys.size > 0 && (
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => openMoveModal(Array.from(selectedKeys))}
                                    className="inline-flex items-center gap-1.5 rounded-lg bg-theme/10 px-3 py-1.5 text-xs font-semibold text-theme transition hover:bg-theme/20 dark:bg-theme/20 dark:hover:bg-theme/30 cursor-pointer"
                                >
                                    <i className="ri-folder-transfer-line text-xs" />
                                    <span>移动至相册 ({selectedKeys.size})</span>
                                </button>
                                <button
                                    onClick={handleDeleteBatch}
                                    className="inline-flex items-center gap-1.5 rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-600 transition hover:bg-rose-100 dark:bg-rose-950/30 dark:text-rose-400 dark:hover:bg-rose-900/40 cursor-pointer"
                                >
                                    <i className="ri-delete-bin-line" />
                                    <span>{t("admin_files.delete_selected", "删除所选")} ({selectedKeys.size})</span>
                                </button>
                            </div>
                        )}
                    </div>
                )}
            </div>

            {/* 3. Cards Grid (首格虚线嵌入上传 + 统一步骤冷灰卡片) */}
            {loading ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3.5 animate-pulse">
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((i) => (
                        <div key={i} className="rounded-xl border border-black/5 bg-w p-3 dark:border-white/5">
                            <div className="h-44 w-full rounded-lg bg-neutral-200 dark:bg-neutral-800 mb-2" />
                            <div className="h-4 w-3/4 rounded bg-neutral-200 dark:bg-neutral-800 mb-2" />
                            <div className="h-6 w-full rounded-lg bg-neutral-200 dark:bg-neutral-800" />
                        </div>
                    ))}
                </div>
            ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3.5">
                    {/* 首格虚线内嵌上传卡片 (跟图片等高，点击或拖拽直接上传，彻底消灭巨型占位框) */}
                    {canUpload && (
                        <div
                            onDragOver={handleDragOver}
                            onDragLeave={handleDragLeave}
                            onDrop={handleDrop}
                            onClick={() => fileInputRef.current?.click()}
                            className={`group relative flex flex-col items-center justify-center min-h-[290px] rounded-xl border-2 border-dashed cursor-pointer transition-all duration-150 p-4 select-none ${
                                isDragging
                                    ? "border-theme bg-theme/5 scale-[1.01]"
                                    : "border-black/15 bg-black/[0.01] hover:border-theme hover:bg-theme/[0.02] dark:border-white/15 dark:bg-white/[0.01]"
                            }`}
                        >
                            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-black/5 dark:bg-white/5 text-neutral-400 group-hover:text-theme group-hover:scale-110 transition-all mb-2 shadow-2xs">
                                <i className={`text-2xl ${isUploading ? "ri-loader-4-line animate-spin text-theme" : "ri-upload-cloud-2-line"}`} />
                            </div>
                            <span className="font-bold text-xs t-primary group-hover:text-theme transition-colors">
                                {isUploading
                                    ? "上传处理中..."
                                    : uploadTargetDir && uploadTargetDir !== "_root_"
                                    ? `上传至「${uploadTargetDir}」`
                                    : selectedDir && selectedDir !== "all" && selectedDir !== "_root_"
                                    ? `上传至「${selectedDir}」`
                                    : "上传或拖拽图片"}
                            </span>
                            <span className="text-[10px] text-neutral-400 mt-1 text-center">
                                支持 JPG/PNG/WebP，可直接 Ctrl+V 粘贴
                            </span>
                        </div>
                    )}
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
                                className={`group relative flex flex-col justify-between rounded-2xl border bg-w p-3.5 shadow-2xs transition hover:shadow-md dark:border-white/10 dark:bg-neutral-900 ${
                                    isSelected
                                        ? "border-theme ring-2 ring-theme/20"
                                        : "border-black/10"
                                }`}
                            >
                                {/* Top Overlay Controls: Checkbox, Rename, Move, Delete */}
                                {!readOnly && (
                                    <div className="absolute left-4 top-4 z-10">
                                        <input
                                            type="checkbox"
                                            checked={isSelected}
                                            onChange={() => toggleSelectKey(file.key)}
                                            className="h-4 w-4 rounded text-theme focus:ring-theme cursor-pointer shadow-xs"
                                        />
                                    </div>
                                )}
                                <div className="absolute right-4 top-4 z-10 flex items-center gap-1.5">
                                    {!readOnly && (
                                        <>
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    openRenameFileModal(file);
                                                }}
                                                title={t("admin_files.rename", "重命名文件")}
                                                className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/90 text-neutral-600 shadow-xs backdrop-blur-xs transition hover:bg-theme hover:text-white dark:bg-neutral-800/90 dark:text-neutral-300 cursor-pointer"
                                            >
                                                <i className="ri-edit-line text-xs" />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    openMoveModal([file.key]);
                                                }}
                                                title="移动至相册"
                                                className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/90 text-neutral-600 shadow-xs backdrop-blur-xs transition hover:bg-theme hover:text-white dark:bg-neutral-800/90 dark:text-neutral-300 cursor-pointer"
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
                                                className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/90 text-rose-500 shadow-xs backdrop-blur-xs transition hover:bg-rose-500 hover:text-white dark:bg-neutral-800/90 cursor-pointer"
                                            >
                                                <i className="ri-delete-bin-line text-xs" />
                                            </button>
                                        </>
                                    )}
                                </div>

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
                                    className="h-44 sm:h-48 w-full overflow-hidden rounded-xl bg-neutral-50/70 dark:bg-neutral-950/40 mb-2.5 flex items-center justify-center relative cursor-pointer group/img border border-black/5 dark:border-white/5"
                                    title={isImage ? "点击画廊大图全屏预览 (支持左右切换翻页)" : "点击在新标签页打开文件"}
                                >
                                    {isImage ? (
                                        <img
                                            src={file.url}
                                            alt={fileName}
                                            loading="lazy"
                                            className="max-h-full max-w-full object-contain p-1 transition duration-300 group-hover/img:scale-105"
                                            onError={(e) => {
                                                (e.target as HTMLElement).style.display = "none";
                                            }}
                                        />
                                    ) : (
                                        <div className="flex flex-col items-center justify-center text-neutral-400 p-2 text-center group-hover/img:scale-105 transition-transform">
                                            {category === "video" && <i className="ri-movie-2-line text-4xl text-sky-500 mb-1" />}
                                            {category === "audio" && <i className="ri-music-2-line text-4xl text-emerald-500 mb-1" />}
                                            {category === "archive" && <i className="ri-folder-zip-line text-4xl text-amber-500 mb-1" />}
                                            {category === "document" && <i className="ri-file-text-line text-4xl text-indigo-500 mb-1" />}
                                            {category === "other" && <i className="ri-file-3-line text-4xl text-neutral-400 mb-1" />}
                                            <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-black/5 dark:bg-white/10 text-neutral-600 dark:text-neutral-300">
                                                {file.key.split(".").pop() || "FILE"}
                                            </span>
                                        </div>
                                    )}
                                </div>

                                {/* Metadata: Filename, size, date */}
                                <div className="px-0.5 mb-2">
                                    <p
                                        className="truncate text-xs font-semibold text-neutral-800 dark:text-neutral-200"
                                        title={fileName}
                                    >
                                        {fileName}
                                    </p>
                                    <div className="mt-0.5 flex items-center justify-between text-[11px] text-neutral-400">
                                        <div className="flex items-center gap-1.5 min-w-0">
                                            <span>{formatDate(file.uploaded)}</span>
                                            {file.directory ? (
                                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-theme/10 text-theme font-medium text-[10px] truncate max-w-[90px]" title={`所属相册: ${file.directory}`}>
                                                    <i className="ri-folder-line text-[9px]" />
                                                    <span className="truncate">{file.directory}</span>
                                                </span>
                                            ) : null}
                                        </div>
                                        <span className="shrink-0">{formatFileSize(file.size)}</span>
                                    </div>
                                </div>

                                {/* Link code box: Click to copy & turns green on copy (prevents translation plugin popup) */}
                                <div className="mb-2">
                                    <div
                                        onClick={(e) => {
                                            e.preventDefault();
                                            e.stopPropagation();
                                            handleCopy(file);
                                        }}
                                        title="点击一键复制当前格式代码"
                                        className={`w-full select-none rounded-xl px-2.5 py-1.5 text-[11px] font-mono cursor-pointer transition-all duration-300 truncate ${
                                            isCopied
                                                ? "border-2 border-emerald-500 bg-emerald-100 text-emerald-950 dark:bg-emerald-950/60 dark:text-emerald-200 font-semibold shadow-xs scale-[1.01]"
                                                : "border border-black/10 bg-neutral-50 text-neutral-600 hover:bg-neutral-100 dark:border-white/10 dark:bg-white/5 dark:text-neutral-300 hover:border-black/20"
                                        }`}
                                    >
                                        {displayCode}
                                    </div>
                                </div>

                                {/* 4-Color Format Switcher Buttons (四色格式直观切换，经典鲜明配色) */}
                                <div className="grid grid-cols-4 gap-1 pt-1.5 border-t border-black/5 dark:border-white/5 text-xs">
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
                                        className={`flex items-center justify-center rounded-lg py-1 transition text-[11px] font-semibold cursor-pointer ${
                                            currentFormat === "url"
                                                ? "bg-lime-500 text-white font-bold shadow-xs scale-[1.02]"
                                                : "border border-black/10 dark:border-white/10 text-neutral-600 dark:text-neutral-400 hover:border-lime-500 hover:text-lime-600"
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
                                        className={`flex items-center justify-center rounded-lg py-1 transition text-[11px] font-bold cursor-pointer ${
                                            currentFormat === "html"
                                                ? "bg-amber-400 text-neutral-900 font-bold shadow-xs scale-[1.02]"
                                                : "border border-black/10 dark:border-white/10 text-neutral-600 dark:text-neutral-400 hover:border-amber-400 hover:text-amber-500"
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
                                        className={`flex items-center justify-center rounded-lg py-1 transition text-[11px] font-bold cursor-pointer ${
                                            currentFormat === "markdown"
                                                ? "bg-sky-400 text-white font-bold shadow-xs scale-[1.02]"
                                                : "border border-black/10 dark:border-white/10 text-neutral-600 dark:text-neutral-400 hover:border-sky-400 hover:text-sky-500"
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
                                        className={`flex items-center justify-center rounded-lg py-1 transition text-[10px] font-bold cursor-pointer ${
                                            currentFormat === "bbcode"
                                                ? "bg-rose-400 text-white font-bold shadow-xs scale-[1.02]"
                                                : "border border-black/10 dark:border-white/10 text-neutral-600 dark:text-neutral-400 hover:border-rose-400 hover:text-rose-500"
                                        }`}
                                    >
                                        BB
                                    </button>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {/* Load more button */}
            {hasMore && (
                <div className="flex justify-center pt-4">
                    <button
                        onClick={handleLoadMore}
                        disabled={loadingMore}
                        className="inline-flex items-center gap-2 rounded-full border border-black/10 bg-w px-6 py-2.5 text-sm font-medium t-primary shadow-2xs transition hover:bg-neutral-50 dark:border-white/10 dark:hover:bg-white/5 disabled:opacity-50"
                    >
                        {loadingMore && <i className="ri-loader-4-line animate-spin" />}
                        <span>{t("admin_files.load_more", "加载更多")}</span>
                    </button>
                </div>
            )}

            {/* 新建相册目录弹窗 */}
            {isCreateDirModalOpen && (
                <Modal
                    isOpen={isCreateDirModalOpen}
                    onRequestClose={() => setIsCreateDirModalOpen(false)}
                    contentLabel="新建相册目录"
                    panelClassName="p-4 sm:p-6 max-w-[94vw] sm:max-w-md w-full bg-white dark:bg-neutral-900 border border-black/10 dark:border-white/10 rounded-2xl shadow-2xl font-sans"
                >
                    <div className="flex items-center justify-between pb-3 border-b border-black/5 dark:border-white/5">
                        <div className="flex items-center gap-2">
                            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-theme/15 text-theme text-sm">
                                <i className="ri-folder-add-line" />
                            </span>
                            <h3 className="font-bold text-sm t-primary">新建相册目录</h3>
                        </div>
                        <button
                            type="button"
                            onClick={() => setIsCreateDirModalOpen(false)}
                            className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 cursor-pointer"
                        >
                            <i className="ri-close-line text-lg font-bold" />
                        </button>
                    </div>

                    <form onSubmit={handleCreateDirectory} className="mt-4 flex flex-col gap-3.5">
                        <div>
                            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1.5">
                                相册目录名称
                            </label>
                            <input
                                type="text"
                                value={newDirName}
                                onChange={(e) => setNewDirName(e.target.value)}
                                placeholder="例如: wallpapers 或 桌面壁纸"
                                autoFocus
                                className="w-full rounded-xl border border-black/10 bg-w px-3.5 py-2 text-sm t-primary placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-theme/30 dark:border-white/10 dark:bg-white/5"
                            />
                            <p className="mt-1 text-[11px] text-neutral-400">
                                支持中英文、数字、中划线和下划线。创建后会自动与随机图片接口 <code>?dir=名称</code> 无缝连通。
                            </p>
                        </div>

                        <div className="flex items-center justify-end gap-2 pt-2 border-t border-black/5 dark:border-white/5">
                            <button
                                type="button"
                                onClick={() => setIsCreateDirModalOpen(false)}
                                className="px-3.5 py-1.5 rounded-xl border border-black/10 dark:border-white/10 text-xs font-semibold t-primary hover:bg-neutral-50 dark:hover:bg-white/5 transition cursor-pointer"
                            >
                                取消
                            </button>
                            <button
                                type="submit"
                                disabled={!newDirName.trim()}
                                className="px-4 py-1.5 rounded-xl bg-theme text-white text-xs font-bold shadow-xs hover:bg-theme-hover transition active:scale-95 disabled:opacity-50 cursor-pointer"
                            >
                                确认创建
                            </button>
                        </div>
                    </form>
                </Modal>
            )}

            {/* 移动文件至相册弹窗 */}
            {isMoveModalOpen && (
                <Modal
                    isOpen={isMoveModalOpen}
                    onRequestClose={() => {
                        if (!isMoving) setIsMoveModalOpen(false);
                    }}
                    contentLabel="移动文件至相册"
                    panelClassName="p-4 sm:p-6 max-w-[94vw] sm:max-w-md w-full bg-white dark:bg-neutral-900 border border-black/10 dark:border-white/10 rounded-2xl shadow-2xl font-sans"
                >
                    <div className="flex items-center justify-between pb-3 border-b border-black/5 dark:border-white/5">
                        <div className="flex items-center gap-2">
                            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-theme/15 text-theme text-sm">
                                <i className="ri-folder-transfer-line" />
                            </span>
                            <h3 className="font-bold text-sm t-primary">
                                移动至相册 ({filesToMove.length} 个文件)
                            </h3>
                        </div>
                        <button
                            type="button"
                            onClick={() => setIsMoveModalOpen(false)}
                            disabled={isMoving}
                            className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 cursor-pointer disabled:opacity-50"
                        >
                            <i className="ri-close-line text-lg font-bold" />
                        </button>
                    </div>

                    <div className="mt-4 flex flex-col gap-3">
                        <p className="text-xs text-neutral-500 dark:text-neutral-400">
                            请选择要将所选文件移动到的目标相册：
                        </p>

                        <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1">
                            {/* 默认根目录 */}
                            <div
                                onClick={() => setMoveTargetDir("_root_")}
                                className={`flex items-center justify-between p-2.5 rounded-xl border text-xs cursor-pointer transition select-none ${
                                    moveTargetDir === "_root_"
                                        ? "border-theme bg-theme/10 font-bold text-theme"
                                        : "border-black/5 dark:border-white/5 hover:bg-black/[0.02] dark:hover:bg-white/[0.02] text-neutral-700 dark:text-neutral-300"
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
                                            ? "border-theme bg-theme/10 font-bold text-theme"
                                            : "border-black/5 dark:border-white/5 hover:bg-black/[0.02] dark:hover:bg-white/[0.02] text-neutral-700 dark:text-neutral-300"
                                    }`}
                                >
                                    <div className="flex items-center gap-2">
                                        <i className="ri-folder-3-line text-sm text-theme" />
                                        <span>{dir}</span>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <span className="text-[10px] text-neutral-400 font-normal">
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
                                        : "border-dashed border-black/15 dark:border-white/15 hover:border-theme"
                                }`}
                            >
                                <div className="flex items-center gap-2 text-theme font-semibold">
                                    <i className="ri-folder-add-line" />
                                    <span>新建相册并移入</span>
                                </div>
                                {moveTargetDir === "__custom__" && (
                                    <input
                                        type="text"
                                        value={customMoveDirName}
                                        onChange={(e) => setCustomMoveDirName(e.target.value)}
                                        placeholder="输入新相册名称 (如: wallpapers)"
                                        className="mt-2 w-full rounded-lg border border-black/10 bg-w px-2.5 py-1.5 text-xs t-primary placeholder-neutral-400 focus:outline-none focus:ring-1 focus:ring-theme dark:border-white/10 dark:bg-neutral-800"
                                        autoFocus
                                    />
                                )}
                            </div>
                        </div>

                        <div className="flex items-center justify-end gap-2 pt-2 border-t border-black/5 dark:border-white/5">
                            <button
                                type="button"
                                onClick={() => setIsMoveModalOpen(false)}
                                disabled={isMoving}
                                className="px-3.5 py-1.5 rounded-xl border border-black/10 dark:border-white/10 text-xs font-semibold t-primary hover:bg-neutral-50 dark:hover:bg-white/5 transition cursor-pointer disabled:opacity-50"
                            >
                                取消
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    const finalTarget = moveTargetDir === "__custom__" ? customMoveDirName.trim() : moveTargetDir;
                                    if (moveTargetDir === "__custom__" && !finalTarget) {
                                        alert("请输入新相册名称");
                                        return;
                                    }
                                    handleExecuteMove(finalTarget);
                                }}
                                disabled={isMoving || (moveTargetDir === "__custom__" && !customMoveDirName.trim())}
                                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-theme text-white text-xs font-bold shadow-xs hover:bg-theme-hover transition active:scale-95 disabled:opacity-50 cursor-pointer"
                            >
                                {isMoving && <i className="ri-loader-4-line animate-spin" />}
                                <span>{isMoving ? "正在移动..." : "确认移动"}</span>
                            </button>
                        </div>
                    </div>
                </Modal>
            )}

            {/* 重命名相册目录弹窗 */}
            {renameDirTarget && (
                <Modal
                    isOpen={Boolean(renameDirTarget)}
                    onRequestClose={() => {
                        if (!isRenamingDir) setRenameDirTarget(null);
                    }}
                    contentLabel="重命名相册目录"
                    panelClassName="p-4 sm:p-6 max-w-[94vw] sm:max-w-md w-full bg-white dark:bg-neutral-900 border border-black/10 dark:border-white/10 rounded-2xl shadow-2xl font-sans"
                >
                    <div className="flex items-center justify-between pb-3 border-b border-black/5 dark:border-white/5">
                        <div className="flex items-center gap-2">
                            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-theme/15 text-theme text-sm">
                                <i className="ri-edit-line" />
                            </span>
                            <h3 className="font-bold text-sm t-primary">重命名相册「{renameDirTarget}」</h3>
                        </div>
                        <button
                            type="button"
                            onClick={() => setRenameDirTarget(null)}
                            disabled={isRenamingDir}
                            className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 cursor-pointer disabled:opacity-50"
                        >
                            <i className="ri-close-line text-lg font-bold" />
                        </button>
                    </div>

                    <form onSubmit={handleRenameDirectory} className="mt-4 flex flex-col gap-3.5">
                        <div>
                            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1.5">
                                新相册名称
                            </label>
                            <input
                                type="text"
                                value={renameDirInput}
                                onChange={(e) => setRenameDirInput(e.target.value)}
                                disabled={isRenamingDir}
                                placeholder="例如: wallpapers 或 精选壁纸"
                                autoFocus
                                className="w-full rounded-xl border border-black/10 bg-w px-3.5 py-2 text-sm t-primary placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-theme/30 dark:border-white/10 dark:bg-white/5 disabled:opacity-60"
                            />
                            <p className="mt-1.5 text-[11px] text-neutral-400">
                                {(albumCounts[renameDirTarget] || 0) > 0
                                    ? `该相册下有 ${albumCounts[renameDirTarget]} 个文件；重命名后直链路径将随之更新，已在文章中引用的旧链接会失效。`
                                    : "支持中英文、数字、中划线和下划线。"}
                            </p>
                            {renameDirError && (
                                <p className="mt-1.5 text-xs text-rose-500 font-medium">{renameDirError}</p>
                            )}
                        </div>

                        <div className="flex items-center justify-end gap-2 pt-2 border-t border-black/5 dark:border-white/5">
                            <button
                                type="button"
                                onClick={() => setRenameDirTarget(null)}
                                disabled={isRenamingDir}
                                className="px-3.5 py-1.5 rounded-xl border border-black/10 dark:border-white/10 text-xs font-semibold t-primary hover:bg-neutral-50 dark:hover:bg-white/5 transition cursor-pointer disabled:opacity-50"
                            >
                                取消
                            </button>
                            <button
                                type="submit"
                                disabled={isRenamingDir || !renameDirInput.trim()}
                                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-theme text-white text-xs font-bold shadow-xs hover:bg-theme-hover transition active:scale-95 disabled:opacity-50 cursor-pointer"
                            >
                                {isRenamingDir && <i className="ri-loader-4-line animate-spin" />}
                                <span>{isRenamingDir ? "重命名中..." : "确认重命名"}</span>
                            </button>
                        </div>
                    </form>
                </Modal>
            )}

            {/* 重命名文件弹窗 */}
            {renameFileTarget && (
                <Modal
                    isOpen={Boolean(renameFileTarget)}
                    onRequestClose={() => {
                        if (!isRenamingFile) setRenameFileTarget(null);
                    }}
                    contentLabel="重命名文件"
                    panelClassName="p-4 sm:p-6 max-w-[94vw] sm:max-w-md w-full bg-white dark:bg-neutral-900 border border-black/10 dark:border-white/10 rounded-2xl shadow-2xl font-sans"
                >
                    <div className="flex items-center justify-between pb-3 border-b border-black/5 dark:border-white/5">
                        <div className="flex items-center gap-2">
                            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-theme/15 text-theme text-sm">
                                <i className="ri-edit-line" />
                            </span>
                            <h3 className="font-bold text-sm t-primary">重命名文件</h3>
                        </div>
                        <button
                            type="button"
                            onClick={() => setRenameFileTarget(null)}
                            disabled={isRenamingFile}
                            className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 cursor-pointer disabled:opacity-50"
                        >
                            <i className="ri-close-line text-lg font-bold" />
                        </button>
                    </div>

                    <form onSubmit={handleRenameFile} className="mt-4 flex flex-col gap-3.5">
                        <div>
                            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1.5">
                                新文件名（留空扩展名将自动沿用原后缀）
                            </label>
                            <input
                                type="text"
                                value={renameFileInput}
                                onChange={(e) => setRenameFileInput(e.target.value)}
                                disabled={isRenamingFile}
                                autoFocus
                                className="w-full rounded-xl border border-black/10 bg-w px-3.5 py-2 text-sm t-primary placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-theme/30 dark:border-white/10 dark:bg-white/5 disabled:opacity-60"
                            />
                            <p className="mt-1.5 text-[11px] text-neutral-400">
                                重命名后直链 URL 将随之变更，已在文章或封面中引用的旧链接需要同步更新。
                            </p>
                            {renameFileError && (
                                <p className="mt-1.5 text-xs text-rose-500 font-medium">{renameFileError}</p>
                            )}
                        </div>

                        <div className="flex items-center justify-end gap-2 pt-2 border-t border-black/5 dark:border-white/5">
                            <button
                                type="button"
                                onClick={() => setRenameFileTarget(null)}
                                disabled={isRenamingFile}
                                className="px-3.5 py-1.5 rounded-xl border border-black/10 dark:border-white/10 text-xs font-semibold t-primary hover:bg-neutral-50 dark:hover:bg-white/5 transition cursor-pointer disabled:opacity-50"
                            >
                                取消
                            </button>
                            <button
                                type="submit"
                                disabled={isRenamingFile || !renameFileInput.trim()}
                                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-theme text-white text-xs font-bold shadow-xs hover:bg-theme-hover transition active:scale-95 disabled:opacity-50 cursor-pointer"
                            >
                                {isRenamingFile && <i className="ri-loader-4-line animate-spin" />}
                                <span>{isRenamingFile ? "重命名中..." : "确认重命名"}</span>
                            </button>
                        </div>
                    </form>
                </Modal>
            )}

            {/* Typora / PicGo / 随机图片 API 快捷指南弹窗 */}
            {isApiModalOpen && (
                <Modal
                    isOpen={isApiModalOpen}
                    onRequestClose={() => setIsApiModalOpen(false)}
                    contentLabel="图床 API 与随机图片调用指南"
                    panelClassName="p-4 sm:p-6 max-w-[94vw] sm:max-w-xl w-full bg-white dark:bg-neutral-900 border border-black/10 dark:border-white/10 rounded-2xl shadow-2xl max-h-[85vh] flex flex-col font-sans"
                >
                    <div className="flex items-center justify-between pb-3 border-b border-black/5 dark:border-white/5 shrink-0">
                        <div className="flex items-center gap-2">
                            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-theme/15 text-theme text-sm">
                                <i className="ri-key-2-line" />
                            </span>
                            <h3 className="font-bold text-sm t-primary">第三方写作软件直传 & 随机图 API</h3>
                        </div>
                        <button onClick={() => setIsApiModalOpen(false)} className="text-neutral-400 hover:text-neutral-600 cursor-pointer">
                            <i className="ri-close-line text-lg font-bold" />
                        </button>
                    </div>

                    <div className="flex-1 overflow-y-auto space-y-4 py-3 text-xs leading-relaxed text-neutral-600 dark:text-neutral-300">
                        {/* 1. Typora / 本地编辑器一键配置 */}
                        <div className="p-3.5 rounded-xl bg-black/[0.02] dark:bg-white/[0.02] border border-black/5 dark:border-white/5 space-y-2">
                            <div className="flex items-center justify-between">
                                <span className="font-bold text-xs t-primary flex items-center gap-1.5">
                                    <i className="ri-quill-pen-line text-theme" />
                                    <span>Typora / 本地 Markdown 编辑器一键上传命令</span>
                                </span>
                                <button
                                    type="button"
                                    onClick={() => {
                                        const cmd = `curl -F "file=@$filepath" "${typeof window !== "undefined" ? window.location.origin : ""}/api/storage/upload?token=sk-7dd8-18e341d3b1c51710&dir=posts"`;
                                        navigator.clipboard.writeText(cmd);
                                        showToast("✓ Typora 上传命令已复制到剪贴板！");
                                    }}
                                    className="px-2 py-0.5 rounded-md bg-theme/15 text-theme text-[11px] font-bold hover:bg-theme/25 transition cursor-pointer"
                                >
                                    复制命令
                                </button>
                            </div>
                            <p className="text-[11px] text-neutral-400">
                                打开 Typora 设置 → 图像 → 上传服务选择 <code>Custom Command</code>，填入命令 (支持 <code>&dir=目录名</code> 自动归类)：
                            </p>
                            <pre className="p-2.5 rounded-lg bg-black/5 dark:bg-black/40 font-mono text-[11px] text-neutral-800 dark:text-neutral-200 overflow-x-auto whitespace-pre-wrap break-all select-all">
                                {`curl -F "file=@$filepath" "${typeof window !== "undefined" ? window.location.origin : ""}/api/storage/upload?token=sk-7dd8-18e341d3b1c51710&dir=posts"`}
                            </pre>
                        </div>

                        {/* 2. PicGo 自定义 Web 图床配置 */}
                        <div className="p-3.5 rounded-xl bg-black/[0.02] dark:bg-white/[0.02] border border-black/5 dark:border-white/5 space-y-2">
                            <span className="font-bold text-xs t-primary flex items-center gap-1.5">
                                <i className="ri-image-add-line text-theme" />
                                <span>PicGo / Web 图床插件配置规范</span>
                            </span>
                            <div className="space-y-1 font-mono text-[11px] bg-black/5 dark:bg-black/40 p-2.5 rounded-lg">
                                <div><strong className="text-neutral-400">API URL:</strong> <span className="text-theme">{typeof window !== "undefined" ? window.location.origin : ""}/api/storage/upload?dir=posts</span></div>
                                <div><strong className="text-neutral-400">POST 参数名:</strong> file (支持 file, image, smfile)</div>
                                <div><strong className="text-neutral-400">Header:</strong> Authorization: Bearer sk-7dd8-18e341d3b1c51710</div>
                                <div><strong className="text-neutral-400">JSON 路径:</strong> url 或 data.url</div>
                            </div>
                        </div>

                        {/* 3. 全局与指定目录随机图片 API */}
                        <div className="p-3.5 rounded-xl bg-black/[0.02] dark:bg-white/[0.02] border border-black/5 dark:border-white/5 space-y-2">
                            <div className="flex items-center justify-between">
                                <span className="font-bold text-xs t-primary flex items-center gap-1.5">
                                    <i className="ri-shuffle-line text-theme" />
                                    <span>随机图片 API 接口 (支持指定专属壁纸/封面目录)</span>
                                </span>
                                <button
                                    type="button"
                                    onClick={() => {
                                        const url = `${typeof window !== "undefined" ? window.location.origin : ""}/api/storage/random?dir=wallpapers`;
                                        navigator.clipboard.writeText(url);
                                        showToast("✓ 壁纸专属随机图链接已复制！");
                                    }}
                                    className="px-2 py-0.5 rounded-md bg-theme/15 text-theme text-[11px] font-bold hover:bg-theme/25 transition cursor-pointer"
                                >
                                    复制壁纸接口
                                </button>
                            </div>
                            <p className="text-[11px] text-neutral-400">
                                传入 <code>?dir=目录名</code> 可彻底隔离文章插图，仅从你专门收集的壁纸或背景目录中随机抽取：
                            </p>
                            <div className="space-y-1 font-mono text-[11px] bg-black/5 dark:bg-black/40 p-2.5 rounded-lg">
                                <div><strong className="text-neutral-400">精选壁纸专属随机:</strong> <code className="text-theme">{typeof window !== "undefined" ? window.location.origin : ""}/api/storage/random?dir=wallpapers</code></div>
                                <div><strong className="text-neutral-400">封面背景专属随机:</strong> <code className="text-theme">{typeof window !== "undefined" ? window.location.origin : ""}/api/storage/random?dir=backgrounds</code></div>
                                <div><strong className="text-neutral-400">纯文本直链模式:</strong> <code className="text-neutral-400">{typeof window !== "undefined" ? window.location.origin : ""}/api/storage/random?dir=wallpapers&type=url</code></div>
                            </div>
                        </div>
                    </div>
                </Modal>
            )}
        </div>
    );
}
