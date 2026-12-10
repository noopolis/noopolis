// A skin's example world in a full-screen dialog: the editor's world pane on a copy of the example project,
// dressed by the same model edits applying the skin (and an optional layout) makes.
import * as React from "react";
import { createPortal } from "react-dom";
import { entity, type GraphNode, type Person, type SkinDefinition } from "@noopolis/model";
import { skinExample } from "../../simulation/catalog/index.ts";
import { Action } from "@noopolis/ui/react";
import { LoadProgress, Portrait, initialView, type WorldCamera, type WorldSlot } from "../shared/index.ts";

export interface SkinWorldPreviewProps {
  skin: SkinDefinition;
  layout: string | null;
  // The world view the app hands the Library.
  world: WorldSlot;
  onClose: () => void;
}

export function SkinWorldPreview({ skin, layout, world, onClose }: SkinWorldPreviewProps): React.ReactPortal {
  const dialog = React.useRef<HTMLDialogElement>(null);
  const camera = React.useRef<WorldCamera | null>(null);
  const [selection, setSelection] = React.useState<GraphNode | null>(null);
  // Each selection draws the world again; keepWorld says the world itself moved the focus.
  const [view, setView] = React.useState({ keepWorld: false });
  // The world mounts once the dialog is open, so it measures its real size.
  const [open, setOpen] = React.useState(false);
  const preview = React.useMemo(() => {
    const example = skinExample(skin.id, layout);
    if (!example) return null;
    const project = structuredClone(example.project);
    return { project, ui: initialView(project) };
  }, [skin, layout]);
  const inspect = React.useCallback((id: string, reveal?: boolean, _showInspector?: boolean, keepWorld?: boolean): void => {
    if (!preview) return;
    const { project, ui } = preview;
    ui.selected = id === project.id ? project.rootGroupId || id : id;
    const node = entity(project, ui.selected);
    setSelection(reveal || (node && isPerson(node)) ? node ?? null : null);
    setView({ keepWorld: !!keepWorld });
  }, [preview]);
  React.useLayoutEffect(() => {
    if (open) dialog.current?.querySelector<HTMLElement>("[data-action=close-preview]")?.focus({ preventScroll: true });
  }, [open]);
  const actions = React.useMemo(() => ({ focusChanged: () => setSelection(null) }), []);
  const onMount = React.useCallback((mounted: WorldCamera | null) => { camera.current = mounted; }, []);
  React.useLayoutEffect(() => {
    const box = dialog.current;
    if (!box || !preview) return;
    box.showModal();
    setOpen(true);
    function cameraAction(event: MouseEvent): void {
      const button = event.target instanceof Element ? event.target.closest<HTMLElement>("button[data-action]") : null;
      switch (button?.dataset["action"]) {
        case "close-preview": box?.close(); break;
        case "zoom-in": camera.current?.zoom(.15); break;
        case "zoom-out": camera.current?.zoom(-.15); break;
        case "fit": camera.current?.fit(); break;
      }
    }
    box.addEventListener("click", cameraAction);
    return () => {
      box.removeEventListener("click", cameraAction);
      if (box.open) box.close();
    };
  }, [preview]);
  function escape(event: React.KeyboardEvent<HTMLDialogElement>): void {
    if (event.key !== "Escape" || !(event.target instanceof Element) || event.target.closest("dialog") !== event.currentTarget) return;
    if (event.currentTarget.querySelector('.orbit-pane[data-cutaway]:not([data-cutaway=""])')) return;
    event.preventDefault();
    event.stopPropagation();
    dialog.current?.close();
  }
  const person = selection && isPerson(selection) ? selection : null;
  return createPortal(<dialog ref={dialog} className="skin-world-viewer" aria-label={skin.name}
    onKeyDownCapture={escape} onClose={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <header className="topbar skin-world-bar">
      <Action action="close-preview" label="Back to Library" icon="left" className="button quiet" />
      <h2>{skin.name}</h2>
      <span className="skin-world-kind">World preview</span>
      <div className="skin-world-loading"><LoadProgress /></div>
    </header>
    {preview && open && world({ project: preview.project, ui: preview.ui, previewTitle: skin.name, inspect, actions, keepWorld: view.keepWorld, onMount })}
    {selection && <div className="skin-world-selection" role="status">
      {person && <span className="mini-face"><Portrait agent={person} /></span>}
      <strong>{selection.name}</strong><span>{person?.role || text(selection.description)}</span>
    </div>}
  </dialog>, document.body);
}

const text = (value: unknown): string => (typeof value === "string" ? value : "");
const isPerson = (node: GraphNode): node is Person => Array.isArray(node.teamIds);
