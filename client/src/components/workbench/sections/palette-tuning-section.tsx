import {
  NAVIGATION_ZONE_META,
  getMacThemeDefinition,
  getNavigationColorPreset,
  type CustomBasePalette,
  type CustomPalettesByScheme,
  type MacThemeId,
  type NavigationColorPreset,
  type NavigationZoneColors,
  type NavigationZoneId,
} from "../../../utils/theme-color";
import { HairlineIcon } from "../../hairline-icons";
import { SegmentedTabs, type SegmentedTabItem } from "../../segmented-tabs";
import { PALETTE_FIELDS, ToggleSwitch } from "../workbench-shared";

export interface PaletteContrastReport {
  bodyRatio: number;
  bodySafe: boolean;
  codeRatio: number;
  codeSafe: boolean;
  accentRatio: number;
  accentSafe: boolean;
}

export interface PaletteTuningSectionProps {
  navColorPreset: NavigationColorPreset["id"];
  navColorCustomEnabled: boolean;
  navColorCustomTokens: Partial<NavigationZoneColors>;
  onUpdateNavZoneColor: (zone: NavigationZoneId, part: "fg" | "activeBg", value: string) => void;
  onResetNavZoneColors: () => void;
  customPalettesEnabled: boolean;
  editingScheme: MacThemeId;
  customPalettes: CustomPalettesByScheme;
  contrastReport: PaletteContrastReport;
  onToggleCustomPalettes: (enabled: boolean) => void;
  onChangeEditingScheme: (scheme: MacThemeId) => void;
  onUpdatePaletteColor: (field: keyof CustomBasePalette, value: string) => void;
  onResetSchemePalette: () => void;
}

const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;

const SCHEME_TABS: ReadonlyArray<SegmentedTabItem<MacThemeId>> = [
  { id: "light", label: "素昼基底" },
  { id: "dusk", label: "暮色基底" },
  { id: "dark", label: "夜阑基底" },
];

interface PairedColorControlProps {
  label: string;
  value: string;
  fallbackHex: string;
  onChange: (nextHex: string) => void;
}

function PairedColorControl({ label, value, fallbackHex, onChange }: PairedColorControlProps) {
  const pickerHex = HEX_COLOR_RE.test(value.trim()) ? value.trim() : fallbackHex;
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg border border-hairline/80 bg-canvas/55 px-2.5 py-1.5">
      <span className="min-w-0 truncate text-xs font-medium text-ink">{label}</span>
      <div className="flex shrink-0 items-center gap-1.5">
        <input
          type="text"
          value={value}
          spellCheck={false}
          onChange={(e) => onChange(e.target.value)}
          aria-label={`${label} 十六进制色值`}
          className="w-[82px] rounded-md border border-hairline bg-surface px-2 py-1 font-mono text-xs text-ink outline-none focus:border-theme"
        />
        <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full border border-hairline bg-surface p-0.5">
          <input
            type="color"
            value={pickerHex}
            onChange={(e) => onChange(e.target.value.toUpperCase())}
            aria-label={`${label} 色值选择`}
            className="color-input-reset h-full w-full cursor-pointer rounded-full"
          />
        </span>
      </div>
    </div>
  );
}

