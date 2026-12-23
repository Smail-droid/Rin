import {
  TITLE_FONT_STACKS,
  type ThemeFontFamily,
  type TitleEffect,
  type TitleFont,
} from "../../../utils/theme-color";
import type { AmbienceIntensity, AmbienceMode } from "../../ambient-effects-canvas";
import { SegmentedTabs, type SegmentedTabItem } from "../../segmented-tabs";
import {
  AMBIENCE_INTENSITY_OPTIONS,
  AMBIENCE_MODE_OPTIONS,
  BODY_FONT_OPTIONS,
  TITLE_EFFECT_OPTIONS,
  TITLE_FONT_OPTIONS,
  ToggleSwitch,
} from "../workbench-shared";

export interface ReadingSectionProps {
  ambienceMode: AmbienceMode;
  ambienceIntensity: AmbienceIntensity;
  bodyFont: ThemeFontFamily;
  titleFont: TitleFont;
  titleEffect: TitleEffect;
  fontSize: number;
  readingProgress: boolean;
  onChangeAmbienceMode: (mode: AmbienceMode) => void;
  onChangeAmbienceIntensity: (intensity: AmbienceIntensity) => void;
  onChangeBodyFont: (font: ThemeFontFamily) => void;
  onChangeTitleFont: (font: TitleFont) => void;
  onChangeTitleEffect: (effect: TitleEffect) => void;
  onChangeFontSize: (nextSize: number) => void;
  onToggleReadingProgress: (next: boolean) => void;
}

const INTENSITY_TABS: ReadonlyArray<SegmentedTabItem<AmbienceIntensity>> =
  AMBIENCE_INTENSITY_OPTIONS.map((opt) => ({ id: opt.id, label: opt.label }));

