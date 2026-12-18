import Editor from '@monaco-editor/react';
import { editor, Range, Selection } from 'monaco-editor';
import React, { useRef, useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import Loading from 'react-loading';
import { FlatInset, FlatTabButton } from "@rin/ui";
import { useAlert } from "./dialog";
import { useColorMode } from "../utils/darkModeUtils";
import { buildMarkdownImage, uploadImageFile } from "../utils/image-upload";
import { Markdown } from "./markdown";

interface MarkdownEditorProps {
  content: string;
  setContent: (content: string) => void;
  placeholder?: string;
  height?: string;
  defaultPreview?: 'edit' | 'preview' | 'comparison';
  toolbarEnd?: React.ReactNode;
}

type EditorPosition = {
  lineNumber: number;
  column: number;
};

function positionAfterText(startLineNumber: number, startColumn: number, text: string): EditorPosition {
  const lines = text.split("\n");

  if (lines.length === 1) {
    return {
      lineNumber: startLineNumber,
      column: startColumn + text.length,
    };
  }

  return {
    lineNumber: startLineNumber + lines.length - 1,
    column: lines[lines.length - 1].length + 1,
  };
}

function MarkdownToolButton({
  label,
  icon,
  onClick,
  disabled = false,
  className = "",
}: {
  label: string;
  icon: string;
  onClick: () => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-transparent text-ink-muted hover:bg-theme/10 hover:text-theme active:scale-95 transition-all duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-theme disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer ${className}`}
    >
      <i className={`${icon} text-base`} aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </button>
  );
}

export function MarkdownEditor({
  content,
  setContent,
  placeholder = "> Write your content here...",
  height = "400px",
  defaultPreview = "comparison",
  toolbarEnd,
}: MarkdownEditorProps) {
  const { t } = useTranslation();
  const colorMode = useColorMode();
  const editorRef = useRef<editor.IStandaloneCodeEditor>();
  const previewContainerRef = useRef<HTMLDivElement>(null);
  const isSyncingFromEditorRef = useRef(false);
  const isSyncingFromPreviewRef = useRef(false);
  const isComposingRef = useRef(false);
  const [preview, setPreview] = useState<'edit' | 'preview' | 'comparison'>(defaultPreview);
  const [uploading, setUploading] = useState(false);
  const { showAlert, AlertUI } = useAlert();

  async function insertImage(
    file: File,
    range: NonNullable<ReturnType<editor.IStandaloneCodeEditor["getSelection"]>>,
    showAlertFn: (msg: string) => void,
  ) {
    if (file.size > 99 * 1024 * 1024) {
      showAlertFn(t("upload.failed$size", { size: 99 }));
      return;
    }

    try {
      const result = await uploadImageFile(file);
      const editorInstance = editorRef.current;
      if (!editorInstance) return;

      const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|gif|webp|svg|bmp|ico)$/i.test(file.name);
      const insertText = isImage
        ? buildMarkdownImage(file.name, result.url, {
            blurhash: result.blurhash,
            width: result.width,
            height: result.height,
          })
        : `\n<a href="${result.url}" download="${file.name}">下载 ${file.name}</a>\n`;

      editorInstance.executeEdits(undefined, [{
        range,
        text: insertText,
      }]);
    } catch (error) {
      console.error(error);
      showAlertFn(error instanceof Error ? error.message : t("upload.failed"));
    }
  }

  const getEditorAndSelection = () => {
    const editorInstance = editorRef.current;
    const model = editorInstance?.getModel();
    const selection = editorInstance?.getSelection();

    if (!editorInstance || !model || !selection) {
      return null;
    }

    return { editorInstance, model, selection };
  };

  const replaceSelection = (selection: Selection, text: string, nextSelection?: Selection) => {
    const editorInstance = editorRef.current;
    if (!editorInstance) return;

    editorInstance.executeEdits("markdown-toolbar", [{
      range: selection,
      text,
      forceMoveMarkers: true,
    }]);
    setContent(editorInstance.getValue());

    if (nextSelection) {
      editorInstance.setSelection(nextSelection);
    } else {
      const position = positionAfterText(selection.startLineNumber, selection.startColumn, text);
      editorInstance.setPosition(position);
    }

    editorInstance.focus();
  };

  const wrapSelection = (prefix: string, suffix: string, fallback: string) => {
    const editorState = getEditorAndSelection();
    if (!editorState) return;

    const { model, selection } = editorState;
    const selectedText = model.getValueInRange(selection);
    const innerText = selectedText || fallback;
    const insertedText = `${prefix}${innerText}${suffix}`;
    const innerStart = positionAfterText(selection.startLineNumber, selection.startColumn, prefix);
    const innerEnd = positionAfterText(innerStart.lineNumber, innerStart.column, innerText);
    const end = positionAfterText(selection.startLineNumber, selection.startColumn, insertedText);
    const nextSelection = selectedText
      ? new Selection(end.lineNumber, end.column, end.lineNumber, end.column)
      : new Selection(innerStart.lineNumber, innerStart.column, innerEnd.lineNumber, innerEnd.column);

    replaceSelection(selection, insertedText, nextSelection);
  };

  const insertLink = () => {
    const editorState = getEditorAndSelection();
    if (!editorState) return;

    const { model, selection } = editorState;
    const selectedText = model.getValueInRange(selection);
    const label = selectedText || t("markdown_editor.placeholder.link_text");
    const url = t("markdown_editor.placeholder.link_url");
    const prefix = `[${label}](`;
    const insertedText = `${prefix}${url})`;
    const urlStart = positionAfterText(selection.startLineNumber, selection.startColumn, prefix);
    const urlEnd = positionAfterText(urlStart.lineNumber, urlStart.column, url);

    replaceSelection(selection, insertedText, new Selection(urlStart.lineNumber, urlStart.column, urlEnd.lineNumber, urlEnd.column));
  };

  const insertDownloadLink = () => {
    const editorState = getEditorAndSelection();
    if (!editorState) return;

    const { model, selection } = editorState;
    const selectedText = model.getValueInRange(selection);
    const fileName = selectedText || "固件或软件包名.bin";
    const url = "下载直链地址";
    const text = `<a href="${url}" download="${fileName}">下载 ${fileName}</a>`;

    replaceSelection(selection, text);
  };

  const insertMarkdownImage = () => {
    const editorState = getEditorAndSelection();
    if (!editorState) return;

    const { model, selection } = editorState;
    const selectedText = model.getValueInRange(selection);
    const alt = selectedText || t("markdown_editor.placeholder.image_alt");
    const url = t("markdown_editor.placeholder.image_url");
    const prefix = `![${alt}](`;
    const insertedText = `${prefix}${url})`;
    const urlStart = positionAfterText(selection.startLineNumber, selection.startColumn, prefix);
    const urlEnd = positionAfterText(urlStart.lineNumber, urlStart.column, url);

    replaceSelection(selection, insertedText, new Selection(urlStart.lineNumber, urlStart.column, urlEnd.lineNumber, urlEnd.column));
  };

  const insertCodeBlock = () => {
    const editorState = getEditorAndSelection();
    if (!editorState) return;

    const { model, selection } = editorState;
    const selectedText = model.getValueInRange(selection);
    const innerText = selectedText || t("markdown_editor.placeholder.code_block");
    const prefix = "```\n";
    const insertedText = `${prefix}${innerText}\n\`\`\``;
    const innerStart = positionAfterText(selection.startLineNumber, selection.startColumn, prefix);
    const innerEnd = positionAfterText(innerStart.lineNumber, innerStart.column, innerText);
    const end = positionAfterText(selection.startLineNumber, selection.startColumn, insertedText);
    const nextSelection = selectedText
      ? new Selection(end.lineNumber, end.column, end.lineNumber, end.column)
      : new Selection(innerStart.lineNumber, innerStart.column, innerEnd.lineNumber, innerEnd.column);

    replaceSelection(selection, insertedText, nextSelection);
  };

  const insertHorizontalRule = () => {
    const editorState = getEditorAndSelection();
    if (!editorState) return;

    replaceSelection(editorState.selection, "\n---\n");
  };

  const formatSelectedLines = (
    formatter: (line: string, index: number) => string,
    emptyLineFallback: string,
  ) => {
    const editorState = getEditorAndSelection();
    if (!editorState) return;

    const { editorInstance, model, selection } = editorState;
    const startLineNumber = selection.startLineNumber;
    const endLineNumber = selection.endLineNumber > selection.startLineNumber && selection.endColumn === 1
      ? selection.endLineNumber - 1
      : selection.endLineNumber;
    const currentLine = model.getLineContent(startLineNumber);
    const isEmptySingleLine = selection.isEmpty() && currentLine.trim().length === 0;
    const lines = isEmptySingleLine
      ? [emptyLineFallback]
      : Array.from({ length: endLineNumber - startLineNumber + 1 }, (_, index) => {
        const lineNumber = startLineNumber + index;
        return formatter(model.getLineContent(lineNumber), index);
      });
    const targetEndLine = isEmptySingleLine ? startLineNumber : endLineNumber;
    const range = new Range(
      startLineNumber,
      1,
      targetEndLine,
      model.getLineMaxColumn(targetEndLine),
    );
    const insertedText = lines.join("\n");
    const end = positionAfterText(startLineNumber, 1, insertedText);

    editorInstance.executeEdits("markdown-toolbar", [{
      range,
      text: insertedText,
      forceMoveMarkers: true,
    }]);
    setContent(editorInstance.getValue());
    editorInstance.setPosition(end);
    editorInstance.focus();
  };

  const formatHeading = () => {
    formatSelectedLines(
      (line) => line.startsWith("#") ? `## ${line.replace(/^#+\s*/, "")}` : `## ${line}`,
      `## ${t("markdown_editor.placeholder.heading")}`,
    );
  };

  const formatQuote = () => {
    formatSelectedLines(
      (line) => line.startsWith("> ") ? line : `> ${line}`,
      `> ${t("markdown_editor.placeholder.quote")}`,
    );
  };

  const formatUnorderedList = () => {
    formatSelectedLines(
      (line) => line.match(/^\s*[-*]\s/) ? line : `- ${line}`,
      `- ${t("markdown_editor.placeholder.list_item")}`,
    );
  };

  const formatOrderedList = () => {
    formatSelectedLines(
      (line, index) => line.match(/^\s*\d+\.\s/) ? line : `${index + 1}. ${line}`,
      `1. ${t("markdown_editor.placeholder.list_item")}`,
    );
  };

  const insertAlert = (type: "TIP" | "NOTE" | "WARNING" | "IMPORTANT") => {
    const editorState = getEditorAndSelection();
    if (!editorState) return;
    const { model, selection } = editorState;
    const selected = model.getValueInRange(selection);
    const inner = selected || "在此输入提示说明内容...";
    const text = `> [!${type}]\n> ${inner}\n`;
    replaceSelection(selection, text);
  };

  const insertBashBlock = () => {
    const editorState = getEditorAndSelection();
    if (!editorState) return;
    const { model, selection } = editorState;
    const selected = model.getValueInRange(selection);
    const inner = selected || "# 在此输入命令行指令\n";
    const text = `\`\`\`bash\n${inner}\n\`\`\`\n`;
    replaceSelection(selection, text);
  };

  const insertTaskList = () => {
    formatSelectedLines(
      (line) => line.match(/^\s*-\s*\[[ x]\]\s/) ? line : `- [ ] ${line}`,
      `- [ ] 待办任务清单`,
    );
  };

  const insertTable = () => {
    const editorState = getEditorAndSelection();
    if (!editorState) return;
    const table = `| 列 1 | 列 2 | 列 3 |\n| :--- | :--- | :--- |\n| 内容 1 | 内容 2 | 内容 3 |\n`;
    replaceSelection(editorState.selection, table);
  };

  const insertDetails = () => {
    const editorState = getEditorAndSelection();
    if (!editorState) return;
    const { model, selection } = editorState;
    const selected = model.getValueInRange(selection) || "折叠隐藏的详细内容...";
    const details = `<details>\n<summary>点击展开详细信息</summary>\n\n${selected}\n</details>\n`;
    replaceSelection(selection, details);
  };

  const insertMathFormula = () => {
    const editorState = getEditorAndSelection();
    if (!editorState) return;
    const { model, selection } = editorState;
    const selected = model.getValueInRange(selection) || "E = mc^2";
    replaceSelection(selection, `$$\n${selected}\n$$\n`);
  };

  const formatActions = [
    { key: "heading", icon: "ri-heading", label: t("markdown_editor.toolbar.heading"), onClick: formatHeading },
    { key: "bold", icon: "ri-bold", label: t("markdown_editor.toolbar.bold"), onClick: () => wrapSelection("**", "**", t("markdown_editor.placeholder.bold")) },
    { key: "italic", icon: "ri-italic", label: t("markdown_editor.toolbar.italic"), onClick: () => wrapSelection("*", "*", t("markdown_editor.placeholder.italic")) },
    { key: "inline-code", icon: "ri-code-s-slash-line", label: t("markdown_editor.toolbar.inline_code"), onClick: () => wrapSelection("`", "`", t("markdown_editor.placeholder.code")) },
    { key: "quote", icon: "ri-double-quotes-l", label: t("markdown_editor.toolbar.quote"), onClick: formatQuote },
    { key: "horizontal-rule", icon: "ri-separator", label: t("markdown_editor.toolbar.horizontal_rule"), onClick: insertHorizontalRule },
  ];

  const listActions = [
    { key: "unordered-list", icon: "ri-list-unordered", label: t("markdown_editor.toolbar.unordered_list"), onClick: formatUnorderedList },
    { key: "ordered-list", icon: "ri-list-ordered", label: t("markdown_editor.toolbar.ordered_list"), onClick: formatOrderedList },
    { key: "task-list", icon: "ri-checkbox-line", label: "待办清单 (- [ ])", onClick: insertTaskList },
  ];

  const insertActions = [
    { key: "link", icon: "ri-link", label: t("markdown_editor.toolbar.link"), onClick: insertLink },
    { key: "image", icon: "ri-image-line", label: t("markdown_editor.toolbar.image"), onClick: insertMarkdownImage },
    { key: "download", icon: "ri-download-2-line", label: "下载链接语法", onClick: insertDownloadLink },
    { key: "table", icon: "ri-table-line", label: "插入表格", onClick: insertTable },
  ];

  const blockActions = [
    { key: "code-block", icon: "ri-code-box-line", label: t("markdown_editor.toolbar.code_block"), onClick: insertCodeBlock },
    { key: "bash-code", icon: "ri-terminal-box-line", label: "终端代码块 (```bash)", onClick: insertBashBlock },
    { key: "tip", icon: "ri-lightbulb-line", label: "提示框 (> [!TIP])", onClick: () => insertAlert("TIP") },
    { key: "note", icon: "ri-information-line", label: "说明框 (> [!NOTE])", onClick: () => insertAlert("NOTE") },
    { key: "warning", icon: "ri-alert-line", label: "警告框 (> [!WARNING])", onClick: () => insertAlert("WARNING") },
    { key: "details", icon: "ri-folder-open-line", label: "折叠详情 (<details>)", onClick: insertDetails },
    { key: "math", icon: "ri-functions", label: "数学公式 ($$)", onClick: insertMathFormula },
  ];

  const handlePaste = async (event: React.ClipboardEvent<HTMLDivElement>) => {
    const clipboardData = event.clipboardData;
    if (clipboardData.files.length === 1) {
      const editorInstance = editorRef.current;
      if (!editorInstance) return;
      editorInstance.trigger(undefined, "undo", undefined);
      setUploading(true);
      const myfile = clipboardData.files[0] as File;
      const selection = editorInstance.getSelection();
      if (!selection) {
        setUploading(false);
        return;
      }
      void insertImage(myfile, selection, showAlert).finally(() => {
        setUploading(false);
      });
    }
  };

  const uploadInputRef = useRef<HTMLInputElement>(null);

  const handleFileUploadChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.currentTarget.files;
    if (!files) return;

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (file.size > 99 * 1024 * 1024) {
        showAlert(t("upload.failed$size", { size: 99 }));
        if (uploadInputRef.current) uploadInputRef.current.value = "";
      } else {
        const editorInstance = editorRef.current;
        if (!editorInstance) return;
        const selection = editorInstance.getSelection();
        if (!selection) return;
        setUploading(true);
        void insertImage(file, selection, showAlert).finally(() => {
          setUploading(false);
        });
      }
    }
  };

  /* ---------------- Monaco Mount & IME Optimization ---------------- */

  const handleEditorMount = (editorInstance: editor.IStandaloneCodeEditor) => {
    editorRef.current = editorInstance;

    editorInstance.onDidCompositionStart(() => {
      isComposingRef.current = true;
    });

    editorInstance.onDidCompositionEnd(() => {
      isComposingRef.current = false;
      setContent(editorInstance.getValue());
    });

    editorInstance.onDidChangeModelContent(() => {
      if (!isComposingRef.current) {
        setContent(editorInstance.getValue());
      }
    });

    editorInstance.onDidBlurEditorText(() => {
      setContent(editorInstance.getValue());
    });

    editorInstance.onDidScrollChange((e) => {
      if (isSyncingFromPreviewRef.current) return;
      const previewEl = previewContainerRef.current;
      if (!previewEl) return;

      const editorScrollHeight = editorInstance.getScrollHeight();
      const editorClientHeight = editorInstance.getLayoutInfo().height;
      const maxEditorScrollTop = editorScrollHeight - editorClientHeight;
      if (maxEditorScrollTop <= 0) return;

      const visibleRanges = editorInstance.getVisibleRanges();
      const model = editorInstance.getModel();
      const totalLines = model?.getLineCount() || 1;

      let ratio = e.scrollTop / maxEditorScrollTop;
      if (visibleRanges.length > 0 && totalLines > 1) {
        const topVisibleLine = visibleRanges[0].startLineNumber;
        const lineRatio = (topVisibleLine - 1) / (totalLines - 1);
        ratio = lineRatio * 0.7 + ratio * 0.3;
      }

      const maxPreviewScroll = previewEl.scrollHeight - previewEl.clientHeight;
      if (maxPreviewScroll > 0) {
        isSyncingFromEditorRef.current = true;
        previewEl.scrollTop = ratio * maxPreviewScroll;
        requestAnimationFrame(() => {
          isSyncingFromEditorRef.current = false;
        });
      }
    });
  };

  /* ---------------- synchronization ---------------- */

  useEffect(() => {
    const editorInstance = editorRef.current;
    if (!editorInstance) return;

    const model = editorInstance.getModel();
    if (!model) return;

    const editorValue = model.getValue();
    if (editorValue !== content) {
      editorInstance.setValue(content);
    }
  }, [content]);

  useEffect(() => {
    const editorInstance = editorRef.current;
    if (!editorInstance || preview === "preview") return;
    if (typeof requestAnimationFrame === "function") {
      const rafId = requestAnimationFrame(() => {
        editorInstance.layout();
      });
      return () => {
        if (typeof cancelAnimationFrame === "function") {
          cancelAnimationFrame(rafId);
        }
      };
    }
    editorInstance.layout();
  }, [preview, height]);

  /* ---------------- UI ---------------- */

  const isFillHeight = height.trim() === "100%";

  return (
    <div
      data-markdown-editor-root=""
      className={`flex flex-col ${isFillHeight ? "h-full min-h-0 gap-0" : "gap-0"}`}
    >
      <FlatInset className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-0 border-b border-hairline rounded-none bg-surface/95 px-2.5 py-1.5">
        <div className="flex shrink-0 items-center gap-1">
          <FlatTabButton active={preview === 'edit'} onClick={() => setPreview('edit')}>
            {t("edit")}
          </FlatTabButton>
          <FlatTabButton active={preview === 'preview'} onClick={() => setPreview('preview')}>
            {t("preview")}
          </FlatTabButton>
          <FlatTabButton
            active={preview === 'comparison'}
            onClick={() => setPreview('comparison')}
            className="hidden lg:inline-flex"
          >
            {t("comparison")}
          </FlatTabButton>
        </div>

        <div
          className="flex min-w-0 flex-1 items-center justify-start sm:justify-end gap-0.5 overflow-x-auto no-scrollbar py-0.5"
          role="toolbar"
          aria-label={t("markdown_editor.toolbar.label")}
        >
          <div className="flex items-center gap-0.5 shrink-0">
            {formatActions.map((action) => (
              <MarkdownToolButton
                key={action.key}
                label={action.label}
                icon={action.icon}
                onClick={action.onClick}
              />
            ))}
          </div>

          <span className="mx-0.5 h-3.5 w-px bg-hairline shrink-0" aria-hidden="true" />

          <div className="flex items-center gap-0.5 shrink-0">
            {listActions.map((action) => (
              <MarkdownToolButton
                key={action.key}
                label={action.label}
                icon={action.icon}
                onClick={action.onClick}
              />
            ))}
          </div>

          <span className="mx-0.5 h-3.5 w-px bg-hairline shrink-0" aria-hidden="true" />

          <div className="flex items-center gap-0.5 shrink-0">
            {insertActions.map((action) => (
              <MarkdownToolButton
                key={action.key}
                label={action.label}
                icon={action.icon}
                onClick={action.onClick}
              />
            ))}
          </div>

          <span className="mx-0.5 h-3.5 w-px bg-hairline shrink-0" aria-hidden="true" />

          <div className="flex items-center gap-0.5 shrink-0">
            {blockActions.map((action) => (
              <MarkdownToolButton
                key={action.key}
                label={action.label}
                icon={action.icon}
                onClick={action.onClick}
              />
            ))}
          </div>

          <span className="mx-0.5 h-3.5 w-px bg-hairline shrink-0" aria-hidden="true" />

          <div className="shrink-0">
            <input
              ref={uploadInputRef}
              onChange={handleFileUploadChange}
              className="hidden"
              type="file"
            />
            <MarkdownToolButton
              label="上传文件 / 图片"
              icon="ri-upload-2-line"
              disabled={uploading}
              onClick={() => uploadInputRef.current?.click()}
            />
          </div>

          {toolbarEnd ? (
            <>
              <span className="mx-1 h-3.5 w-px bg-hairline shrink-0" aria-hidden="true" />
              <div className="flex items-center gap-1.5 shrink-0">{toolbarEnd}</div>
            </>
          ) : null}
        </div>

        {uploading ? (
          <div className="flex shrink-0 flex-row items-center space-x-1.5 px-1.5 text-theme">
            <Loading type="spin" color="currentColor" height={16} width={16} />
            <span className="text-xs text-ink-muted">{t('uploading')}</span>
          </div>
        ) : null}
      </FlatInset>

      <div
        data-markdown-editor-panes=""
        className={
          isFillHeight
            ? `grid min-h-0 flex-1 grid-cols-1 gap-0 ${
                preview === "comparison"
                  ? "grid-rows-2 lg:grid-cols-2 lg:grid-rows-1 lg:divide-x lg:divide-hairline"
                  : "grid-rows-1"
              }`
            : `grid grid-cols-1 gap-0 ${preview === "comparison" ? "lg:grid-cols-2 lg:divide-x lg:divide-hairline" : ""}`
        }
      >
        <div
          data-markdown-editor-code-pane=""
          className={
            "flex min-w-0 flex-col " +
            (isFillHeight ? "h-full min-h-0 " : "") +
            (preview === "preview" ? "hidden" : "")
          }
        >
          <div
            data-markdown-editor-monaco-host=""
            className={
              "relative min-h-0 overflow-hidden rounded-none border-0 bg-surface " +
              (isFillHeight ? "flex-1 w-full" : "")
            }
            onDrop={(e) => {
              e.preventDefault();
              const editorInstance = editorRef.current;
              if (!editorInstance) return;
              for (let i = 0; i < e.dataTransfer.files.length; i++) {
                const selection = editorInstance.getSelection();
                if (!selection) return;
                const file = e.dataTransfer.files[i];
                setUploading(true);
                void insertImage(file, selection, showAlert).finally(() => {
                  setUploading(false);
                });
              }
            }}
            onPaste={handlePaste}
          >
            <div className={isFillHeight ? "absolute inset-0" : undefined}>
              <Editor
                onMount={handleEditorMount}
                height={isFillHeight ? "100%" : height}
                defaultLanguage="markdown"
                defaultValue={content}
                theme={colorMode === "dark" ? "vs-dark" : "light"}
                options={{
                  automaticLayout: true,
                  wordWrap: "on",
                  fontFamily: "Sarasa Mono SC, JetBrains Mono, monospace",
                  fontLigatures: false,
                  letterSpacing: 0,
                  fontSize: 14,
                  lineNumbers: "on",
                  lineNumbersMinChars: 3,
                  renderLineHighlight: "all",
                  folding: true,
                  accessibilitySupport: "off",
                  unicodeHighlight: { ambiguousCharacters: false },
                  renderWhitespace: "none",
                  renderControlCharacters: false,
                  smoothScrolling: false,
                  dragAndDrop: true,
                  pasteAs: { enabled: false },
                  minimap: { enabled: true, side: "right", showSlider: "always" },
                }}
              />
            </div>
          </div>
        </div>
        <div
          ref={previewContainerRef}
          data-markdown-editor-preview-pane=""
          onScroll={(e) => {
            if (isSyncingFromEditorRef.current) return;
            const editorInstance = editorRef.current;
            if (!editorInstance) return;
            const previewEl = e.currentTarget;
            const maxPreviewScroll = previewEl.scrollHeight - previewEl.clientHeight;
            if (maxPreviewScroll <= 0) return;

            const ratio = previewEl.scrollTop / maxPreviewScroll;
            const maxEditorScrollTop = editorInstance.getScrollHeight() - editorInstance.getLayoutInfo().height;
            if (maxEditorScrollTop > 0) {
              isSyncingFromPreviewRef.current = true;
              editorInstance.setScrollTop(ratio * maxEditorScrollTop);
              requestAnimationFrame(() => {
                isSyncingFromPreviewRef.current = false;
              });
            }
          }}
          className={
            "min-h-0 overflow-y-auto rounded-none border-0 bg-surface px-4 sm:px-6 py-4 " +
            (isFillHeight
              ? "h-full border-t border-hairline lg:border-t-0 "
              : "border-t border-hairline lg:border-t-0 ") +
            (preview === "edit" ? "hidden" : "")
          }
          style={isFillHeight ? undefined : { height }}
        >
          <Markdown content={content ? content : placeholder} />
        </div>
      </div>
      <AlertUI />
    </div>
  );
}
