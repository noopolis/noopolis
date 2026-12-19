// The editor deck: the world pane, the canvas pane or both side by side, with the live dock over the world, or over
// the Team graph when the world is hidden, so the clock and the Find, Build and Measure tools stay in reach in every view.
// Each pane owns its camera, listeners and resize observer; opening the inspector or adding the second
// view keeps the first pane mounted.
import * as React from "react";
import type { Society } from "@noopolis/model";
import { CanvasPane, overviewFrame, type CanvasActions, type CanvasGraph } from "../workbench/editor/index.ts";
import type { WorldDebug } from "../worlds/contract/index.ts";
import { recordSessionFrame, type CanvasView, type InspectNode, type ProjectView, type ViewState, type WorldSlotProps } from "../workbench/shared/index.ts";
import { WorldPane, WorldToolsDock, type WorldMount } from "../workbench/world-pane/index.ts";
import { RumorOverlay, rumorOptions } from "../workbench/rumor/index.ts";
import { LivePlayback } from "../workbench/timeline/index.ts";

type Pane = "world" | "canvas";

// What the app drives on the mounted panes.
export interface EditorHandle {
  project: Society;
  liveMount(): HTMLElement | null;
  setLiveFrame(frame: object | null, animate?: boolean): void;
  draw(): void;
  clear(): void;
  follow(id: string): boolean;
  followAgent(id: string, name?: string): boolean;
  visitPlace(id: string): boolean;
  zoom(step: number, pane?: Pane): void;
  fit(pane?: Pane): void;
  // The world's debug view (`?debug`), once the engine is in.
  debug(): WorldDebug | null;
}

// The app actions the panes call.
export interface EditorTools extends CanvasActions {
  // Saves the open project, or a World builder draft of it, and paints again.
  persist(markDirty?: boolean, draft?: Society): void;
  focusChanged(): void;
  persistLive(placesChanged?: boolean, options?: { keepPlaying?: boolean }): void;
  setSessionActivity(open: boolean): void;
  setWorldBuilder(open: boolean): void;
  setLiveRun(open: boolean): void;
  syncLiveRunAgent(project: Society): Promise<void>;
}

export interface EditorSurfaceProps {
  project: Society;
  ui: ViewState;
  tools: EditorTools;
  // The design revision redraws the panes; the live revision restarts the live session.
  revision: number;
  liveRevision: number;
  keepWorld: boolean;
  inspect: InspectNode;
  onMount(editor: EditorHandle | null): void;
  // A panel drawn over the world view (the Live run panel), or over the canvas when the world is hidden.
  overlay?: React.ReactNode;
}

const hidden = (view: CanvasView | undefined, pane: Pane): boolean => view !== "split" && view !== (pane === "canvas" ? "map" : "3d");

// A new project, view state or action set mounts both panes afresh.
let decks = 0;

