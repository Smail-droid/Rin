import type {
  ThemeFontFamily,
  TitleEffect,
  TitleFont,
} from "../../../utils/theme-color";
import type { AmbienceIntensity, AmbienceMode } from "../../ambient-effects-canvas";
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
        <div>
          <h3 className="text-[13px] font-semibold text-ink">环境氛围粒子</h3>
          <p className="mt-0.5 text-xs text-ink-muted">
            自动避开阅读正文区，默认采用低密度极简柔和模式
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {AMBIENCE_MODE_OPTIONS.map((opt) => {
            const active = ambienceMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeAmbienceMode(opt.id)}
                className={`flex items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? "border-theme bg-theme/[0.10] text-theme"
                    : "border-hairline bg-surface text-ink-muted hover:text-ink"
                }`}
              >
                <i className={`${opt.icon} text-sm`} />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-3 pt-1">
          <span className="whitespace-nowrap text-xs font-medium text-ink-muted">粒子密度</span>
          <div className="inline-flex rounded-xl border border-hairline bg-surface p-0.5">
            {AMBIENCE_INTENSITY_OPTIONS.map((opt) => {
              const active = ambienceIntensity === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeAmbienceIntensity(opt.id)}
                  className={`rounded-lg px-3 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    active ? "bg-theme text-white" : "text-ink-muted hover:text-ink"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Body Font, Font Size & Reading Progress Bar */}
      <section className="space-y-4 rounded-xl border border-hairline bg-canvas/40 p-4">
        <div className="space-y-2.5">
          <h3 className="text-[13px] font-semibold text-ink">正文字体</h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {BODY_FONT_OPTIONS.map((opt) => {
              const active = bodyFont === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeBodyFont(opt.id)}
                  className={`flex flex-col items-start rounded-xl border p-2.5 text-left transition-colors ${
                    active
                      ? "border-theme bg-theme/[0.10] text-theme"
                      : "border-hairline bg-surface text-ink-muted hover:text-ink"
                  }`}
                >
                  <span className="whitespace-nowrap text-[13px] font-semibold">{opt.label}</span>
                  <span className="mt-0.5 whitespace-nowrap text-xs opacity-80">{opt.sample}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Font Size Slider */}
        <div className="space-y-2 border-t border-hairline/70 pt-2">
          <div className="flex items-center justify-between">
            <label htmlFor="workbench-font-size" className="text-[13px] font-semibold text-ink">
              阅读基准字号
            </label>
            <span className="font-mono text-xs font-semibold text-theme">{fontSize}px</span>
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
        </div>

        {/* Reading Progress Bar Toggle */}
        <div className="flex items-center justify-between gap-3 border-t border-hairline/70 pt-2">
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

      {/* Title Font & Title Effect */}
      <section className="space-y-4 rounded-xl border border-hairline bg-canvas/40 p-4">
        <div className="space-y-2.5">
          <h3 className="text-[13px] font-semibold text-ink">标题字体</h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {TITLE_FONT_OPTIONS.map((opt) => {
              const active = titleFont === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeTitleFont(opt.id)}
                  className={`flex flex-col items-start rounded-xl border p-2.5 text-left transition-colors ${
                    active
                      ? "border-theme bg-theme/[0.10] text-theme"
                      : "border-hairline bg-surface text-ink-muted hover:text-ink"
                  }`}
                >
                  <span className="whitespace-nowrap text-[13px] font-semibold">{opt.label}</span>
                  <span className="mt-0.5 line-clamp-1 text-xs opacity-75">{opt.description}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2.5 border-t border-hairline/70 pt-2">
          <h3 className="text-[13px] font-semibold text-ink">标题质感效果</h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {TITLE_EFFECT_OPTIONS.map((opt) => {
              const active = titleEffect === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeTitleEffect(opt.id)}
                  className={`flex flex-col items-start rounded-xl border p-2.5 text-left transition-colors ${
                    active
                      ? "border-theme bg-theme/[0.10] text-theme"
                      : "border-hairline bg-surface text-ink-muted hover:text-ink"
                  }`}
                >
                  <span className="whitespace-nowrap text-[13px] font-semibold">{opt.label}</span>
                  <span className="mt-0.5 line-clamp-1 text-xs opacity-75">{opt.description}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
