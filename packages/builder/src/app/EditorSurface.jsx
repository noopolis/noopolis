import * as React from "react";
import { mountEditor } from "../editor/index.js";
import { LivePlayback } from "./LivePlayback.jsx";

export function EditorSurface({ project, ui, tools, revision, liveRevision, keepWorld, inspect, onMount }) {
  const deck = React.useRef(null);
  const handle = React.useRef(null);
  const [liveMount, setLiveMount] = React.useState(null);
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
    setLiveMount(handle.current.liveMount());
  });
  return (
    <><div className="editor-deck" ref={deck}>
      <section className="map-panel" data-pane="world" aria-label="World view" hidden />
      <section className="map-panel" data-pane="canvas" aria-label="Canvas view" hidden />
    </div><LivePlayback key={project.id} project={project} revision={liveRevision} handle={handle} target={liveMount} persist={tools.persistLive} /></>
  );
}
