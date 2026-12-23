import type { ReactNode } from "react";
import { HairlineIcon } from "../hairline-icons";

export type FieldType =
  | "text"
  | "textarea"
  | "number"
  | "url"
  | "switch"
  | "select"
  | "color"
  | "json";

export interface FormFieldOption {
  value: string;
  label: string;
  description?: string;
}

export interface FormFieldSchema {
  key: string;
  label: string;
  hint?: string;
  placeholder?: string;
  type: FieldType;
  colSpan?: 1 | 2;
  defaultValue?: unknown;
  min?: number;
  max?: number;
  rows?: number;
  options?: FormFieldOption[];
  required?: boolean;
  allowRelative?: boolean;
  validate?: (value: unknown) => string | null;
}

export interface FormGroupSchema {
  id: string;
  title: string;
  description?: string;
  defaultOpen?: boolean;
  layout?: "1-col" | "2-col";
  badge?: string;
  fields: FormFieldSchema[];
}

export interface SchemaFormProps {
  groups: FormGroupSchema[];
  values: Record<string, unknown>;
  errors?: Record<string, string>;
  onChange: (key: string, value: unknown) => void;
  idPrefix?: string;
  renderGroupExtra?: (groupId: string) => ReactNode;
}

const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;
const DEFAULT_PICKER_HEX = "#0066D6";

function isEmptyValue(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === "string" && value.trim() === "") return true;
  return false;
}

function toBooleanValue(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    return normalized === "true" || normalized === "1" || normalized === "yes";
  }
  return false;
}

function toStringValue(value: unknown, isJson: boolean): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (isJson && typeof value === "object") {
    try {
      return JSON.stringify(value, null, 2);
    } catch {
      return "";
    }
  }
  return String(value);
}

