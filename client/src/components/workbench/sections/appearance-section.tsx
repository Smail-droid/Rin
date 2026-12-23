import type { ResolvedColorMode } from "../../../utils/darkModeUtils";
import {
  MAC_THEMES,
  MULTI_COLOR_PALETTES,
  NAVIGATION_COLOR_PRESETS,
  type CustomBasePalette,
  type CustomPalettesByScheme,
  type MacThemeId,
  type MultiColorPalette,
  type NavigationColorPreset,
  type NavigationZoneColors,
  type NavigationZoneId,
} from "../../../utils/theme-color";
import { HairlineIcon, type HairlineIconName } from "../../hairline-icons";
import { ToggleSwitch, type OrbIconMode } from "../workbench-shared";
import { PaletteTuningSection, type PaletteContrastReport } from "./palette-tuning-section";

export interface AppearanceSectionProps {
  colorMode: ResolvedColorMode;
  themePreset: string;
  siteAvatar: string;
  orbVisible: boolean;
  orbIconMode: OrbIconMode;
  orbCustomUrl: string;
  navColorPreset: NavigationColorPreset["id"];
  navColorCustomEnabled: boolean;
  navColorCustomTokens: Partial<NavigationZoneColors>;
  customPalettesEnabled: boolean;
  editingScheme: MacThemeId;
  customPalettes: CustomPalettesByScheme;
  contrastReport: PaletteContrastReport;
  onSelectMacTheme: (mode: ResolvedColorMode) => void;
  onToggleNavColorCustom: (enabled: boolean) => void;
  onSelectNavColorPreset: (preset: NavigationColorPreset) => void;
  onUpdateNavZoneColor: (zone: NavigationZoneId, part: "fg" | "activeBg", value: string) => void;
  onResetNavZoneColors: () => void;
  onSelectCuratedPalette: (palette: MultiColorPalette) => void;
  onSelectMacNativePalette: () => void;
  onToggleOrbVisible: (visible: boolean) => void;
  onSelectOrbIconMode: (mode: OrbIconMode) => void;
  onChangeOrbCustomUrl: (url: string) => void;
  onToggleCustomPalettes: (enabled: boolean) => void;
  onChangeEditingScheme: (scheme: MacThemeId) => void;
  onUpdatePaletteColor: (field: keyof CustomBasePalette, value: string) => void;
  onResetSchemePalette: () => void;
}

const ORB_ICON_OPTIONS: ReadonlyArray<{
  id: OrbIconMode;
  label: string;
  icon: HairlineIconName;
}> = [
  { id: "default", label: "默认图标", icon: "workbench" },
  { id: "avatar", label: "站长头像", icon: "user" },
  { id: "custom", label: "自定义图", icon: "gallery" },
];

