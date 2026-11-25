import * as React from "react";
import { mountEditor } from "../editor-host.js";

export function EditorSurface({ project, ui, tools, revision, keepWorld, inspect, onMount }) {
  const deck = React.useRef(null);
  const handle = React.useRef(null);
  React.useLayoutEffect(() => {
    const editor = mountEditor(deck.current, project, ui, inspect, tools);
    handle.current = editor;
    onMount(editor);
    return () => {
      editor.dispose();
      handle.current = null;
      onMount(null);
    };
  }, [project, ui, inspect, onMount, tools]);
  React.useLayoutEffect(() => {
    handle.current.sync(revision, keepWorld);
  });
  return (
    <div className="editor-deck" ref={deck}>
      <section className="map-panel" data-pane="world" aria-label="World view" hidden />
      <section className="map-panel" data-pane="canvas" aria-label="Canvas view" hidden />
    </div>
  );
}