function sanitizeFieldId(prefix: string, key: string): string {
  return `${prefix}-${key.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
}

export function validateSchemaField(
  field: FormFieldSchema,
  rawValue: unknown
): string | null {
  const empty = isEmptyValue(rawValue);

  if (field.required && empty) {
    return `请填写${field.label}`;
  }

  if (!empty) {
    switch (field.type) {
      case "url": {
        const trimmed =
          typeof rawValue === "string" ? rawValue.trim() : String(rawValue).trim();
        if (trimmed.length > 0) {
          if (field.allowRelative && trimmed.startsWith("/")) {
            if (trimmed.startsWith("//") || trimmed.startsWith("/\\") || /\s/.test(trimmed)) {
              return "请输入有效的 http://、https:// 或站内 / 开头链接";
            }
            try {
              const resolved = new URL(trimmed, "https://rin.local");
              if (resolved.origin !== "https://rin.local" || !resolved.pathname.startsWith("/")) {
                return "请输入有效的 http://、https:// 或站内 / 开头链接";
              }
            } catch {
              return "请输入有效的 http://、https:// 或站内 / 开头链接";
            }
            break;
          }
          try {
            const parsed = new URL(trimmed);
            if (
              (parsed.protocol !== "http:" && parsed.protocol !== "https:") ||
              !parsed.hostname
            ) {
              return "请输入有效的 http:// 或 https:// 链接";
            }
          } catch {
            return "请输入有效的 http:// 或 https:// 链接";
          }
        }
        break;
      }

      case "number": {
        const parsed =
          typeof rawValue === "number"
            ? rawValue
            : Number(String(rawValue).trim());
        if (!Number.isFinite(parsed)) {
          return "请输入有效数字";
        }
        if (typeof field.min === "number" && parsed < field.min) {
          return `不能小于 ${field.min}`;
        }
        if (typeof field.max === "number" && parsed > field.max) {
          return `不能大于 ${field.max}`;
        }
        break;
      }

      case "json": {
        if (typeof rawValue === "string") {
          const trimmed = rawValue.trim();
          if (trimmed.length > 0) {
            try {
              JSON.parse(trimmed);
            } catch {
              return "JSON 格式不正确，请检查引号与括号";
            }
          }
        }
        break;
      }

      case "color": {
        if (typeof rawValue === "string") {
          const trimmed = rawValue.trim();
          if (trimmed.length > 0 && !HEX_COLOR_RE.test(trimmed)) {
            return "请输入标准 6 位十六进制色值（如 #0066D6）";
          }
        }
        break;
      }

      case "text":
      case "textarea":
      case "switch":
      case "select":
        break;
    }
  }

  if (field.validate) {
    const customError = field.validate(rawValue);
    if (customError) {
      return customError;
    }
  }

  return null;
}

export function validateSchemaForm(
  groups: FormGroupSchema[],
  values: Record<string, unknown>
): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const group of groups) {
    for (const field of group.fields) {
      const rawValue = field.key in values ? values[field.key] : field.defaultValue;
      const error = validateSchemaField(field, rawValue);
      if (error) {
        errors[field.key] = error;
      }
    }
  }
  return errors;
}

interface FieldControlProps {
  field: FormFieldSchema;
  fieldId: string;
  rawValue: unknown;
  errorMessage?: string;
  describedBy?: string;
  onChange: (key: string, value: unknown) => void;
}

function SchemaFieldControl({
  field,
  fieldId,
  rawValue,
  errorMessage,
  describedBy,
  onChange,
}: FieldControlProps) {
  const hasError = Boolean(errorMessage);
  const baseInputClass = hasError
    ? "rin-field border-rose-500/70 focus:border-rose-500 focus:ring-rose-500/15"
    : "rin-field";
  const stringVal = toStringValue(rawValue, field.type === "json");

  switch (field.type) {
    case "text":
      return (
        <input
          id={fieldId}
          name={field.key}
          type="text"
          value={stringVal}
          placeholder={field.placeholder}
          required={field.required}
          aria-invalid={hasError ? true : undefined}
          aria-describedby={describedBy}
          onChange={(e) => onChange(field.key, e.target.value)}
          className={baseInputClass}
        />
      );

    case "url":
      return (
        <input
          id={fieldId}
          name={field.key}
          type={field.allowRelative ? "text" : "url"}
          inputMode="url"
          value={stringVal}
          placeholder={field.placeholder}
          required={field.required}
          aria-invalid={hasError ? true : undefined}
          aria-describedby={describedBy}
          onChange={(e) => onChange(field.key, e.target.value)}
          className={`${baseInputClass} font-mono`}
        />
      );

    case "number":
      return (
        <input
          id={fieldId}
          name={field.key}
          type="number"
          value={stringVal}
          min={field.min}
          max={field.max}
          placeholder={field.placeholder}
          required={field.required}
          aria-invalid={hasError ? true : undefined}
          aria-describedby={describedBy}
          onChange={(e) => {
            const nextText = e.target.value;
            if (nextText === "") {
              onChange(field.key, "");
              return;
            }
            const parsed = Number(nextText);
            onChange(field.key, Number.isNaN(parsed) ? nextText : parsed);
          }}
          className={baseInputClass}
        />
      );

    case "textarea":
      return (
        <textarea
          id={fieldId}
          name={field.key}
          rows={field.rows ?? 3}
          value={stringVal}
          placeholder={field.placeholder}
          required={field.required}
          aria-invalid={hasError ? true : undefined}
          aria-describedby={describedBy}
          onChange={(e) => onChange(field.key, e.target.value)}
          className={`${baseInputClass} resize-y`}
        />
      );

    case "json":
      return (
        <textarea
          id={fieldId}
          name={field.key}
          rows={field.rows ?? 4}
          value={stringVal}
          placeholder={field.placeholder}
          required={field.required}
          spellCheck={false}
          aria-invalid={hasError ? true : undefined}
          aria-describedby={describedBy}
          onChange={(e) => onChange(field.key, e.target.value)}
          className={`${baseInputClass} font-mono resize-y`}
        />
      );

    case "select": {
      const options = field.options ?? [];
      const selectedOption = options.find((opt) => opt.value === stringVal);
      return (
        <div className="space-y-1">
          <select
            id={fieldId}
            name={field.key}
            value={stringVal}
            required={field.required}
            aria-invalid={hasError ? true : undefined}
            aria-describedby={describedBy}
            onChange={(e) => onChange(field.key, e.target.value)}
            className={`${baseInputClass} cursor-pointer`}
          >
            {options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          {selectedOption?.description ? (
            <p className="text-xs text-ink-muted leading-relaxed">
              {selectedOption.description}
            </p>
          ) : null}
        </div>
      );
    }

    case "color": {
      const trimmedHex = stringVal.trim();
      const pickerValue = HEX_COLOR_RE.test(trimmedHex)
        ? trimmedHex
        : DEFAULT_PICKER_HEX;
      return (
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-hairline bg-surface p-1">
            <input
              type="color"
              aria-label={`${field.label} 取色器`}
              value={pickerValue}
              onChange={(e) => onChange(field.key, e.target.value.toUpperCase())}
              className="color-input-reset h-full w-full cursor-pointer rounded-full"
            />
          </span>
          <input
            id={fieldId}
            name={field.key}
            type="text"
            value={stringVal}
            placeholder={field.placeholder ?? DEFAULT_PICKER_HEX}
            required={field.required}
            spellCheck={false}
            aria-invalid={hasError ? true : undefined}
            aria-describedby={describedBy}
            onChange={(e) => onChange(field.key, e.target.value)}
            className={`${baseInputClass} font-mono`}
          />
        </div>
      );
    }

    case "switch": {
      const checked = toBooleanValue(rawValue);
      return (
        <button
          id={fieldId}
          type="button"
          role="switch"
          aria-checked={checked}
          aria-invalid={hasError ? true : undefined}
          aria-describedby={describedBy}
          onClick={() => onChange(field.key, !checked)}
          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border border-transparent transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-theme/40 ${
            checked ? "bg-theme" : "bg-ink-muted/30"
          }`}
        >
          <span
            aria-hidden="true"
            className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
              checked ? "translate-x-5" : "translate-x-0.5"
            }`}
          />
        </button>
      );
    }
  }
}

export function SchemaForm({
  groups,
  values,
  errors,
  onChange,
  idPrefix = "schema-form",
  renderGroupExtra,
}: SchemaFormProps) {
  const renderFields = (group: FormGroupSchema) => {
    const gridClass =
      group.layout === "2-col"
        ? "grid grid-cols-1 sm:grid-cols-2 gap-3.5"
        : "grid grid-cols-1 gap-3.5";

    return (
      <div className={gridClass}>
        {group.fields.map((field) => {
          const fieldId = sanitizeFieldId(idPrefix, field.key);
          const hintId = `${fieldId}-hint`;
          const errorId = `${fieldId}-error`;
          const rawValue =
            field.key in values ? values[field.key] : field.defaultValue;
          const errorMessage = errors?.[field.key];
          const describedBy =
            [field.hint ? hintId : null, errorMessage ? errorId : null]
              .filter(Boolean)
              .join(" ") || undefined;
          const spanClass =
            group.layout === "2-col" && field.colSpan === 2
              ? "sm:col-span-2"
              : "";

          if (field.type === "switch") {
            return (
              <div key={field.key} className={`${spanClass} space-y-1.5`}>
                <div
                  className={`flex items-center justify-between gap-3 rounded-xl border bg-canvas/40 px-3.5 py-2.5 transition-colors ${
                    errorMessage
                      ? "border-rose-500/70"
                      : "border-hairline/70"
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <label
                      htmlFor={fieldId}
                      className="block cursor-pointer select-none text-[13px] font-medium text-ink"
                    >
                      {field.label}
                      {field.required ? (
                        <span
                          aria-hidden="true"
                          className="ml-0.5 text-rose-600 dark:text-rose-400"
                        >
                          *
                        </span>
                      ) : null}
                    </label>
                    {field.hint ? (
                      <p
                        id={hintId}
                        className="text-xs text-ink-muted leading-relaxed"
                      >
                        {field.hint}
                      </p>
                    ) : null}
                  </div>
                  <SchemaFieldControl
                    field={field}
                    fieldId={fieldId}
                    rawValue={rawValue}
                    errorMessage={errorMessage}
                    describedBy={describedBy}
                    onChange={onChange}
                  />
                </div>
                {errorMessage ? (
                  <p
                    id={errorId}
                    data-field-error={field.key}
                    role="alert"
                    className="text-xs font-medium text-rose-600 dark:text-rose-400"
                  >
                    {errorMessage}
                  </p>
                ) : null}
              </div>
            );
          }

          return (
            <div key={field.key} className={`${spanClass} space-y-1.5`}>
              <label
                htmlFor={fieldId}
                className="block text-[13px] font-medium text-ink"
              >
                {field.label}
                {field.required ? (
                  <span
                    aria-hidden="true"
                    className="ml-0.5 text-rose-600 dark:text-rose-400"
                  >
                    *
                  </span>
                ) : null}
              </label>
              <SchemaFieldControl
                field={field}
                fieldId={fieldId}
                rawValue={rawValue}
                errorMessage={errorMessage}
                describedBy={describedBy}
                onChange={onChange}
              />
              {field.hint ? (
                <p
                  id={hintId}
                  className="text-xs text-ink-muted leading-relaxed"
                >
                  {field.hint}
                </p>
              ) : null}
              {errorMessage ? (
                <p
                  id={errorId}
                  data-field-error={field.key}
                  role="alert"
                  className="text-xs font-medium text-rose-600 dark:text-rose-400"
                >
                  {errorMessage}
                </p>
              ) : null}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {groups.map((group) => {
        const extra = renderGroupExtra ? renderGroupExtra(group.id) : null;
        const groupErrorCount = errors
          ? group.fields.reduce(
              (count, field) => (errors[field.key] ? count + 1 : count),
              0
            )
          : 0;

        if (group.defaultOpen === false) {
          return (
            <details
              key={group.id}
              data-schema-group={group.id}
              className="group rounded-xl border border-hairline bg-canvas/40 transition-colors open:bg-surface"
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 select-none [&::-webkit-details-marker]:hidden">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-ink">
                      {group.title}
                    </span>
                    {group.badge ? (
                      <span className="rounded-full bg-theme/10 px-2.5 py-0.5 text-xs font-medium text-theme">
                        {group.badge}
                      </span>
                    ) : null}
                    {groupErrorCount > 0 ? (
                      <span className="rounded-full bg-rose-500/10 px-2.5 py-0.5 text-xs font-medium text-rose-600 dark:text-rose-400">
                        {groupErrorCount} 项待修正
                      </span>
                    ) : null}
                  </div>
                  {group.description ? (
                    <p className="text-xs text-ink-muted leading-relaxed">
                      {group.description}
                    </p>
                  ) : null}
                </div>
                <span
                  aria-hidden="true"
                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-ink-muted transition-transform duration-150 group-open:rotate-180"
                >
                  <HairlineIcon name="chevronDown" size={15} />
                </span>
              </summary>
              <div className="space-y-3.5 border-t border-hairline/70 px-4 py-4">
                {renderFields(group)}
                {extra ? <div className="pt-1">{extra}</div> : null}
              </div>
            </details>
          );
        }

        return (
          <section
            key={group.id}
            data-schema-group={group.id}
            className="space-y-3.5 rounded-xl border border-hairline bg-surface p-4"
          >
            <header className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-ink">{group.title}</h3>
                {group.badge ? (
                  <span className="rounded-full bg-theme/10 px-2.5 py-0.5 text-xs font-medium text-theme">
                    {group.badge}
                  </span>
                ) : null}
              </div>
              {group.description ? (
                <p className="text-xs text-ink-muted leading-relaxed">
                  {group.description}
                </p>
              ) : null}
            </header>
            {renderFields(group)}
            {extra ? <div className="pt-1">{extra}</div> : null}
          </section>
        );
      })}
    </div>
  );
}
