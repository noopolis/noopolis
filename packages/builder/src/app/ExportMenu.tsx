// The top bar's Export button: opens the V33 Export sheet, loaded on first use so the shell carries none of the export
// code. Escape or a press outside closes it and returns focus to the button.
import * as React from "react";
import { createPortal } from "react-dom";
import type { Society } from "@noopolis/model";

const OPEN_EXPORT = "noopolis:open-export";

/** Opens the Export sheet from elsewhere in the top bar, such as the project menu's Export row. */
export function openExportSheet(): void {
  window.dispatchEvent(new Event(OPEN_EXPORT));
}

const ExportSheet = React.lazy(() => import("./ExportSheet.tsx").then((m) => ({ default: m.ExportSheet })));

/** `glyph`: the top bar's own Export icon. */
export function ExportMenu({ project, glyph }: { project: Society; glyph: React.ReactNode }): React.JSX.Element {
  const [open, setOpen] = React.useState(false);
  const trigger = React.useRef<HTMLButtonElement>(null), panel = React.useRef<HTMLDivElement>(null);
  const close = React.useCallback((focus: boolean): void => {
    setOpen(false);
    if (focus) trigger.current?.focus({ preventScroll: true });
  }, []);
  React.useEffect(() => {
    const show = (): void => setOpen(true);
    window.addEventListener(OPEN_EXPORT, show);
    return () => window.removeEventListener(OPEN_EXPORT, show);
  }, []);
  React.useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== "Escape" || document.querySelector("#dialog[open], dialog[open]")) return;
      event.preventDefault();
      event.stopPropagation();
      close(true);
    };
    const onDown = (event: PointerEvent): void => {
      const target = event.target instanceof Node ? event.target : null;
      if (!target || trigger.current?.contains(target) || panel.current?.contains(target)) return;
      if (target instanceof Element && target.closest("dialog, #dialog")) return;
      close(false);
    };
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onDown, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onDown, true);
    };
  }, [open, close]);
  return (
    <>
      <button ref={trigger} type="button" className="button project-action v33-export-btn" aria-label="Export" title="Export"
        aria-haspopup="dialog" aria-expanded={open} aria-pressed={open} onClick={() => setOpen((was) => !was)}>
        {glyph}<span>Export</span>
      </button>
      {open && createPortal(
        <div ref={panel} className="v33-export-anchor">
          <React.Suspense fallback={<div className="v33-dock-panel v33-export-sheet" aria-busy="true" />}>
            <ExportSheet project={project} onClose={() => close(true)} />
          </React.Suspense>
        </div>,
        document.body,
      )}
    </>
  );
}
