// A skin's example world in a full-screen dialog: the editor's world pane on a copy of the example project.
import * as React from "react";
import { createPortal } from "react-dom";
import { entity, type GraphNode, type Person, type SkinDefinition } from "@noopolis/model";
import { mountEditor } from "../../editor/index.js";
import { skinExample } from "../../simulation/catalog/index.ts";
import { Portrait, initialView } from "../shared/index.ts";

// What the preview uses of the mounted editor (editor/editor-host.js).
interface MountedEditor {
  sync(delay: number, keepWorld?: boolean): void;
  zoom(step: number): void;
  fit(): void;
  dispose(): void;
}

export interface SkinWorldPreviewProps { skin: SkinDefinition; architecture: string | null; onClose: () => void }

export function SkinWorldPreview({ skin, architecture, onClose }: SkinWorldPreviewProps): React.ReactPortal {
  const dialog = React.useRef<HTMLDialogElement>(null);
  const deck = React.useRef<HTMLDivElement>(null);
  const [selection, setSelection] = React.useState<GraphNode | null>(null);
  React.useLayoutEffect(() => {
    const box = dialog.current;
    const example = skinExample(skin.id, architecture);
    if (!box || !example) return;
    const project = structuredClone(example.project);
    project.sceneRenderer = skin.id;
    const ui = initialView(project);
    box.showModal();
    function inspect(id: string, reveal?: boolean, _showInspector?: boolean, keepWorld?: boolean): void {
      ui.selected = id === project.id ? project.rootGroupId || id : id;
      const node = entity(project, ui.selected);
      setSelection(reveal || (node && isPerson(node)) ? node ?? null : null);
      editor.sync(0, keepWorld);
    }
    const actions = { focusChanged: () => setSelection(null) };
    const editor: MountedEditor = mountEditor(deck.current, project, ui, inspect, actions, { previewTitle: skin.name });
    editor.sync(0);
    function cameraAction(event: MouseEvent): void {
      const button = event.target instanceof Element ? event.target.closest<HTMLElement>("button[data-action]") : null;
      switch (button?.dataset.action) {
        case "close-preview": box?.close(); break;
        case "zoom-in": editor.zoom(.15); break;
        case "zoom-out": editor.zoom(-.15); break;
        case "fit": editor.fit(); break;
      }
    }
    box.addEventListener("click", cameraAction);
    box.querySelector<HTMLElement>("[data-action=close-preview]")?.focus({ preventScroll: true });
    return () => {
      box.removeEventListener("click", cameraAction);
      editor.dispose();
      if (box.open) box.close();
    };
  }, [skin, architecture]);
  function escape(event: React.KeyboardEvent<HTMLDialogElement>): void {
    if (event.key !== "Escape" || !(event.target instanceof Element) || event.target.closest("dialog") !== event.currentTarget) return;
    event.preventDefault();
    event.stopPropagation();
    dialog.current?.close();
  }
  const person = selection && isPerson(selection) ? selection : null;
  return createPortal(<dialog ref={dialog} className="skin-world-viewer" aria-label={skin.name}
    onKeyDownCapture={escape} onClose={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="editor-deck" ref={deck}>
      <section className="map-panel" data-pane="world" aria-label="World view" />
    </div>
    {selection && <div className="skin-world-selection" role="status">
      {person && <span className="mini-face"><Portrait agent={person} /></span>}
      <strong>{selection.name}</strong><span>{person?.role || text(selection.description)}</span>
    </div>}
  </dialog>, document.body);
}

const text = (value: unknown): string => (typeof value === "string" ? value : "");
const isPerson = (node: GraphNode): node is Person => Array.isArray(node.teamIds);
