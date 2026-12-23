import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { Helmet } from "react-helmet";
import { client } from "../app/runtime";
import { useSiteConfig } from "../hooks/useSiteConfig";
import { siteName } from "../utils/constants";
import { useTranslation } from "react-i18next";
import { ProfileContext } from "../state/profile";
import { tryInt } from "../utils/int";
import { useSearch } from "wouter";
import { useAlert, useConfirm } from "../components/dialog";
import { Waiting } from "../components/loading";
import { MomentItem, type Moment } from "../components/moment_item";
import { PageHeader, GALLERY_CONTAINER_CLASS } from "../components/page-header";
import { emitToast } from "../utils/toast";

interface MomentStatus {
  id: string;
  label: string;
  icon: string;
}

export function MomentsPage() {
  const [moments, setMoments] = useState<Moment[]>([]);
  const [length, setLength] = useState(0);
  const [content, setContent] = useState("");
  const [loading, setLoading] = useState(false);
  const [isPublisherOpen, setIsPublisherOpen] = useState(false);
  const [editingMoment, setEditingMoment] = useState<Moment | null>(null);
  const [activeStatusId, setActiveStatusId] = useState<string>("");
  const [expandAllState, setExpandAllState] = useState<boolean | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const query = new URLSearchParams(useSearch());
  const ref = useRef("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const publisherRef = useRef<HTMLDivElement>(null);
  const { t } = useTranslation();
  const siteConfig = useSiteConfig();
  const profile = useContext(ProfileContext);
  const { showAlert, AlertUI } = useAlert();
  const { showConfirm, ConfirmUI } = useConfirm();

  const momentStatuses: MomentStatus[] = useMemo(
    () => [
      { id: "casual", label: t("moments.status_casual", { defaultValue: "随笔" }), icon: "ri-chat-1-line" },
      { id: "code", label: t("moments.status_code", { defaultValue: "代码" }), icon: "ri-code-line" },
      { id: "idea", label: t("moments.status_idea", { defaultValue: "灵感" }), icon: "ri-lightbulb-line" },
      { id: "daily", label: t("moments.status_daily", { defaultValue: "日常" }), icon: "ri-sun-line" },
      { id: "study", label: t("moments.status_study", { defaultValue: "阅读" }), icon: "ri-book-open-line" },
      { id: "chill", label: t("moments.status_chill", { defaultValue: "放空" }), icon: "ri-cup-line" },
    ],
    [t]
  );

  const limit = Math.max(10, tryInt(siteConfig.pageSize, query.get("limit")));

  function fetchMoments(page = 1, append = false) {
    if (loadingMore) return;

    const isInitialLoad = page === 1 && !append;
    if (isInitialLoad) {
      setLoading(true);
    } else {
      setLoadingMore(true);
    }

    client.moments
      .list({
        page: page,
        limit: limit,
      })
      .then(({ data }) => {
        if (data) {
          const list: Moment[] = Array.isArray((data as any).data)
            ? (data as any).data
            : Array.isArray(data)
            ? (data as any)
            : [];
          if (append) {
            setMoments((prev) => [...prev, ...list]);
          } else {
            setMoments(list);
          }
          setLength((data as any).size ?? list.length);
          setCurrentPage(page);
          setHasNextPage(Boolean((data as any).hasNext ?? list.length >= limit));
        }
      })
      .finally(() => {
        setLoading(false);
        setLoadingMore(false);
      });
  }

  function loadMore() {
    if (hasNextPage && !loadingMore) {
      fetchMoments(currentPage + 1, true);
    }
  }

  const insertFormat = (before: string, after: string = "", placeholder: string = "") => {
    const textarea = textareaRef.current;
    if (!textarea) {
      setContent((prev) => `${prev}${before}${placeholder}${after}`);
      return;
    }
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selected = content.slice(start, end);
    const insertText = selected || placeholder;
    const nextContent = content.slice(0, start) + before + insertText + after + content.slice(end);
    setContent(nextContent);
    setTimeout(() => {
      textarea.focus();
      const newCursorPos = selected
        ? start + before.length + selected.length + after.length
        : start + before.length;
      textarea.setSelectionRange(newCursorPos, newCursorPos + (selected ? 0 : placeholder.length));
    }, 0);
  };

  const handleApplyStatus = (status: MomentStatus) => {
    const isSame = activeStatusId === status.id;
    setActiveStatusId(isSame ? "" : status.id);
    const tag = `#${status.label} `;
    if (!isSame && !content.includes(tag)) {
      setContent(`${tag}${content}`);
    }
    textareaRef.current?.focus();
  };

  function handleSubmit() {
    if (!content.trim()) return;

    setLoading(true);

    if (editingMoment) {
      client.moments
        .update(editingMoment.id, { content: content.trim() })
        .then(({ error }) => {
          if (error) {
            showAlert(t("update.failed$message", { message: error.value }));
          } else {
            setContent("");
            setEditingMoment(null);
            setIsPublisherOpen(false);
            fetchMoments(1, false);
            emitToast(t("update.success"), "success");
          }
        })
        .finally(() => {
          setLoading(false);
        });
    } else {
      client.moments
        .create({ content: content.trim() })
        .then(({ error }) => {
          if (error) {
            showAlert(t("publish.failed$message", { message: error.value }));
          } else {
            setContent("");
            setIsPublisherOpen(false);
            fetchMoments(1, false);
            emitToast(t("publish.success"), "success");
          }
        })
        .finally(() => {
          setLoading(false);
        });
    }
  }

  function handleEdit(moment: Moment) {
    setEditingMoment(moment);
    setContent(moment.content);
    setIsPublisherOpen(true);
    setTimeout(() => {
      publisherRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      textareaRef.current?.focus();
    }, 100);
  }

  function handleDelete(id: number) {
    showConfirm(t("delete.title"), t("delete.confirm"), () => {
      client.moments.delete(id).then(({ error }) => {
        if (error) {
          showAlert(t("delete.failed$message", { message: error.value }));
        } else {
          fetchMoments(1, false);
          emitToast(t("delete.success"), "success");
        }
      });
    });
  }

  function openCreatePublisher() {
    setEditingMoment(null);
    setContent("");
    setIsPublisherOpen(true);
    setTimeout(() => {
      publisherRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      textareaRef.current?.focus();
    }, 100);
  }

  useEffect(() => {
    const key = `${limit}`;
    if (ref.current === key) return;
    fetchMoments(1, false);
    ref.current = key;
  }, [limit]);

  const isAllExpanded = expandAllState === true;

  return (
    <>
      <Helmet>
        <title>{`${t("moments.title")} - ${siteConfig.name}`}</title>
        <meta property="og:site_name" content={siteName} />
        <meta property="og:title" content={t("moments.title")} />
        <meta property="og:image" content={siteConfig.avatar} />
        <meta property="og:type" content="article" />
        <meta property="og:url" content={document.URL} />
      </Helmet>

      <Waiting for={!loading}>
        <main className={`${GALLERY_CONTAINER_CLASS} py-6 sm:py-8 mb-16 ani-show`}>
          <PageHeader
            eyebrow={`MOMENTS · ${length}`}
            title={t("moments.title", { defaultValue: "日常随想" })}
            subtitle={t("moments.desc", {
              count: length,
              defaultValue: `记录浮生闲步、片刻闪光与晨昏随笔，点击条目展开全文与留言。(${length} 条记事)`,
            })}
            mode={siteConfig.pageHeaderMode}
            titleFont={siteConfig.themeTitleFont as any}
            titleEffect={siteConfig.themeTitleEffect}
            bannerUrl={siteConfig.pageHeaderBannerUrl}
            actions={
              <div className="flex flex-wrap items-center gap-2">
                {moments.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => setExpandAllState(isAllExpanded ? false : true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-ink-muted hover:text-ink hover:border-theme/40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <i
                      className={
                        isAllExpanded
                          ? "ri-contract-up-down-line text-sm"
                          : "ri-expand-up-down-line text-sm"
                      }
                    />
                    <span>{isAllExpanded ? "全部收起" : "全部展开"}</span>
                  </button>
                ) : null}

                {profile?.permission ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (isPublisherOpen && !editingMoment) {
                        setIsPublisherOpen(false);
                      } else {
                        openCreatePublisher();
                      }
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white transition-colors active:scale-95 cursor-pointer whitespace-nowrap shrink-0 ${
                      isPublisherOpen
                        ? "bg-ink-muted hover:bg-ink"
                        : "bg-theme hover:bg-theme-hover"
                    }`}
                  >
                    <i className={isPublisherOpen ? "ri-close-line" : "ri-edit-line"} />
                    <span>
                      {isPublisherOpen
                        ? t("moments.collapse", { defaultValue: "收起编辑" })
                        : t("moments.new_moment", { defaultValue: "记录新灵感" })}
                    </span>
                  </button>
                ) : null}
              </div>
            }
          />

          <div className="w-full max-w-4xl mx-auto">
            {/* 管理员登录状态下的简洁可折叠发布面板 */}
            {profile?.permission && isPublisherOpen ? (
              <div
                ref={publisherRef}
                className="mb-6 rounded-2xl border border-hairline/85 bg-surface p-4 sm:p-5 shadow-sm ani-show-fast"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-hairline/75 mb-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-theme/10 text-theme text-sm shrink-0">
                      <i className="ri-quill-pen-line" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-ink">
                        {editingMoment ? "编辑动态" : "发布新动态"}
                      </h3>
                      <p className="text-xs text-ink-muted">
                        支持 Markdown 语法、代码片段与外链图片
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setIsPublisherOpen(false);
                      setEditingMoment(null);
                      setContent("");
                    }}
                    className="text-ink-muted hover:text-ink text-xs px-2.5 py-1 rounded-lg hover:bg-canvas transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    取消
                  </button>
                </div>

                {/* 话题状态快捷插入 */}
                <div className="mb-3 flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                  <span className="text-xs font-medium text-ink-muted whitespace-nowrap shrink-0 mr-1">
                    话题标记:
                  </span>
                  {momentStatuses.map((st: MomentStatus) => {
                    const isSelected = activeStatusId === st.id;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => handleApplyStatus(st)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-xs transition-colors select-none whitespace-nowrap shrink-0 font-medium cursor-pointer ${
                          isSelected
                            ? "border-theme bg-theme text-white"
                            : "border-hairline bg-canvas/60 text-ink-muted hover:text-ink hover:border-theme/40"
                        }`}
                      >
                        <i className={`${st.icon} text-xs`} />
                        <span>{st.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* 轻量 Markdown 工具栏 + 文本域 */}
                <div className="flex flex-col rounded-xl border border-hairline bg-canvas/50 overflow-hidden focus-within:border-theme transition-colors">
                  <div className="flex flex-wrap items-center gap-1 px-2.5 py-1.5 text-xs text-ink-muted border-b border-hairline/75 bg-surface/60">
                    <button
                      type="button"
                      onClick={() => insertFormat("**", "**", "加粗文字")}
                      className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-canvas hover:text-theme transition-colors cursor-pointer"
                      title="加粗 (**)"
                    >
                      <i className="ri-bold font-bold" />
                    </button>
                    <button
                      type="button"
                      onClick={() => insertFormat("*", "*", "斜体文字")}
                      className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-canvas hover:text-theme transition-colors cursor-pointer"
                      title="斜体 (*)"
                    >
                      <i className="ri-italic" />
                    </button>
                    <button
                      type="button"
                      onClick={() => insertFormat("> ", "", "引用内容")}
                      className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-canvas hover:text-theme transition-colors cursor-pointer"
                      title="引用文段 (>)"
                    >
                      <i className="ri-double-quotes-l" />
                    </button>
                    <button
                      type="button"
                      onClick={() => insertFormat("`", "`", "code")}
                      className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-canvas hover:text-theme transition-colors cursor-pointer"
                      title="行内代码 (`)"
                    >
                      <i className="ri-code-s-slash-line" />
                    </button>
                    <button
                      type="button"
                      onClick={() => insertFormat("[", "](https://)", "链接文字")}
                      className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-canvas hover:text-theme transition-colors cursor-pointer"
                      title="插入超链接 [文字](URL)"
                    >
                      <i className="ri-link" />
                    </button>
                    <button
                      type="button"
                      onClick={() => insertFormat("![图片描述](", ")", "https://")}
                      className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-canvas hover:text-theme transition-colors cursor-pointer"
                      title="插入图片链接"
                    >
                      <i className="ri-image-line" />
                    </button>
                    <button
                      type="button"
                      onClick={() => insertFormat("```bash\n", "\n```", "echo 'Hello'")}
                      className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-canvas hover:text-theme transition-colors cursor-pointer"
                      title="代码块 (```bash)"
                    >
                      <i className="ri-terminal-box-line" />
                    </button>
                    <button
                      type="button"
                      onClick={() => insertFormat("~~", "~~", "划线文字")}
                      className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-canvas hover:text-theme transition-colors cursor-pointer"
                      title="删除线 (~~)"
                    >
                      <i className="ri-strikethrough" />
                    </button>
                    <button
                      type="button"
                      onClick={() => insertFormat("- ", "", "列表项")}
                      className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-canvas hover:text-theme transition-colors cursor-pointer"
                      title="无序列表 (-)"
                    >
                      <i className="ri-list-unordered" />
                    </button>
                  </div>

                  <textarea
                    ref={textareaRef}
                    rows={4}
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    placeholder="记录此刻的想法、见闻或简短笔记...（支持 Markdown）"
                    className="w-full resize-none border-0 bg-transparent p-3.5 text-sm leading-relaxed text-ink placeholder:text-ink-muted outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 mt-1">
                  <span className="text-xs font-mono text-ink-muted whitespace-nowrap shrink-0">
                    {content.length} 字
                  </span>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setIsPublisherOpen(false);
                        setEditingMoment(null);
                        setContent("");
                      }}
                      className="rounded-lg px-3.5 py-1.5 text-xs font-medium text-ink-muted hover:text-ink hover:bg-canvas transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {t("cancel")}
                    </button>
                    <button
                      type="button"
                      onClick={handleSubmit}
                      disabled={loading || !content.trim()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-theme px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-theme-hover active:scale-95 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <i className="ri-send-plane-fill" />
                      <span>
                        {loading ? t("saving") : editingMoment ? t("update.title") : "发布动态"}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            ) : null}

            {/* 编排克制的单列编辑部动态流：默认折叠摘要，点击平滑展开 */}
            {moments && moments.length > 0 ? (
              <div className="space-y-3.5">
                {moments.map((moment) => (
                  <MomentItem
                    key={moment.id}
                    moment={moment}
                    onDelete={handleDelete}
                    onEdit={handleEdit}
                    canManage={Boolean(profile?.permission)}
                    forceExpanded={expandAllState}
                  />
                ))}
              </div>
            ) : (
              <div className="rounded-2xl border border-hairline/80 bg-surface/65 py-16 text-center text-sm text-ink-muted">
                暂无日常随想记录
              </div>
            )}

            <Waiting for={!loadingMore}>
              <div className="py-6 text-center">
                {!hasNextPage && moments && moments.length > 0 ? (
                  <div className="text-xs text-ink-muted pt-2">{t("no_more")}</div>
                ) : hasNextPage ? (
                  <button
                    type="button"
                    onClick={loadMore}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-surface px-4 py-2 text-xs font-medium text-ink hover:border-theme/45 hover:text-theme transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <i className="ri-arrow-down-line text-sm" />
                    <span>{t("load_more")}</span>
                  </button>
                ) : null}
              </div>
            </Waiting>
          </div>
        </main>
      </Waiting>

      <AlertUI />
      <ConfirmUI />
    </>
  );
}
