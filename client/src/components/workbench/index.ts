import { Fragment, createElement, useCallback, useContext, useEffect, useState } from "react";
import { useIsMobileViewport } from "../../hooks/useMobileViewport";
import { ProfileContext } from "../../state/profile";
import { WorkbenchModal, type WorkbenchSectionId } from "./workbench-modal";
import { WorkbenchOrb } from "./workbench-orb";

export { WorkbenchModal } from "./workbench-modal";
export { WorkbenchOrb } from "./workbench-orb";
export type { WorkbenchSectionId } from "./workbench-modal";

export interface WorkbenchOpenEventDetail {
  section?: WorkbenchSectionId | string;
  subTab?: string;
}

export function WorkbenchHost() {
  const profile = useContext(ProfileContext);
  const isAdmin = Boolean(profile?.permission);
  const isMobileViewport = useIsMobileViewport();
  const hiddenForMobileVisitor = !isAdmin && isMobileViewport;
  const [open, setOpen] = useState(false);
  const [initialSection, setInitialSection] = useState<string | undefined>(undefined);
  const [initialSubTab, setInitialSubTab] = useState<string | undefined>(undefined);
  const [openNonce, setOpenNonce] = useState(0);

  const handleOpen = useCallback(
    (section?: WorkbenchSectionId | string, subTab?: string) => {
      if (hiddenForMobileVisitor) return;
      setInitialSection(section);
      setInitialSubTab(subTab);
      setOpenNonce((n) => n + 1);
      setOpen(true);
    },
    [hiddenForMobileVisitor]
  );

  const handleClose = useCallback(() => {
    setOpen(false);
  }, []);

  useEffect(() => {
    if (hiddenForMobileVisitor && open) {
      setOpen(false);
    }
  }, [hiddenForMobileVisitor, open]);

  useEffect(() => {
    const onOpenWorkbench = (e: Event) => {
      const detail = (e as CustomEvent<WorkbenchOpenEventDetail>).detail;
      handleOpen(detail?.section, detail?.subTab);
    };
    window.addEventListener("rin:open-workbench", onOpenWorkbench);
    return () => window.removeEventListener("rin:open-workbench", onOpenWorkbench);
  }, [handleOpen]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // Let nested @rin/ui confirmation/alert modals consume Escape first
        if (typeof document !== "undefined" && document.querySelector(".rin-modal-overlay")) {
          return;
        }
        e.preventDefault();
        handleClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, handleClose]);

  if (hiddenForMobileVisitor) {
    return null;
  }

  return createElement(
    Fragment,
    null,
    createElement(WorkbenchOrb, { onOpen: handleOpen }),
    createElement(WorkbenchModal, {
      open,
      initialSection,
      initialSubTab,
      openNonce,
      onClose: handleClose,
    })
  );
}