export function EditorSurface({ project, ui, tools, revision, liveRevision, keepWorld, inspect, onMount, overlay }: EditorSurfaceProps): React.JSX.Element {
  const deck = React.useMemo(() => String(++decks), [project, ui, inspect, tools, onMount]);
  const panes = React.useRef<{ canvas: CanvasGraph | null; world: WorldMount | null; frame: object | null }>({ canvas: null, world: null, frame: null });
  const host = React.useRef<HTMLElement | null>(null);
  const [liveMount, setLiveMount] = React.useState<HTMLElement | null>(null);
  const attachDock = React.useCallback((element: HTMLDivElement | null) => { host.current = element; setLiveMount(element); }, []);
  const previousProject = React.useRef(project.id);
  const handle = React.useRef<EditorHandle | null>(null);
  const editor = React.useMemo((): EditorHandle => {
    panes.current = { canvas: null, world: null, frame: previousProject.current === project.id ? panes.current.frame : null };
    previousProject.current = project.id;
    const target = (pane?: Pane): Pane => pane || (ui.view === "map" ? "canvas" : "world");
    return {
      project,
      liveMount: () => host.current,
      setLiveFrame: (frame, animate) => {
        panes.current.frame = frame;
        recordSessionFrame(project, frame);
        panes.current.world?.graph.setLiveFrame(frame, animate);
      },
      draw: () => {
        panes.current.world?.graph.draw();
        panes.current.canvas?.draw();
      },
      clear: () => panes.current.canvas?.clear(),
      follow: (id) => panes.current.world?.graph.follow(id) ?? false,
      followAgent: (id, name) => panes.current.world?.graph.followAgent(id, name) ?? false,
      visitPlace: (id) => panes.current.world?.graph.visitPlace(id) ?? false,
      debug: () => panes.current.world?.graph.debug() ?? null,
      zoom: (step, pane) => {
        if (target(pane) === "canvas") panes.current.canvas?.zoom(step);
        else panes.current.world?.graph.zoom(step);
      },
      fit: (pane) => {
        if (target(pane) === "canvas") panes.current.canvas?.fit();
        else panes.current.world?.graph.fit();
      },
    };
  }, [deck]);
  const onCanvas = React.useCallback((graph: CanvasGraph | null) => { panes.current.canvas = graph; }, []);
  const onWorld = React.useCallback((mount: WorldMount | null) => {
    panes.current.world = mount;
    if (mount && panes.current.frame) mount.graph.setLiveFrame(panes.current.frame);
  }, []);
  React.useLayoutEffect(() => {
    handle.current = editor;
    onMount(editor);
    return () => {
      handle.current = null;
      onMount(null);
    };
  }, [editor, onMount]);
  const worldHidden = hidden(ui.view, "world"), canvasHidden = hidden(ui.view, "canvas");
  const rumor = React.useMemo(() => rumorOptions(location.search), []);
  // In Split the world frames what the Team graph overview beside it shows.
  const frame = React.useMemo(() => overviewFrame(project), [project, revision]);
  return <>
    <div className="editor-deck" data-view={ui.view}>
      <section className="map-panel" data-pane="world" aria-label="World view" hidden={worldHidden}>
        {!worldHidden && <div className="live-mount" ref={attachDock} />}
        {!worldHidden && <WorldPane key={deck} project={project} ui={ui} revision={revision} keepWorld={keepWorld} inspect={inspect}
          actions={tools} onMount={onWorld} frame={ui.view === "split" ? frame : undefined} />}
        {!worldHidden && overlay}
        {!worldHidden && rumor && <RumorOverlay options={rumor} />}
      </section>
      <section className="map-panel" data-pane="canvas" aria-label="Canvas view" hidden={canvasHidden}>
        {!canvasHidden && worldHidden && <div className="graph-dock" data-pane="world"><div className="live-mount" ref={attachDock} /></div>}
        {!canvasHidden && worldHidden && <WorldToolsDock project={project} ui={ui} />}
        {!canvasHidden && <CanvasPane key={deck} project={project} ui={ui} revision={revision} actions={tools} onGraph={onCanvas} inspect={inspect} />}
        {!canvasHidden && worldHidden && overlay}
      </section>
    </div>
    <LivePlayback
      key={project.id}
      project={project}
      revision={liveRevision}
      handle={handle}
      target={liveMount}
      persist={tools.persistLive}
      activityOpen={!!ui.sessionActivityOpen}
      settingsOpen={!!ui.sessionSettingsOpen}
      onActivityChange={tools.setSessionActivity}
    />
  </>;
}

// The world alone, as the Library previews a skin: the app hands it to the Library as a render prop.
export function WorldPreview({ project, ui, previewTitle, inspect, actions, keepWorld, onMount }: WorldSlotProps): React.JSX.Element {
  const view: ProjectView["view"] = ui.view;
  const worldHidden = hidden(view, "world");
  const report = React.useCallback((mount: WorldMount | null) => {
    onMount(mount && { zoom: (step) => mount.graph.zoom(step), fit: () => mount.graph.fit() });
  }, [onMount]);
  return <div className="editor-deck" data-view={view}>
    <section className="map-panel" data-pane="world" aria-label="World view" hidden={worldHidden}>
      {!worldHidden && <WorldPane project={project} ui={ui} revision={0} keepWorld={keepWorld} inspect={inspect} actions={actions}
        previewTitle={previewTitle} onMount={report} />}
    </section>
  </div>;
}
