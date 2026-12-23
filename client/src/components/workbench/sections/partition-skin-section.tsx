import type { PartitionSkinConfig } from "../../../utils/theme-color";
import { HairlineIcon } from "../../hairline-icons";
import { SIDEBAR_ACCENT_PRESETS } from "../workbench-shared";

export interface PartitionSkinSectionProps {
  partitionSkin: PartitionSkinConfig;
  onUpdatePartitionSkin: (patch: Partial<PartitionSkinConfig>) => void;
  onResetPartitionSkin: () => void;
}

export function PartitionSkinSection({
  partitionSkin,
  onUpdatePartitionSkin,
  onResetPartitionSkin,
}: PartitionSkinSectionProps) {
  const activeSidebarAccent = (
    partitionSkin.activeAccent ||
    partitionSkin.sidebarAccent ||
    ""
  ).toUpperCase();
  const sidebarOpacity = Math.min(80, Math.max(0, partitionSkin.sidebarOpacity ?? 35));
  const sidebarBlur = Math.min(20, Math.max(0, partitionSkin.sidebarBlur ?? 0));
  const mainOpacity = Math.min(60, Math.max(0, partitionSkin.mainOpacity ?? 25));
  const mainBlur = Math.min(20, Math.max(0, partitionSkin.mainBlur ?? 0));

  return (
    <div className="space-y-4">
      {/* Sidebar Skin */}
      <section className="space-y-4 rounded-xl border border-hairline bg-canvas/40 p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-[13px] font-semibold text-ink">侧边栏皮肤</h3>
              {partitionSkin.sidebarBgUrl ? (
                <span className="rounded-full bg-theme/10 px-2 py-0.5 text-xs font-medium text-theme">
                  已叠加纹理
                </span>
              ) : null}
            </div>
            <p className="mt-0.5 text-xs text-ink-muted">
              为左侧导航栏叠加独立背景图像、不透明度与毛玻璃模糊层
            </p>
          </div>
          {partitionSkin.sidebarBgUrl ? (
            <button
              type="button"
              onClick={() => onUpdatePartitionSkin({ sidebarBgUrl: "" })}
              className="inline-flex items-center gap-1 rounded-lg border border-hairline bg-surface px-2.5 py-1 text-xs font-medium text-ink-muted hover:text-ink whitespace-nowrap shrink-0 transition-colors"
            >
              <HairlineIcon name="close" size={12} strokeWidth={1.5} />
              <span>清除图片</span>
            </button>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="wb-skin-sidebar-url" className="block text-[13px] font-medium text-ink">
            侧边栏背景图 URL
          </label>
          <input
            id="wb-skin-sidebar-url"
            type="text"
            inputMode="url"
            value={partitionSkin.sidebarBgUrl || ""}
            onChange={(e) => onUpdatePartitionSkin({ sidebarBgUrl: e.target.value })}
            placeholder="https://example.com/sidebar-texture.webp 或 /api/blob/images/..."
            className="rin-field font-mono"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-2 rounded-xl border border-hairline bg-surface p-3">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="wb-skin-sidebar-opacity" className="font-medium text-ink">
                侧栏贴图透明度
              </label>
              <span className="font-mono font-semibold text-theme">{sidebarOpacity}%</span>
            </div>
            <input
              id="wb-skin-sidebar-opacity"
              type="range"
              min={0}
              max={80}
              step={1}
              value={sidebarOpacity}
              onChange={(e) => onUpdatePartitionSkin({ sidebarOpacity: Number(e.target.value) })}
              className="w-full cursor-pointer accent-theme"
            />
            <div className="flex justify-between font-mono text-xs text-ink-muted">
              <span>0%</span>
              <span>40%</span>
              <span>80%</span>
            </div>
          </div>

          <div className="space-y-2 rounded-xl border border-hairline bg-surface p-3">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="wb-skin-sidebar-blur" className="font-medium text-ink">
                侧栏磨砂模糊
              </label>
              <span className="font-mono font-semibold text-theme">{sidebarBlur}px</span>
            </div>
            <input
              id="wb-skin-sidebar-blur"
              type="range"
              min={0}
              max={20}
              step={1}
              value={sidebarBlur}
              onChange={(e) => onUpdatePartitionSkin({ sidebarBlur: Number(e.target.value) })}
              className="w-full cursor-pointer accent-theme"
            />
            <div className="flex justify-between font-mono text-xs text-ink-muted">
              <span>0px</span>
              <span>10px</span>
              <span>20px</span>
            </div>
          </div>
        </div>
      </section>

      {/* Main Canvas Skin */}
      <section className="space-y-4 rounded-xl border border-hairline bg-canvas/40 p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-[13px] font-semibold text-ink">主画布皮肤</h3>
              {partitionSkin.mainBgUrl ? (
                <span className="rounded-full bg-theme/10 px-2 py-0.5 text-xs font-medium text-theme">
                  已叠加纹理
                </span>
              ) : null}
            </div>
            <p className="mt-0.5 text-xs text-ink-muted">
              为主阅读画布叠加轻透背景层，自动限制透明度以守护文字可读性
            </p>
          </div>
          {partitionSkin.mainBgUrl ? (
            <button
              type="button"
              onClick={() => onUpdatePartitionSkin({ mainBgUrl: "" })}
              className="inline-flex items-center gap-1 rounded-lg border border-hairline bg-surface px-2.5 py-1 text-xs font-medium text-ink-muted hover:text-ink whitespace-nowrap shrink-0 transition-colors"
            >
              <HairlineIcon name="close" size={12} strokeWidth={1.5} />
              <span>清除图片</span>
            </button>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="wb-skin-main-url" className="block text-[13px] font-medium text-ink">
            主画布背景图 URL
          </label>
          <input
            id="wb-skin-main-url"
            type="text"
            inputMode="url"
            value={partitionSkin.mainBgUrl || ""}
            onChange={(e) => onUpdatePartitionSkin({ mainBgUrl: e.target.value })}
            placeholder="https://example.com/canvas-backdrop.webp 或 /api/blob/images/..."
            className="rin-field font-mono"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-2 rounded-xl border border-hairline bg-surface p-3">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="wb-skin-main-opacity" className="font-medium text-ink">
                主画布贴图透明度
              </label>
              <span className="font-mono font-semibold text-theme">{mainOpacity}%</span>
            </div>
            <input
              id="wb-skin-main-opacity"
              type="range"
              min={0}
              max={60}
              step={1}
              value={mainOpacity}
              onChange={(e) => onUpdatePartitionSkin({ mainOpacity: Number(e.target.value) })}
              className="w-full cursor-pointer accent-theme"
            />
            <div className="flex justify-between font-mono text-xs text-ink-muted">
              <span>0%</span>
              <span>30%</span>
              <span>60%</span>
            </div>
          </div>

          <div className="space-y-2 rounded-xl border border-hairline bg-surface p-3">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="wb-skin-main-blur" className="font-medium text-ink">
                主画布磨砂模糊
              </label>
              <span className="font-mono font-semibold text-theme">{mainBlur}px</span>
            </div>
            <input
              id="wb-skin-main-blur"
              type="range"
              min={0}
              max={20}
              step={1}
              value={mainBlur}
              onChange={(e) => onUpdatePartitionSkin({ mainBlur: Number(e.target.value) })}
              className="w-full cursor-pointer accent-theme"
            />
            <div className="flex justify-between font-mono text-xs text-ink-muted">
              <span>0px</span>
              <span>10px</span>
              <span>20px</span>
            </div>
          </div>
        </div>
      </section>

      {/* Sidebar Accent Fine-Tuning */}
      <section className="space-y-3.5 rounded-xl border border-hairline bg-canvas/40 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-[13px] font-semibold text-ink">侧栏强调微调</h3>
            <p className="mt-0.5 text-xs text-ink-muted">
              独立控制左侧导航激活指示色，与正文主题色互不干扰
            </p>
          </div>
          <button
            type="button"
            onClick={onResetPartitionSkin}
            className="inline-flex items-center gap-1 rounded-lg border border-hairline bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-muted hover:text-ink whitespace-nowrap shrink-0 transition-colors"
          >
            <HairlineIcon name="reset" size={12} strokeWidth={1.5} />
            <span>还原默认磨砂</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {SIDEBAR_ACCENT_PRESETS.map((preset) => {
            const active = preset.hex
              ? activeSidebarAccent === preset.hex.toUpperCase()
              : !activeSidebarAccent;
            return (
              <button
                key={preset.label}
                type="button"
                aria-pressed={active}
                onClick={() =>
                  onUpdatePartitionSkin({
                    activeAccent: preset.hex,
                    sidebarAccent: preset.hex,
                  })
                }
                className={`flex min-h-[42px] items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-medium whitespace-nowrap transition-all ${
                  active
                    ? "border-theme bg-theme/[0.10] font-semibold text-theme ring-1 ring-theme/20 shadow-sm"
                    : "border-hairline bg-surface text-ink-muted hover:text-ink"
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  {preset.hex ? (
                    <span
                      className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/15 dark:border-white/20"
                      style={{ backgroundColor: preset.hex }}
                    />
                  ) : (
                    <span className="h-3.5 w-3.5 shrink-0 rounded-full border border-dashed border-theme bg-theme/[0.15]" />
                  )}
                  <span className="truncate">{preset.label}</span>
                </span>
                {active ? <i className="ri-check-line shrink-0 text-xs text-theme" /> : null}
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
