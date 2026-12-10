// The canvas pane: the node editor of the opened group with its tools, zoom controls and agent strip.
// The markup is drawn once per scene; the canvas controller moves, selects and connects nodes on it.
import * as React from "react";
import { buildCanvasScene, entity, type CanvasScene, type Society } from "@noopolis/model";
import { count } from "../../ui/index.ts";
import { Action } from "../../ui/components.ts";
import type { ViewState } from "../shared/index.ts";
import { mountCanvas, type CanvasActions, type CanvasGraph } from "./canvas.ts";
import { CastStrip, MapContent, type CanvasMarkupView } from "./CanvasContent.tsx";

export interface CanvasPaneProps {
  project: Society;
  ui: ViewState;
  // The design revision: a new one draws the canvas again from the project.
  revision: number;
  actions: CanvasActions;
  onGraph(graph: CanvasGraph | null): void;
}

// A new revision or another opened group draws a fresh canvas.
export function CanvasPane(props: CanvasPaneProps): React.JSX.Element {
  return <CanvasMount key={props.revision + "/" + props.ui.focus} {...props} />;
}


function CanvasMount({ project: s, ui, actions, onGraph }: CanvasPaneProps): React.JSX.Element {
  const [scene] = React.useState(() => buildCanvasScene(s, ui.focus));
  const [view] = React.useState(() => ({ selected: ui.selected, tool: ui.tool, page: ui.page, focus: ui.focus }));
  const [ports, setPorts] = React.useState(0);
  const mount = React.useRef<{ graph: CanvasGraph; resize(): void } | null>(null);
  const shown = React.useRef({ selected: ui.selected, tool: ui.tool });
  const stage = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    const surface = stage.current, viewport = surface?.querySelector<HTMLElement>(".viewport");
    if (!surface || !viewport) return;
    const graph = mountCanvas(viewport, s, scene, ui, actions, () => setPorts((n) => n + 1));
    let width = surface.clientWidth, height = surface.clientHeight;
    function resize(): void {
      const panel = surface?.parentElement;
      if (!surface || !panel || panel.hidden || !panel.isConnected || (width === surface.clientWidth && height === surface.clientHeight)) return;
      width = surface.clientWidth;
      height = surface.clientHeight;
      graph.resize();
    }
    const observer = new ResizeObserver(resize);
    observer.observe(surface);
    mount.current = { graph, resize };
    onGraph(graph);
    return () => {
      observer.disconnect();
      mount.current = null;
      onGraph(null);
    };
    // The canvas mounts once: a new project, view or app actions come with a new key from the deck.
  }, []);
  React.useLayoutEffect(() => {
    if (ports) mount.current?.graph.portsRendered();
  }, [ports]);
  // Each later render keeps this canvas: it follows the pane size, the selection and the tool.
  React.useLayoutEffect(() => {
    const current = mount.current, last = shown.current;
    if (!current) return;
    current.resize();
    if (last.selected === ui.selected && last.tool === ui.tool) return;
    current.graph.sync();
    shown.current = { selected: ui.selected, tool: ui.tool };
  });
  // The markup stays as drawn; only an overview layout that moves the ports draws it again.
  return React.useMemo(() => <CanvasMarkup society={s} view={view} scene={scene} stage={stage} ports={ports} />,
    [s, view, scene, ports]);
}

interface CanvasMarkupProps {
  society: Society;
  view: CanvasMarkupView & { focus: string };
  scene: CanvasScene;
  stage: React.RefObject<HTMLDivElement>;
  ports: number;
}

function CanvasMarkup({ society: s, view, scene, stage }: CanvasMarkupProps): React.JSX.Element {
  const focus = entity(s, view.focus) || s;
  const parentId = focus !== s && "parentId" in focus && typeof focus.parentId === "string" ? focus.parentId : null;
  const parent = entity(s, parentId) || s;
  // The canvas only names the group you opened; the project name already sits in the page header.
  const title = focus !== s && <header className="map-title"><div className="title-line">
    <Action action="up" label={"Back to " + parent.name} icon="undo" only canvas />
    <h1 className="canvas-heading">{focus.name}</h1></div>
    <p>{[count(s.people.length, "agent"), count(s.teams.length, "group")].join(" · ")}</p></header>;
  return <>{title}
    <div className="map-stage" ref={stage}><div className="stage-tools">
      <Action action="tool" label="Select and move nodes" icon="pointer" className={view.tool === "select" ? "on" : ""} id="select" only canvas />
      <Action action="tool" label="Pan canvas" icon="hand" className={view.tool === "pan" ? "on" : ""} id="pan" only canvas /><i />
      <Action action="fit" label="Fit view" icon="fit" only canvas /></div>
      <div className="add-wrap"><Action action="shelf" label="Add to sim" icon="plus" className="button coral-action" canvas /></div>
      <MapContent society={s} view={view} scene={scene} />
      <div className="stage-bottom"><div className="canvas-tools"><Action action="zoom-out" label="Zoom out" icon="minus" only canvas />
        <button data-action="fit" data-zoom="" title="Fit view">100%</button><Action action="zoom-in" label="Zoom in" icon="plus" only canvas /></div>
        <span className="gesture-hint">Drag a port to connect<i />Scroll to zoom</span></div></div>
    <CastStrip society={s} view={view} /></>;
}
