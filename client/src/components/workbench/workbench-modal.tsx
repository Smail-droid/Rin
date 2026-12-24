import { createPortal } from "react-dom";
import { HairlineIcon } from "../hairline-icons";
import {
  AdminAISection,
  AdminDashboardSection,
  AdminOpenListSection,
  AdminOpsSection,
  AdminSecuritySection,
} from "./sections/admin-embedded-sections";
import { AppearanceSection } from "./sections/appearance-section";
import { NavigationSection } from "./sections/navigation-section";
import { PartitionSkinSection } from "./sections/partition-skin-section";
import { ReadingSection } from "./sections/reading-section";
import { SiteSettingsSection } from "./sections/site-settings-section";
import { useWorkbenchState } from "./use-workbench-state";
import { ToggleSwitch, type WorkbenchSectionId } from "./workbench-shared";

export type { WorkbenchSectionId };

export function WorkbenchModal({
  open,
  initialSection,
  initialSubTab,
  openNonce = 0,
  onClose,
}: {
  open: boolean;
  initialSection?: string;
  initialSubTab?: string;
  openNonce?: number;
  onClose: () => void;
}) {
  const wb = useWorkbenchState({ open, initialSection, initialSubTab, openNonce, onClose });

  if (!open || typeof document === "undefined") {
    return null;
  }

  const showStickyActionBar =
    wb.dirtyCount > 0 || (wb.isAdmin && !wb.isEmbeddedAdminSection);

  return createPortal(
    <div
      className="fixed inset-0 z-[9500] flex items-center justify-center bg-black/40 p-2 backdrop-blur-md sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="macOS 统一工作台"
    >
      {/* Keep nested @rin/ui dialogs above WorkbenchModal & snap embedded sticky headers */}
      <style>{`
        .rin-modal-overlay { z-index: 9995 !important; }
        .rin-workbench-embedded .sticky.top-16 { top: 0 !important; }
      `}</style>

      <div
        className={`${
          wb.isMaximized
            ? "h-[94vh] w-[98vw]"
            : "h-[92dvh] w-[96vw] md:h-[min(88vh,820px)] md:w-[min(1180px,96vw)]"
        } ani-show-fast flex flex-col overflow-hidden rounded-2xl border border-hairline/90 bg-surface text-ink shadow-[0_28px_90px_rgba(0,0,0,0.3)] ring-1 ring-white/10 transition-[width,height] duration-200 ease-out md:flex-row`}
      >
        {/* Left Column: macOS Sidebar (desktop) / Horizontally Scrollable Tab Strip (mobile) */}
        <aside className="flex w-full shrink-0 select-none flex-col border-b border-hairline/80 bg-sidebar/95 backdrop-blur-xl md:w-[218px] md:border-b-0 md:border-r">
          <div className="flex h-[54px] shrink-0 items-center justify-between border-b border-hairline/70 px-4">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="关闭工作台"
                  title="关闭"
                  className="h-3 w-3 shrink-0 rounded-full border border-black/15 bg-[#FF5F56] transition hover:brightness-90"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (wb.isMaximized) wb.setIsMaximized(false);
                  }}
                  aria-label="还原窗口"
                  title="还原"
                  className="h-3 w-3 shrink-0 rounded-full border border-black/15 bg-[#FFBD2E] transition hover:brightness-90"
                />
                <button
                  type="button"
                  onClick={() => wb.setIsMaximized((prev) => !prev)}
                  aria-label={wb.isMaximized ? "还原窗口大小" : "最大化工作台"}
                  title={wb.isMaximized ? "还原窗口" : "最大化"}
                  className="hidden h-3 w-3 shrink-0 rounded-full border border-black/15 bg-[#27C93F] transition hover:brightness-90 md:inline-block"
                />
              </div>
              <span className="whitespace-nowrap text-[13px] font-semibold tracking-tight text-ink">
                工作台
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭窗口"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-ink/[0.06] hover:text-ink md:hidden"
            >
              <HairlineIcon name="close" size={16} strokeWidth={1.5} />
            </button>
          </div>

          <nav
            aria-label="工作台分类"
            className="scrollbar-none flex snap-x snap-mandatory items-center gap-1.5 overflow-x-auto px-3 py-2.5 md:flex-1 md:flex-col md:items-stretch md:gap-1 md:overflow-y-auto md:px-2.5 md:py-3"
          >
            <div className="hidden whitespace-nowrap px-2.5 pb-1 pt-0.5 text-xs font-semibold tracking-wide text-ink-muted/75 md:block">
              个人偏好
            </div>
            {wb.personalSections.map((section) => {
              const active = wb.activeSection === section.id;
              return (
                <button
                  key={section.id}
                  type="button"
                  aria-label={section.label}
                  aria-current={active ? "page" : undefined}
                  onClick={() => wb.setActiveSection(section.id)}
                  className={`group flex shrink-0 snap-start items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-[13px] transition-all md:h-[34px] md:px-2.5 ${
                    active
                      ? "bg-theme/[0.12] font-semibold text-theme ring-1 ring-theme/20 shadow-sm"
                      : "font-medium text-ink-muted hover:bg-ink/[0.045] hover:text-ink"
                  }`}
                >
                  <HairlineIcon
                    name={section.icon}
                    size={16}
                    strokeWidth={1.45}
                    className={
                      active ? "text-theme" : "text-ink-muted transition-colors group-hover:text-ink"
                    }
                  />
                  <span className="whitespace-nowrap">{section.label}</span>
                </button>
              );
            })}

            {wb.isAdmin ? (
              <>
                <div className="mt-3 hidden whitespace-nowrap border-t border-hairline/70 px-2.5 pb-1 pt-3 text-xs font-semibold tracking-wide text-ink-muted/75 md:block">
                  站点管理
                </div>
                <span aria-hidden="true" className="mx-1 h-5 w-px shrink-0 bg-hairline/80 md:hidden" />
                {wb.adminSections.map((section) => {
                  const active = wb.activeSection === section.id;
                  return (
                    <button
                      key={section.id}
                      type="button"
                      aria-label={section.label}
                      aria-current={active ? "page" : undefined}
                      onClick={() => wb.setActiveSection(section.id)}
                      className={`group flex shrink-0 snap-start items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-[13px] transition-all md:h-[34px] md:px-2.5 ${
                        active
                          ? "bg-theme/[0.12] font-semibold text-theme ring-1 ring-theme/20 shadow-sm"
                          : "font-medium text-ink-muted hover:bg-ink/[0.045] hover:text-ink"
                      }`}
                    >
                      <HairlineIcon
                        name={section.icon}
                        size={16}
                        strokeWidth={1.45}
                        className={
                          active
                            ? "text-theme"
                            : "text-ink-muted transition-colors group-hover:text-ink"
                        }
                      />
                      <span className="whitespace-nowrap">{section.label}</span>
                    </button>
                  );
                })}
              </>
            ) : null}
          </nav>

          <div className="hidden flex-col gap-2.5 border-t border-hairline/70 px-3 py-3 md:flex">
            <div className="flex items-center justify-between gap-2 rounded-xl border border-hairline/70 bg-surface/65 px-2.5 py-2">
              <span className="whitespace-nowrap text-xs font-medium text-ink-muted">
                悬浮球显示
              </span>
              <ToggleSwitch
                checked={wb.orbVisible}
                onChange={wb.handleToggleOrbVisible}
                label="切换悬浮球显示"
              />
            </div>
            <div className="flex items-center justify-between px-1 text-xs text-ink-muted/75">
              <span className="whitespace-nowrap">macOS Studio</span>
              <span className="whitespace-nowrap font-mono">v2.3</span>
            </div>
          </div>
        </aside>

        {/* Right Column: Main Content Pane */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-surface">
          <header className="flex min-h-[54px] shrink-0 items-center justify-between gap-3 border-b border-hairline/80 bg-surface/95 px-4 py-2.5 backdrop-blur-md sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <span className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-hairline/80 bg-canvas/70 text-theme sm:flex">
                <HairlineIcon
                  name={wb.currentSectionMeta.icon}
                  size={16}
                  strokeWidth={1.5}
                />
              </span>
              <div className="min-w-0">
                <h2 className="truncate text-[15px] font-semibold tracking-tight text-ink">
                  {wb.currentSectionMeta.label}
                </h2>
                <p className="mt-0.5 truncate text-xs text-ink-muted">
                  {wb.currentSectionMeta.subtitle}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {wb.isAdmin && wb.dirtyCount > 0 ? (
                <span className="hidden items-center gap-1.5 whitespace-nowrap rounded-full border border-theme/30 bg-theme/10 px-2.5 py-1 text-xs font-medium text-theme sm:inline-flex">
                  <span className="h-1.5 w-1.5 rounded-full bg-theme" />
                  <span>{wb.dirtyCount} 项待保存</span>
                </span>
              ) : !wb.isAdmin ? (
                <span className="hidden items-center gap-1.5 whitespace-nowrap rounded-lg border border-hairline bg-canvas/70 px-2.5 py-1 text-xs text-ink-muted sm:inline-flex">
                  <i className="ri-eye-line text-xs text-theme" />
                  <span>实时本地生效</span>
                </span>
              ) : null}

              <button
                type="button"
                onClick={() => wb.setIsMaximized((prev) => !prev)}
                aria-label={wb.isMaximized ? "还原窗口大小" : "最大化工作台"}
                title={wb.isMaximized ? "还原窗口" : "最大化"}
                className="hidden h-7 w-7 shrink-0 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-ink/[0.06] hover:text-ink md:flex"
              >
                <i
                  className={
                    wb.isMaximized
                      ? "ri-fullscreen-exit-line text-[15px]"
                      : "ri-fullscreen-line text-[15px]"
                  }
                />
              </button>

              <button
                type="button"
                onClick={onClose}
                aria-label="关闭工作台"
                title="关闭"
                className="hidden h-7 w-7 shrink-0 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-ink/[0.06] hover:text-ink md:flex"
              >
                <HairlineIcon name="close" size={16} strokeWidth={1.5} />
              </button>
            </div>
          </header>

          {/* Scrollable Section Router */}
          <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
            <div className="mx-auto max-w-[880px]">
              {wb.activeSection === "appearance" ? (
                <AppearanceSection {...wb.appearanceProps} />
              ) : null}
              {wb.activeSection === "skin" ? <PartitionSkinSection {...wb.skinProps} /> : null}
              {wb.activeSection === "navigation" ? (
                <NavigationSection {...wb.navigationProps} />
              ) : null}
              {wb.activeSection === "reading" ? <ReadingSection {...wb.readingProps} /> : null}
              {wb.activeSection === "dashboard" && wb.isAdmin ? <AdminDashboardSection /> : null}
              {wb.activeSection === "site" && wb.isAdmin ? (
                <SiteSettingsSection {...wb.siteProps} />
              ) : null}
              {wb.activeSection === "ai" && wb.isAdmin ? <AdminAISection /> : null}
              {wb.activeSection === "security" && wb.isAdmin ? (
                <AdminSecuritySection {...wb.securityProps} />
              ) : null}
              {wb.activeSection === "openlist" && wb.isAdmin ? (
                <AdminOpenListSection {...wb.openlistProps} />
              ) : null}
              {wb.activeSection === "ops" && wb.isAdmin ? (
                <AdminOpsSection {...wb.opsProps} />
              ) : null}
            </div>
          </div>

          {/* Sticky Bottom Dirty-Count Save & Reset Bar */}
          {showStickyActionBar ? (
            <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-t border-hairline/80 bg-surface/95 px-4 py-3 backdrop-blur-md sm:px-6">
              <div className="flex min-w-0 items-center gap-2 text-xs text-ink-muted">
                {wb.dirtyCount > 0 ? (
                  <>
                    <span className="h-2 w-2 shrink-0 rounded-full bg-theme" />
                    <span className="truncate font-medium text-ink">
                      {wb.isAdmin
                        ? `有 ${wb.dirtyCount} 项未保存更改`
                        : `已本地实时预览 ${wb.dirtyCount} 项调整`}
                    </span>
                  </>
                ) : (
                  <>
                    <i className="ri-checkbox-circle-line shrink-0 text-sm text-emerald-600 dark:text-emerald-400" />
                    <span className="truncate">所有配置已与云端同步</span>
                  </>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {wb.dirtyCount > 0 ? (
                  <button
                    type="button"
                    onClick={wb.handleResetChanges}
                    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-hairline bg-canvas px-3 py-1.5 text-xs font-medium text-ink-muted transition-colors hover:text-ink"
                  >
                    <HairlineIcon name="reset" size={12} strokeWidth={1.5} />
                    <span>{wb.isAdmin ? "一键重置" : "还原预览"}</span>
                  </button>
                ) : null}

                {wb.isAdmin ? (
                  <button
                    type="button"
                    onClick={wb.handleSaveGlobal}
                    disabled={wb.saveState === "saving"}
                    className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-4 py-1.5 text-xs font-semibold shadow-sm transition-all ${
                      wb.saveState === "saved"
                        ? "border border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        : "bg-theme text-white shadow-theme/20 hover:bg-theme-hover disabled:opacity-60"
                    }`}
                  >
                    {wb.saveState === "saving" ? (
                      <>
                        <i className="ri-loader-4-line animate-spin text-sm" />
                        <span>保存中...</span>
                      </>
                    ) : wb.saveState === "saved" ? (
                      <>
                        <HairlineIcon name="check" size={14} strokeWidth={1.8} />
                        <span>已同步全站</span>
                      </>
                    ) : (
                      <>
                        <i className="ri-save-3-line text-sm" />
                        <span>
                          {wb.dirtyCount > 0 ? `保存到全站 (${wb.dirtyCount})` : "保存到全站"}
                        </span>
                      </>
                    )}
                  </button>
                ) : null}
              </div>
            </footer>
          ) : null}
        </div>
      </div>
    </div>,
    document.body
  );
}