export function ReadingSection({
  ambienceMode,
  ambienceIntensity,
  bodyFont,
  titleFont,
  titleEffect,
  fontSize,
  readingProgress,
  onChangeAmbienceMode,
  onChangeAmbienceIntensity,
  onChangeBodyFont,
  onChangeTitleFont,
  onChangeTitleEffect,
  onChangeFontSize,
  onToggleReadingProgress,
}: ReadingSectionProps) {
  return (
    <div className="space-y-4">
      {/* Restrained Ambient Particles */}
      <section className="space-y-3.5 rounded-xl border border-hairline bg-canvas/40 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-[13px] font-semibold text-ink">环境氛围粒子</h3>
            <p className="mt-0.5 text-xs text-ink-muted">
              自动避开阅读正文区，默认采用低密度极简柔和模式
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="whitespace-nowrap text-xs font-medium text-ink-muted">粒子密度</span>
            <SegmentedTabs
              items={INTENSITY_TABS}
              value={ambienceIntensity}
              onChange={onChangeAmbienceIntensity}
              ariaLabel="粒子密度"
              tone="theme"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {AMBIENCE_MODE_OPTIONS.map((opt) => {
            const active = ambienceMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => onChangeAmbienceMode(opt.id)}
                className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-medium whitespace-nowrap shrink-0 transition-all ${
                  active
                    ? "border-theme bg-theme/[0.10] font-semibold text-theme ring-1 ring-theme/20 shadow-sm"
                    : "border-hairline bg-surface text-ink-muted hover:text-ink"
                }`}
              >
                <i className={`${opt.icon} text-sm`} />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Body Font, Font Size & Reading Progress Bar */}
      <section className="space-y-4 rounded-xl border border-hairline bg-canvas/40 p-4">
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[13px] font-semibold text-ink">正文字体</h3>
            <span className="font-mono text-xs text-ink-muted">{bodyFont}</span>
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {BODY_FONT_OPTIONS.map((opt) => {
              const active = bodyFont === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChangeBodyFont(opt.id)}
                  className={`flex flex-col items-start rounded-xl border p-3 text-left transition-all ${
                    active
                      ? "border-theme bg-theme/[0.10] text-theme ring-1 ring-theme/20 shadow-sm"
                      : "border-hairline bg-surface text-ink-muted hover:text-ink"
                  }`}
                >
                  <span className="whitespace-nowrap text-[13px] font-semibold">{opt.label}</span>
                  <span
                    className="mt-1 whitespace-nowrap text-xs opacity-90"
                    style={{ fontFamily: TITLE_FONT_STACKS[opt.id] }}
                  >
                    {opt.sample}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Font Size Slider + Live Specimen */}
        <div className="space-y-3 border-t border-hairline/70 pt-3">
          <div className="flex items-center justify-between">
            <label htmlFor="workbench-font-size" className="text-[13px] font-semibold text-ink">
              阅读基准字号
            </label>
            <span className="rounded-full bg-theme/10 px-2.5 py-0.5 font-mono text-xs font-semibold text-theme">
              {fontSize}px
            </span>
          </div>
          <input
            id="workbench-font-size"
            type="range"
            min={14}
            max={20}
            step={1}
            value={fontSize}
            onChange={(e) => onChangeFontSize(Number(e.target.value))}
            className="w-full cursor-pointer accent-theme"
          />
          <div className="flex justify-between font-mono text-xs text-ink-muted">
            <span>14px 紧凑</span>
            <span>16px 标准</span>
            <span>20px 舒展</span>
          </div>

          <div className="relative overflow-hidden rounded-xl border border-hairline bg-surface px-4 py-3">
            {readingProgress ? (
              <div
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-[2px] bg-hairline/40"
              >
                <div className="h-full w-2/3 bg-theme" />
              </div>
            ) : null}
            <p
              className="leading-relaxed text-ink transition-all"
              style={{
                fontFamily: TITLE_FONT_STACKS[bodyFont],
                fontSize: `${fontSize}px`,
              }}
            >
              风物长宜放眼量，光影与纸墨在留白间自然呼吸。
            </p>
          </div>
        </div>

        {/* Reading Progress Bar Toggle */}
        <div className="flex items-center justify-between gap-3 border-t border-hairline/70 pt-3">
          <div className="min-w-0">
            <p className="text-[13px] font-semibold text-ink">顶部阅读进度条</p>
            <p className="mt-0.5 text-xs text-ink-muted">
              浏览长文手记时在视口顶端以极细线条指示阅读进度
            </p>
          </div>
          <ToggleSwitch
            checked={readingProgress}
            onChange={onToggleReadingProgress}
            label="开启顶部阅读进度条"
          />
        </div>
      </section>

      {/* Title Font & Title Effect with Live Specimen */}
      <section className="space-y-4 rounded-xl border border-hairline bg-canvas/40 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hairline bg-surface px-4 py-3">
          <span className="text-xs font-medium text-ink-muted">标题排版实时预览</span>
          <span
            className={`text-base rin-title-effect-${titleEffect}`}
            style={{ fontFamily: TITLE_FONT_STACKS[titleFont] }}
          >
            画廊随想 · Gallery Editorial
          </span>
        </div>

        <div className="space-y-2.5">
          <h3 className="text-[13px] font-semibold text-ink">标题字体</h3>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {TITLE_FONT_OPTIONS.map((opt) => {
              const active = titleFont === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChangeTitleFont(opt.id)}
                  className={`flex flex-col items-start rounded-xl border p-3 text-left transition-all ${
                    active
                      ? "border-theme bg-theme/[0.10] text-theme ring-1 ring-theme/20 shadow-sm"
                      : "border-hairline bg-surface text-ink-muted hover:text-ink"
                  }`}
                >
                  <span
                    className="whitespace-nowrap text-sm font-bold text-ink"
                    style={{ fontFamily: TITLE_FONT_STACKS[opt.id] }}
                  >
                    {opt.label}
                  </span>
                  <span className="mt-1 line-clamp-1 text-xs opacity-80">{opt.description}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2.5 border-t border-hairline/70 pt-3">
          <h3 className="text-[13px] font-semibold text-ink">标题质感效果</h3>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {TITLE_EFFECT_OPTIONS.map((opt) => {
              const active = titleEffect === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChangeTitleEffect(opt.id)}
                  className={`flex flex-col items-start justify-between gap-1.5 rounded-xl border p-3 text-left transition-all ${
                    active
                      ? "border-theme bg-theme/[0.10] text-theme ring-1 ring-theme/20 shadow-sm"
                      : "border-hairline bg-surface text-ink-muted hover:text-ink"
                  }`}
                >
                  <span
                    className={`text-[13px] rin-title-effect-${opt.id}`}
                    style={{ fontFamily: TITLE_FONT_STACKS[titleFont] }}
                  >
                    {opt.label}
                  </span>
                  <span className="line-clamp-1 text-xs opacity-80">{opt.description}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
