import * as React from "react";
import { createPortal } from "react-dom";
import { mountEditor } from "../editor/index.js";
import { entity } from "@noopolis/model";
import { initialView } from "./page-state.js";
import { skinExample } from "../workbench/inspector/index.ts";
import { Portrait } from "../workbench/shared/index.ts";

export function SkinWorldPreview({ skin, architecture, onClose }) {
  const dialog = React.useRef(null);
  const deck = React.useRef(null);
  const [selection, setSelection] = React.useState(null);
  React.useLayoutEffect(() => {
    const box = dialog.current;
    const project = structuredClone(skinExample(skin.id, architecture).project);
    project.sceneRenderer = skin.id;
    const ui = initialView(project);
    box.showModal();
    function inspect(id, reveal, _showInspector, keepWorld) {
      ui.selected = id === project.id ? project.rootGroupId || id : id;
      const node = entity(project, ui.selected);
      setSelection(reveal || Array.isArray(node?.teamIds) ? node : null);
      editor.sync(0, keepWorld);
    }
    const actions = { focusChanged: () => setSelection(null) };
    const editor = mountEditor(deck.current, project, ui, inspect, actions, { previewTitle: skin.name });
    editor.sync(0);
    function cameraAction(event) {
      switch (event.target.closest("button[data-action]")?.dataset.action) {
        case "close-preview": box.close(); break;
        case "zoom-in": editor.zoom(.15); break;
        case "zoom-out": editor.zoom(-.15); break;
        case "fit": editor.fit(); break;
      }
    }
    box.addEventListener("click", cameraAction);
    box.querySelector("[data-action=close-preview]").focus({ preventScroll: true });
    return () => {
      box.removeEventListener("click", cameraAction);
      editor.dispose();
      if (box.open) box.close();
    };
  }, [skin, architecture]);
  function escape(event) {
    if (event.key !== "Escape" || event.target.closest("dialog") !== event.currentTarget) return;
    event.preventDefault();
    event.stopPropagation();
    dialog.current.close();
  }
  return createPortal(<dialog ref={dialog} className="skin-world-viewer" aria-label={skin.name}
    onKeyDownCapture={escape} onClose={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="editor-deck" ref={deck}>
      <section className="map-panel" data-pane="world" aria-label="World view" />
    </div>
    {selection && <div className="skin-world-selection" role="status">
      {selection.teamIds && <span className="mini-face"><Portrait agent={selection} /></span>}
      <strong>{selection.name}</strong><span>{selection.role || selection.description}</span>
    </div>}
  </dialog>, document.body);
}