export function PaletteTuningSection({
  navColorPreset,
  navColorCustomEnabled,
  navColorCustomTokens,
  onUpdateNavZoneColor,
  onResetNavZoneColors,
  customPalettesEnabled,
  editingScheme,
  customPalettes,
  contrastReport,
  onToggleCustomPalettes,
  onChangeEditingScheme,
  onUpdatePaletteColor,
  onResetSchemePalette,
}: PaletteTuningSectionProps) {
  const activePresetTokens = getNavigationColorPreset(navColorPreset).tokens;
  const editingBaseTokens = getMacThemeDefinition(editingScheme).tokens;
  const editingPalette = customPalettes[editingScheme] || {};

  const resolvedCanvas = editingPalette.canvas || editingBaseTokens.canvas;
  const resolvedSurface = editingPalette.surface || editingBaseTokens.surface;
  const resolvedSidebar = editingPalette.sidebar || editingBaseTokens.sidebar;
  const resolvedInk = editingPalette.ink || editingBaseTokens.ink;
  const resolvedAccent = editingPalette.accent || editingBaseTokens.accent;
  const resolvedCodeBg = editingPalette.codeBg || editingBaseTokens.codeBg;
  const resolvedCodeInk = editingPalette.codeInk || editingBaseTokens.codeInk;

  return (
    <div className="space-y-4">
      {/* Card A: Sidebar Navigation Color Fine-Tuning */}
      <section className="space-y-3.5 rounded-xl border border-hairline bg-canvas/40 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2.5">
          <div className="min-w-0">
            <h3 className="text-[13px] font-semibold text-ink">侧栏图标与高亮微调</h3>
            <p className="mt-0.5 text-xs text-ink-muted">
              独立精调侧边栏各类目图标色与选中高亮底色，修改任意一项即自动启用自定义配色
            </p>
          </div>
          <button
            type="button"
            onClick={onResetNavZoneColors}
            className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-muted hover:text-ink whitespace-nowrap shrink-0 transition-colors"
          >
            <HairlineIcon name="reset" size={12} strokeWidth={1.5} />
            <span>恢复默认配色</span>
          </button>
        </div>

        <div
          className={`grid grid-cols-1 gap-3 md:grid-cols-2 ${
            navColorCustomEnabled ? "" : "opacity-80"
          }`}
        >
          {NAVIGATION_ZONE_META.map((zone) => {
            const basePair = activePresetTokens[zone.id];
            const customPair = navColorCustomTokens[zone.id];
            const fgHex = customPair?.fg || basePair.fg;
            const bgHex = customPair?.activeBg || basePair.activeBg;
            const safeFg = HEX_COLOR_RE.test(fgHex.trim()) ? fgHex.trim() : basePair.fg;
            const safeBg = HEX_COLOR_RE.test(bgHex.trim()) ? bgHex.trim() : basePair.activeBg;

            return (
              <div
                key={zone.id}
                className="space-y-2.5 rounded-xl border border-hairline bg-surface p-3"
              >
                {/* Live Paired Preview Row */}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-semibold text-ink">{zone.label}</span>
                  <div aria-hidden="true" className="flex items-center gap-1.5">
                    <span
                      className="inline-flex items-center gap-1 rounded-md border border-hairline/70 bg-canvas/60 px-2 py-0.5 text-xs font-medium"
                      style={{ color: safeFg }}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: safeFg }}
                      />
                      <span>常态</span>
                    </span>
                    <span
                      className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold text-white shadow-sm"
                      style={{ backgroundColor: safeBg }}
                    >
                      <span>激活</span>
                    </span>
                  </div>
                </div>

                <div className="space-y-2">
                  <PairedColorControl
                    label={zone.fgLabel}
                    value={fgHex}
                    fallbackHex={basePair.fg}
                    onChange={(nextHex) => onUpdateNavZoneColor(zone.id, "fg", nextHex)}
                  />
                  <PairedColorControl
                    label={zone.bgLabel}
                    value={bgHex}
                    fallbackHex={basePair.activeBg}
                    onChange={(nextHex) => onUpdateNavZoneColor(zone.id, "activeBg", nextHex)}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Card B: Custom Base Semantic Palette + Live WCAG Contrast Guard */}
      <section className="space-y-3.5 rounded-xl border border-hairline bg-canvas/40 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-[13px] font-semibold text-ink">
              自定义基底语义配色（含阅读区代码块安全保护）
            </h3>
            <p className="mt-0.5 text-xs text-ink-muted">
              按基底独立微调语义色值，实时校验正文、代码块与强调色的 WCAG AA 对比度
            </p>
          </div>
          <ToggleSwitch
            checked={customPalettesEnabled}
            onChange={onToggleCustomPalettes}
            label="启用自定义基底语义配色"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <SegmentedTabs
            items={SCHEME_TABS}
            value={editingScheme}
            onChange={onChangeEditingScheme}
            ariaLabel="选择自定义基底模式"
            tone="theme"
          />

          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-xs font-medium whitespace-nowrap shrink-0 ${
                contrastReport.bodySafe
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                  : "border-amber-500/35 bg-amber-500/[0.12] text-amber-700 dark:text-amber-300"
              }`}
            >
              <i
                className={
                  contrastReport.bodySafe ? "ri-shield-check-line" : "ri-error-warning-line"
                }
              />
              <span>正文 {contrastReport.bodyRatio}:1</span>
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-xs font-medium whitespace-nowrap shrink-0 ${
                contrastReport.codeSafe
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                  : "border-amber-500/35 bg-amber-500/[0.12] text-amber-700 dark:text-amber-300"
              }`}
            >
              <i
                className={
                  contrastReport.codeSafe ? "ri-code-s-slash-line" : "ri-error-warning-line"
                }
              />
              <span>代码 {contrastReport.codeRatio}:1</span>
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-xs font-medium whitespace-nowrap shrink-0 ${
                contrastReport.accentSafe
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                  : "border-amber-500/35 bg-amber-500/[0.12] text-amber-700 dark:text-amber-300"
              }`}
            >
              <i
                className={
                  contrastReport.accentSafe ? "ri-contrast-2-line" : "ri-error-warning-line"
                }
              />
              <span>强调 {contrastReport.accentRatio}:1</span>
            </span>
          </div>
        </div>

        {/* Live Reading & Code Contrast Specimen Strip */}
        <div
          aria-hidden="true"
          className="flex flex-col overflow-hidden rounded-xl border border-hairline sm:flex-row"
          style={{ backgroundColor: resolvedCanvas }}
        >
          <div
            className="flex items-center justify-between gap-2 border-b border-hairline/40 px-3 py-2 sm:w-32 sm:shrink-0 sm:flex-col sm:items-start sm:border-b-0 sm:border-r"
            style={{ backgroundColor: resolvedSidebar }}
          >
            <span
              className="rounded-md px-2 py-0.5 text-xs font-semibold text-white"
              style={{ backgroundColor: resolvedAccent }}
            >
              星廊导航
            </span>
            <span className="text-xs opacity-75" style={{ color: resolvedInk }}>
              侧栏背景预览
            </span>
          </div>
          <div className="flex flex-1 flex-wrap items-center justify-between gap-3 p-3">
            <div
              className="flex min-w-0 flex-1 items-center justify-between gap-3 rounded-lg border border-hairline/50 px-3 py-2"
              style={{ backgroundColor: resolvedSurface }}
            >
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold" style={{ color: resolvedInk }}>
                  正文墨色与卡片表面对比预览
                </p>
                <p className="truncate text-xs font-medium" style={{ color: resolvedAccent }}>
                  主题强调色链接示例
                </p>
              </div>
              <code
                className="shrink-0 rounded-md px-2 py-1 font-mono text-xs"
                style={{ backgroundColor: resolvedCodeBg, color: resolvedCodeInk }}
              >
                gallery.css
              </code>
            </div>
          </div>
        </div>

        <div
          className={`grid grid-cols-1 gap-2.5 sm:grid-cols-2 ${
            customPalettesEnabled ? "" : "opacity-65"
          }`}
        >
          {PALETTE_FIELDS.map((field) => {
            const fallbackHex = editingBaseTokens[field.key];
            const currentHex = editingPalette[field.key] || fallbackHex;
            const spanClass = field.key === "accent" ? "sm:col-span-2" : "";
            return (
              <div
                key={field.key}
                className={`${spanClass} flex items-center justify-between gap-2.5 rounded-xl border border-hairline bg-surface px-3 py-2`}
              >
                <div className="min-w-0">
                  <span className="block text-[13px] font-medium text-ink">{field.label}</span>
                  <span className="block font-mono text-xs text-ink-muted">{field.hint}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <input
                    type="text"
                    value={currentHex}
                    spellCheck={false}
                    onChange={(e) => onUpdatePaletteColor(field.key, e.target.value)}
                    aria-label={`${field.label}十六进制色值`}
                    className="w-[88px] rounded-lg border border-hairline bg-canvas px-2 py-1 font-mono text-xs text-ink outline-none focus:border-theme"
                  />
                  <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full border border-hairline bg-canvas p-0.5">
                    <input
                      type="color"
                      value={HEX_COLOR_RE.test(currentHex) ? currentHex : fallbackHex}
                      onChange={(e) => onUpdatePaletteColor(field.key, e.target.value.toUpperCase())}
                      aria-label={`${field.label}色值选择`}
                      className="color-input-reset h-full w-full cursor-pointer rounded-full"
                    />
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <span className="text-xs text-ink-muted">
            WCAG AA 推荐正文、代码块与强调色对比度均不低于 4.5:1
          </span>
          <button
            type="button"
            onClick={onResetSchemePalette}
            className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-muted hover:text-ink whitespace-nowrap shrink-0 transition-colors"
          >
            <HairlineIcon name="reset" size={12} strokeWidth={1.5} />
            <span>一键重置基底</span>
          </button>
        </div>
      </section>
    </div>
  );
}
