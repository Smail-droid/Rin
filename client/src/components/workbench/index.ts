import { Fragment, createElement, useCallback, useEffect, useState } from "react";
import { WorkbenchModal } from "./workbench-modal";
import { WorkbenchOrb } from "./workbench-orb";

export { WorkbenchModal } from "./workbench-modal";
export { WorkbenchOrb } from "./workbench-orb";
export type { WorkbenchSectionId } from "./workbench-modal";

export function WorkbenchHost() {
  const [open, setOpen] = useState(false);
  const [initialSection, setInitialSection] = useState<string | undefined>(undefined);

  const handleOpen = useCallback((section?: string) => {
    setInitialSection(section);
    setOpen(true);
  }, []);

  const handleClose = useCallback(() => {
    setOpen(false);
  }, []);

  useEffect(() => {
    const onOpenWorkbench = (e: Event) => {
      const section = (e as CustomEvent<{ section?: string }>).detail?.section;
      handleOpen(section);
    };
    window.addEventListener("rin:open-workbench", onOpenWorkbench);
    return () => window.removeEventListener("rin:open-workbench", onOpenWorkbench);
  }, [handleOpen]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        handleClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, handleClose]);

  return createElement(
    Fragment,
    null,
    createElement(WorkbenchOrb, { onOpen: handleOpen }),
    createElement(WorkbenchModal, { open, initialSection, onClose: handleClose })
  );
}
