// The world pane: hosts the world engine the manifest picks for the focused branch of the project.
// A new revision, or a focus the mounted skin cannot move to, mounts a fresh pane; otherwise the mounted
// world follows the focus and selection in place.
import * as React from "react";
import { skinOwner, type Society } from "@noopolis/model";
import { drawRobotAvatars, mountScene } from "../../worlds/manifest.ts";
import type { InspectNode, ProjectView } from "../shared/index.ts";
import { worldGraph, type WorldGraph } from "./world-graph.ts";
import { WorldMarkup } from "./WorldMarkup.tsx";

// A mounted world: the engine view and the element the live dock renders into.
export interface WorldMount { graph: WorldGraph; liveMount: HTMLElement | null }

export interface WorldPaneProps {
  project: Society;
  ui: ProjectView;
  // The design revision: a new one mounts the world again.
  revision: number;
  // Keep the mounted world when only the focus changed (the world itself moved the focus).
  keepWorld: boolean;
  inspect: InspectNode;
  // The app actions the engine calls (focusChanged, visitScene, persist, ...).
  actions: object;
  previewTitle?: string | undefined;
  onMount(mount: WorldMount | null): void;
}

interface Mounted extends WorldMount { generation: number; revision: number; focus: string; selected: string | null | undefined; resize(): void }

export function WorldPane(props: WorldPaneProps): React.JSX.Element {
  const { project, ui, revision, keepWorld } = props;
  const current = React.useRef<Mounted | null>(null);
  const onMount = React.useRef(props.onMount);
  onMount.current = props.onMount;
  const m = current.current;
  const owner = skinOwner(project, ui.focus).id;
  const canFocus = !!m && m.graph.canFocus && m.graph.owner === owner;
  const keep = !!m && m.revision === revision && (m.focus === ui.focus || keepWorld || canFocus);
  const generation = (m?.generation ?? 0) + (keep || !m ? 0 : 1);
  // A focus that leaves the mounted skin tells the next world which branch it came from.
  const previousOwner = m && !keep && m.revision === revision && m.focus !== ui.focus && m.graph.owner !== owner ? m.graph.owner : null;
  const register = React.useCallback((mount: Mounted | null) => {
    current.current = mount;
    onMount.current(mount);
  }, []);
  React.useLayoutEffect(() => {
    const mounted = current.current;
    if (!mounted || mounted.generation !== generation || !keep) return;
    if (mounted.focus !== ui.focus && !keepWorld && canFocus) mounted.graph.focus(ui.focus);
    mounted.focus = ui.focus;
    mounted.resize();
    if (mounted.selected !== ui.selected) {
      mounted.graph.select();
      mounted.graph.draw();
    }
    mounted.selected = ui.selected;
  });
  return <WorldMount key={generation} {...props} generation={generation} previousOwner={previousOwner} register={register} />;
}

interface WorldMountProps extends WorldPaneProps { generation: number; previousOwner: string | null; register(mount: Mounted | null): void }

function WorldMount({ project, ui, revision, inspect, actions, previewTitle, generation, previousOwner, register }: WorldMountProps): React.JSX.Element {
  const [focus] = React.useState(ui.focus);
  const stage = React.useRef<HTMLDivElement | null>(null);
  React.useLayoutEffect(() => {
    const panel = stage.current?.closest<HTMLElement>(".map-panel");
    const canvas = panel?.querySelector<HTMLCanvasElement>("#orbit"), surface = panel?.querySelector<HTMLElement>(".orbit-space");
    if (!panel || !canvas || !surface) return;
    drawRobotAvatars(panel);
    const graph = worldGraph(mountScene(canvas, project, ui, inspect, { ...actions, previousOwner }));
    let width = surface.clientWidth, height = surface.clientHeight;
    function resize(): void {
      if (!panel || !surface || panel.hidden || !panel.isConnected || (width === surface.clientWidth && height === surface.clientHeight)) return;
      width = surface.clientWidth;
      height = surface.clientHeight;
      graph.resize();
    }
    const observer = new ResizeObserver(resize);
    observer.observe(surface);
    register({ graph, liveMount: panel.querySelector<HTMLElement>(".live-mount"), generation, revision, focus: ui.focus, selected: ui.selected, resize });
    return () => {
      observer.disconnect();
      graph.dispose();
      register(null);
    };
    // A world mounts once: the pane gives each mount its own key.
  }, []);
  // The engine owns the markup once it is drawn, so it is never drawn again.
  return React.useMemo(() => <WorldMarkup society={project} focus={focus} previewTitle={previewTitle} stage={stage} />, []);
}