export function AppearanceSection({
  colorMode,
  themePreset,
  siteAvatar,
  orbVisible,
  orbIconMode,
  orbCustomUrl,
  navColorPreset,
  navColorCustomEnabled,
  navColorCustomTokens,
  customPalettesEnabled,
  editingScheme,
  customPalettes,
  contrastReport,
  onSelectMacTheme,
  onToggleNavColorCustom,
  onSelectNavColorPreset,
  onUpdateNavZoneColor,
  onResetNavZoneColors,
  onSelectCuratedPalette,
  onSelectMacNativePalette,
  onToggleOrbVisible,
  onSelectOrbIconMode,
  onChangeOrbCustomUrl,
  onToggleCustomPalettes,
  onChangeEditingScheme,
  onUpdatePaletteColor,
  onResetSchemePalette,
}: AppearanceSectionProps) {
  return (
    <div className="space-y-5">
      {/* 1. macOS 3-Mode Selector */}
      <section className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted whitespace-nowrap">
            macOS 三态主题
          </h3>
          <span className="text-xs text-ink-muted">切换模式不覆盖自定义色板</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {MAC_THEMES.map((theme) => {
            const active = colorMode === theme.id;
            return (
              <button
                key={theme.id}
                type="button"
                onClick={() => onSelectMacTheme(theme.id)}
                className={`group flex flex-col items-start rounded-xl border p-3.5 text-left transition-colors ${
                  active
                    ? "border-theme bg-theme/[0.08]"
                    : "border-hairline bg-canvas/40 hover:border-ink-muted/40 hover:bg-canvas/80"
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-ink whitespace-nowrap">
                    <HairlineIcon
                      name={
                        theme.id === "light" ? "day" : theme.id === "dusk" ? "dusk" : "night"
                      }
                      size={15}
                      strokeWidth={1.45}
                      className={active ? "text-theme" : "text-ink-muted"}
                    />
                    <span>{theme.name}</span>
                  </span>
                  {active ? (
                    <i className="ri-checkbox-circle-fill shrink-0 text-sm text-theme" />
                  ) : (
                    <span className="shrink-0 whitespace-nowrap text-xs text-ink-muted">
                      {theme.badge}
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-ink-muted line-clamp-2">
                  {theme.description}
                </p>
                <div className="mt-3 flex items-center gap-1.5">
                  {theme.swatches.map((hex, i) => (
                    <span
                      key={`${theme.id}-swatch-${i}`}
                      style={{ backgroundColor: hex }}
                      className="h-4 w-4 shrink-0 rounded-full border border-black/15 dark:border-white/15"
                      title={hex}
                    />
                  ))}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 2. Navigation 4-Partition Color Presets */}
      <section className="space-y-3.5 rounded-xl border border-hairline bg-canvas/40 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-[13px] font-semibold text-ink">左侧导航四分区配色预设</h3>
            <p className="mt-0.5 text-xs text-ink-muted">
              为浏览区、消息区、版块区与站务区一键切换语义协调的高辨识配色方案
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs font-medium text-ink-muted whitespace-nowrap">
              已启用自定义
            </span>
            <ToggleSwitch
              checked={navColorCustomEnabled}
              onChange={onToggleNavColorCustom}
              label="启用左侧导航四分区自定义配色"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {NAVIGATION_COLOR_PRESETS.map((preset) => {
            const selected = navColorPreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onSelectNavColorPreset(preset)}
                className={`flex flex-col items-start justify-between gap-2.5 rounded-xl border p-3.5 text-left transition-colors ${
                  selected
                    ? "border-theme bg-theme/[0.08]"
                    : "border-hairline bg-surface hover:border-ink-muted/40"
                }`}
              >
                <div className="w-full space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold text-ink whitespace-nowrap">
                      {preset.name}
                    </span>
                    {preset.badge ? (
                      <span className="rounded-full bg-theme/10 px-2 py-0.5 text-xs font-medium text-theme whitespace-nowrap shrink-0">
                        {preset.badge}
                      </span>
                    ) : selected && navColorCustomEnabled ? (
                      <i className="ri-checkbox-circle-fill text-sm text-theme shrink-0" />
                    ) : null}
                  </div>
                  <p className="text-xs leading-relaxed text-ink-muted line-clamp-2">
                    {preset.description}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 pt-0.5">
                  {preset.swatches.map((hex, idx) => (
                    <span
                      key={`${preset.id}-dot-${idx}`}
                      style={{ backgroundColor: hex }}
                      title={hex}
                      className="h-4 w-4 shrink-0 rounded-full border border-black/15 dark:border-white/20"
                    />
                  ))}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. Paired 4-Zone Fine-Tuning + Custom Base Semantic Palette & WCAG Guard */}
      <PaletteTuningSection
        navColorPreset={navColorPreset}
        navColorCustomEnabled={navColorCustomEnabled}
        navColorCustomTokens={navColorCustomTokens}
        onUpdateNavZoneColor={onUpdateNavZoneColor}
        onResetNavZoneColors={onResetNavZoneColors}
        customPalettesEnabled={customPalettesEnabled}
        editingScheme={editingScheme}
        customPalettes={customPalettes}
        contrastReport={contrastReport}
        onToggleCustomPalettes={onToggleCustomPalettes}
        onChangeEditingScheme={onChangeEditingScheme}
        onUpdatePaletteColor={onUpdatePaletteColor}
        onResetSchemePalette={onResetSchemePalette}
      />

      {/* 4. Curated Gallery Palettes */}
      <section className="space-y-3 rounded-xl border border-hairline bg-canvas/40 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-[13px] font-semibold text-ink">画廊精选色盘</h3>
            <p className="mt-0.5 text-xs text-ink-muted">
              内置语义协调多色系方案，或切回 macOS 原生默认色阶
            </p>
          </div>
          <button
            type="button"
            onClick={onSelectMacNativePalette}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              themePreset === "mac_default"
                ? "border-theme bg-theme/[0.12] text-theme"
                : "border-hairline bg-surface text-ink-muted hover:text-ink"
            }`}
          >
            <HairlineIcon name="reset" size={12} strokeWidth={1.5} />
            <span>macOS 原生</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {MULTI_COLOR_PALETTES.map((palette) => {
            const active = themePreset === palette.id;
            const dotColor = colorMode === "dark" ? palette.primaryDark : palette.primary;
            return (
              <button
                key={palette.id}
                type="button"
                onClick={() => onSelectCuratedPalette(palette)}
                title={palette.description}
                className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition-colors ${
                  active
                    ? "border-theme bg-theme/[0.08] text-theme"
                    : "border-hairline bg-surface text-ink hover:border-ink-muted/40"
                }`}
              >
                <span
                  className="h-4 w-4 shrink-0 rounded-full border border-black/15 dark:border-white/20"
                  style={{ backgroundColor: dotColor }}
                />
                <span className="truncate whitespace-nowrap text-xs font-medium">
                  {palette.name}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 5. Floating Orb Icon Customization */}
      <section className="space-y-3 rounded-xl border border-hairline bg-canvas/40 p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-[13px] font-semibold text-ink">悬浮球图标定制</h3>
            <p className="mt-0.5 text-xs text-ink-muted">
              自定义可拖动工作台悬浮球的显示图标
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <div className="flex items-center gap-2 md:hidden">
              <span className="whitespace-nowrap text-xs text-ink-muted">显示</span>
              <ToggleSwitch
                checked={orbVisible}
                onChange={onToggleOrbVisible}
                label="悬浮球显示"
              />
            </div>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-hairline bg-elevated">
              {orbIconMode === "custom" && orbCustomUrl.trim() ? (
                <img
                  src={orbCustomUrl.trim()}
                  alt="自定义预览"
                  className="h-full w-full object-cover"
                />
              ) : orbIconMode === "avatar" && siteAvatar ? (
                <img
                  src={siteAvatar}
                  alt="头像预览"
                  className="h-full w-full object-cover"
                />
              ) : (
                <HairlineIcon
                  name="workbench"
                  size={16}
                  strokeWidth={1.45}
                  className="text-theme"
                />
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {ORB_ICON_OPTIONS.map((opt) => {
            const active = orbIconMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onSelectOrbIconMode(opt.id)}
                className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? "border-theme bg-theme/[0.10] text-theme"
                    : "border-hairline bg-surface text-ink-muted hover:text-ink"
                }`}
              >
                <HairlineIcon name={opt.icon} size={14} strokeWidth={1.45} />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>

        {orbIconMode === "custom" ? (
          <div className="space-y-1.5">
            <label
              htmlFor="workbench-orb-url"
              className="block text-[13px] font-medium text-ink"
            >
              自定义图片 URL
            </label>
            <input
              id="workbench-orb-url"
              type="url"
              value={orbCustomUrl}
              onChange={(e) => onChangeOrbCustomUrl(e.target.value)}
              placeholder="https://example.com/icon.png"
              className="rin-field"
            />
          </div>
        ) : null}
      </section>
    </div>
  );
}
