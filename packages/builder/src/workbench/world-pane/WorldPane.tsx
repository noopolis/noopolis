// The world pane: hosts the world engine the manifest picks for the focused branch of the project.
// A new revision, or a focus the mounted skin cannot move to, mounts a fresh pane; otherwise the mounted
// world follows the focus and selection in place.
import * as React from "react";
import { skinOwner, validateSociety, type Society } from "@noopolis/model";
import { layOutWorld } from "../../simulation/live/index.ts";
import { DIRECT_BUILDING_KINDS, placeCityBuilding, type DirectBuildingKind } from "../../simulation/world/index.ts";
import { LOOK_EVENT, OLD_STOPS_EVENT, streetDrawnProject, streetLayoutHeavy, type WorldLinkMarks } from "../../worlds/contract/index.ts";
import { chatPlace, useOpenInterior, loadedWorlds, loadWorlds, placeChoice, runInSlices, tellTour, familyWriter, trackLayer, yieldToPage, type InspectNode, type ProjectView, type Worlds } from "../shared/index.ts";
import { holdShownView, holdView, showHeldView } from "./held-view.ts";
import { pendingGraph, worldGraph, type WorldGraph } from "./world-graph.ts";
import { previewPose, showWorldPreview, type WorldPreview } from "./world-preview.ts";
import { WorldMarkup } from "./WorldMarkup.tsx";
import { WorldToolsDock } from "./WorldToolsDock.tsx";
import { AddSystemHost } from "./AddSystemSheet.tsx";
import { BridgeHost } from "./BridgePanel.tsx";
import { LinkSheetHost } from "./LinkSheet.tsx";
import { StartOfferCard } from "./StartOfferCard.tsx";
import { useDockClearance } from "./dock-clearance.ts";
import { useFirstViewLoading } from "./first-view-loading.ts";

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
  // Places the world frames together while its camera is still the opening one (Split frames the graph's overview).
  frame?: readonly string[] | undefined;
  onMount(mount: WorldMount | null): void;
}

interface Mounted extends WorldMount {
  generation: number; revision: number; focus: string; selected: string | null | undefined; resize(): void;
  // Keeps its picture for the world that replaces it.
  hold?(): void;
}

export function WorldPane(input: WorldPaneProps): React.JSX.Element {
  // A real-map world draws its districts on the city's map in the city's looks, whatever an older save or an added
  // Library society (Berlin inside Amsterdam) gave them. Edits change the project in place, so each revision looks again.
  const drawn = React.useMemo(() => streetDrawnProject(input.project), [input.project, input.revision]);
  const props = { ...input, project: drawn };
  const { project, ui, revision, keepWorld } = props;
  const [oldStopsRev, setOldStopsRev] = React.useState(0);
  React.useEffect(() => {
    const onChange = (event: Event): void => {
      const id = (event as CustomEvent<{ projectId?: string }>).detail?.projectId;
      if (!id || id === project.id) setOldStopsRev((n) => n + 1);
    };
    window.addEventListener(OLD_STOPS_EVENT, onChange);
    return () => window.removeEventListener(OLD_STOPS_EVENT, onChange);
  }, [project.id]);
  const effectiveRev = revision * 1024 + oldStopsRev;
  const current = React.useRef<Mounted | null>(null), heldFor = React.useRef(-1);
  const onMount = React.useRef(props.onMount);
  onMount.current = props.onMount;
  const m = current.current;
  const owner = skinOwner(project, ui.focus).id;
  const canFocus = !!m && m.graph.canFocus && m.graph.owner === owner;
  const keep = !!m && m.revision === effectiveRev && (m.focus === ui.focus || keepWorld || canFocus);
  const generation = (m?.generation ?? 0) + (keep || !m ? 0 : 1);
  // Copied while the old world is still on the page, before the new mount replaces it.
  if (m && !keep && m.generation !== heldFor.current) {
    heldFor.current = m.generation;
    m.hold?.();
  }
  // A focus that leaves the mounted skin tells the next world which branch it came from.
  const previousOwner = m && !keep && m.revision === revision && m.focus !== ui.focus && m.graph.owner !== owner ? m.graph.owner : null;
  // A group choosing its building on the map makes the world a chooser, in this mount and every one after it.
  const choice = React.useRef(placeChoice(ui));
  choice.current = placeChoice(ui);
  // Frames the places once a mount, and only on the camera the world opened with: a view someone moved stays put.
  const framing = React.useRef({ ids: props.frame, done: -1 });
  framing.current.ids = props.frame;
  const frameOnce = React.useCallback((mount: Mounted | null, view: ProjectView) => {
    const { ids, done } = framing.current, camera = view as ProjectView & { zoom?: number; cityAnchor?: unknown; cityOpeningZoom?: number };
    if (!mount || !ids?.length || done === mount.generation) return;
    if ((camera.zoom ?? 1) !== (camera.cityOpeningZoom ?? 1) || camera.cityAnchor || mount.graph.frame(ids, coverOf(mount.liveMount))) framing.current.done = mount.generation;
  }, []);
  const view = React.useRef(ui);
  view.current = ui;
  // The open link's marks over the map, kept for every mount until the Linked simulations sheet takes them away.
  const marks = React.useRef<WorldLinkMarks | null>(null);
  const showMarks = React.useCallback((next: WorldLinkMarks | null) => {
    marks.current = next;
    current.current?.graph.linkMarks(next);
  }, []);
  const register = React.useCallback((mount: Mounted | null) => {
    current.current = mount;
    mount?.graph.choosePlace(choice.current);
    mount?.graph.linkMarks(marks.current);
    frameOnce(mount, view.current);
    onMount.current(mount);
  }, [frameOnce]);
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
    mounted.graph.choosePlace(choice.current);
    frameOnce(mounted, ui);
  });
  return <>
    <WorldMount key={generation} {...props} revision={effectiveRev} generation={generation} previousOwner={previousOwner} register={register}
      current={() => current.current} />
    {!props.previewTitle && <WorldToolsDock project={project} ui={ui} />}
    {!props.previewTitle && <AddSystemHost project={project} />}
    {!props.previewTitle && <LinkSheetHost project={project} onMarks={showMarks} />}
    {!props.previewTitle && <BridgeHost project={project} />}
    {!props.previewTitle && <StartOfferCard key={project.id} project={project} ui={ui} />}
  </>;
}

interface WorldMountProps extends WorldPaneProps {
  generation: number;
  previousOwner: string | null;
  register(mount: Mounted | null): void;
  // The mount the pane holds now, whose focus and selection the pane keeps current.
  current(): Mounted | null;
}

// The world's Chat control names the place it opens (the chosen group, else the open place) and shows whether its chat
// window is open; the pane carries the open window's group (`data-chat-open`), which the speech layer reads each frame
// to hold the bubbles and mark who speaks instead.
function useChatControl(stage: React.RefObject<HTMLDivElement | null>, project: Society, ui: ProjectView): void {
  const place = chatPlace(project, ui.selected, useOpenInterior(), ui.focus);
  React.useEffect(() => {
    const root = stage.current;
    const pane = root?.querySelector<HTMLElement>(".orbit-pane");
    if (pane) pane.dataset["chatOpen"] = ui.chatOpen ?? "";
    const button = root?.querySelector<HTMLButtonElement>(".world-hud-chat-btn");
    if (!button) return;
    button.hidden = !place;
    if (!place) return;
    const open = ui.chatOpen === place.id;
    button.dataset["id"] = place.id;
    button.setAttribute("aria-pressed", String(open));
    button.title = (open ? "Close the chat of " : "Read everything said in ") + place.name;
  }, [stage, place, ui.chatOpen]);
}

function WorldMount({ project, ui, revision, inspect, actions, previewTitle, generation, previousOwner, register, current }: WorldMountProps): React.JSX.Element {
  const [focus] = React.useState(ui.focus);
  const stage = React.useRef<HTMLDivElement | null>(null);
  React.useLayoutEffect(() => {
    const panel = stage.current?.closest<HTMLElement>(".map-panel");
    const canvas = panel?.querySelector<HTMLCanvasElement>("#orbit"), surface = panel?.querySelector<HTMLElement>(".orbit-space");
    const pane = panel?.querySelector<HTMLElement>(".orbit-pane");
    if (!panel || !canvas || !surface || !pane) return;
    const liveMount = panel.querySelector<HTMLElement>(".live-mount");
    let graph: WorldGraph | null = null, observer: ResizeObserver | null = null, preview: WorldPreview | null = null, open = true;
    let finish = (): void => {}, shownQuality = (): void => {}, shownLook = (): void => {};
    const layer = (name: string): void => { pane.dataset["worldLayer"] = name; };
    // The last world's picture, kept over this one until it draws.
    const release = showHeldView(surface, project.id);
    type Scene = ReturnType<Worlds["mountScene"]>;
    // The city tour tells its chapters on the chat model set up in Settings > Providers.
    const sceneActions = { ...actions, previousOwner, tell: tellTour, writer: familyWriter };
    function mount(worlds: Worlds, scene?: Scene): void {
      if (!open || !panel || !surface || !canvas) return void scene?.dispose();
      worlds.drawRobotAvatars(panel);
      const mounted = worldGraph(scene ?? worlds.mountScene(canvas, project, ui, inspect, sceneActions));
      graph = mounted;
      if (pane) preview?.engineDrawn(pane);
      preview?.dispose();
      layer("meshes");
      const openingPicture = surface.querySelector<HTMLElement>(".opening-world-cover");
      if (openingPicture) {
        openingPicture.dataset["worldReady"] = "";
        const transitions = openingPicture.getAnimations();
        if (transitions.length) void Promise.allSettled(transitions.map(({ finished }) => finished)).then(() => openingPicture.remove());
        else openingPicture.remove();
      }
      const tiered = pane;
      shownQuality = () => { if (tiered) tiered.dataset["quality"] = worlds.displayQuality().tier; };
      shownLook = () => { if (tiered) tiered.dataset["look"] = worlds.displayLook(); };
      shownQuality();
      shownLook();
      window.addEventListener("noopolis-quality", shownQuality);
      window.addEventListener(LOOK_EVENT, shownLook);
      let width = surface.clientWidth, height = surface.clientHeight;
      function resize(): void {
        if (!panel || !surface || panel.hidden || !panel.isConnected || (width === surface.clientWidth && height === surface.clientHeight)) return;
        width = surface.clientWidth;
        height = surface.clientHeight;
        mounted.resize();
      }
      observer = new ResizeObserver(resize);
      observer.observe(surface);
      // A mount that waited for the engines keeps the focus and selection the pane gave its placeholder since.
      const before = waiting ? current() : null;
      release();
      register({ graph: mounted, liveMount, generation, revision, focus: before?.focus ?? ui.focus,
        selected: before ? before.selected : ui.selected, resize, hold: () => holdView(canvas, () => mounted.draw(), project.id) });
    }
    const loaded = loadedWorlds();
    // A real-map world (Amsterdam) also waits for its map, a chunk of its own, and its layout, which a worker works out.
    const ready = loaded?.streetDataReady(project) && !streetLayoutHeavy(project) ? loaded : null;
    const waiting = !ready;
    if (ready) mount(ready);
    else {
      // The chrome and the live dock are up already; the world arrives in layers behind them.
      register({ graph: pendingGraph(skinOwner(project, ui.focus).id), liveMount, generation, revision, focus: ui.focus,
        selected: ui.selected, resize: () => {}, hold: holdShownView });
      layer("loading");
      const laidOut = trackLayer("layout"), drawn = trackLayer("world");
      // The preview frames the whole world; a world opening on a building or district waits for the engine instead.
      const whole = ui.focus === project.id || ui.focus === project.rootGroupId;
      preview = showWorldPreview(surface, project, whole ? previewPose(ui, project) : null, () => {
        laidOut();
        if (!graph) layer("layout");
      });
      // The engine mounts in slices that yield to the page; its first frame draws in the last one.
      // In a task of its own: starting the worker copies its few megabytes of code into a blob.
      let layoutFailed = false;
      const prioritizeGround = ui.prioritizeGround;
      const laying = yieldToPage().then(() => layOutWorld(project, undefined, prioritizeGround)).then(laidOut, () => { layoutFailed = true; });
      loadWorlds().then(async (worlds) => {
        const scene = await runInSlices(worlds.mountSceneInSteps(canvas, project, ui, inspect, sceneActions, laying), () => open && !layoutFailed);
        if (scene) mount(worlds, scene);
        drawn();
      }, drawn);
      finish = () => { laidOut(); drawn(); };
    }
    return () => {
      open = false;
      finish();
      window.removeEventListener("noopolis-quality", shownQuality);
      window.removeEventListener(LOOK_EVENT, shownLook);
      observer?.disconnect();
      preview?.dispose();
      graph?.dispose();
      release();
      register(null);
    };
    // A world mounts once: the pane gives each mount its own key.
  }, []);
  const wasEditing = React.useRef(!!ui.worldBuilderOpen);
  React.useLayoutEffect(() => {
    const hud = stage.current?.querySelector<HTMLElement>(".world-hud");
    if (!hud) return;
    const editing = !!ui.worldBuilderOpen;
    hud.dataset["worldMode"] = editing ? "edit" : "live";
    if (editing) {
      hud.dataset["phoneExpanded"] = "true";
      hud.querySelector<HTMLButtonElement>(".v33-hud-expand")?.setAttribute("aria-expanded", "true");
    } else if (wasEditing.current) {
      delete hud.dataset["phoneExpanded"];
      hud.querySelector<HTMLButtonElement>(".v33-hud-expand")?.setAttribute("aria-expanded", "false");
    }
    wasEditing.current = editing;
    const liveBtn = hud.querySelector<HTMLButtonElement>('[data-action="world-mode"][data-id="live"]');
    const editBtn = hud.querySelector<HTMLButtonElement>('[data-action="world-mode"][data-id="edit"]');
    if (liveBtn) liveBtn.setAttribute("aria-pressed", String(!editing));
    if (editBtn) editBtn.setAttribute("aria-pressed", String(editing));
  }, [ui.worldBuilderOpen]);
  useDockClearance(stage, !!ui.shelf);
  useFirstViewLoading(stage);
  useChatControl(stage, project, ui);
  const latest = React.useRef({ project, focus: ui.focus, actions });
  latest.current = { project, focus: ui.focus, actions };
  React.useEffect(() => {
    const hud = stage.current?.querySelector<HTMLElement>(".world-hud");
    if (!hud) return;
    const isPlaceKind = (value: string | undefined): value is DirectBuildingKind =>
      !!value && (DIRECT_BUILDING_KINDS as readonly string[]).includes(value);
    const onClick = (event: MouseEvent): void => {
      const target = event.target instanceof Element ? event.target : null;
      const expandBtn = target?.closest<HTMLButtonElement>(".v33-hud-expand");
      if (expandBtn) {
        const next = hud.dataset["phoneExpanded"] !== "true";
        if (next) hud.dataset["phoneExpanded"] = "true";
        else delete hud.dataset["phoneExpanded"];
        expandBtn.setAttribute("aria-expanded", String(next));
        return;
      }
      const placeBtn = target?.closest<HTMLButtonElement>("[data-place-building]");
      const kind = placeBtn?.dataset["placeBuilding"];
      if (!isPlaceKind(kind)) return;
      const { project: currentProject, focus: currentFocus, actions: currentActions } = latest.current;
      const toolActions = currentActions as { persist?: (markDirty?: boolean, draft?: Society) => void; toast?: (msg: string) => void };
      if (typeof toolActions.persist !== "function") return;
      const placed = placeCityBuilding(currentProject, kind, currentFocus);
      validateSociety(placed.project);
      toolActions.persist(true, placed.project);
      toolActions.toast?.(`Placed ${placed.placedName} in ${placed.districtName}`);
    };
    hud.addEventListener("click", onClick);
    return () => hud.removeEventListener("click", onClick);
  }, []);
  // The engine owns the markup once it is drawn, so it is never drawn again.
  return React.useMemo(() => <WorldMarkup society={project} focus={focus} previewTitle={previewTitle} worldBuilderOpen={ui.worldBuilderOpen} stage={stage} />, []);
}

// What covers the world pane, in pixels from its top and bottom: the World tools over it, then the playback bar, the
// map credit or the graph pane (a phone's Split stacks the graph over the world).
function coverOf(inside: HTMLElement | null): { top: number; bottom: number } {
  const pane = inside?.closest("[data-pane]");
  if (!pane) return { top: 0, bottom: 0 };
  const world = pane.getBoundingClientRect(), box = (selector: string) => pane.parentElement?.querySelector(selector)?.getBoundingClientRect();
  const tools = box(".v33-tools-host"), strip = box('[data-pane="world"] .live-strip'), graph = box('[data-pane="canvas"]');
  const below = [strip, box('[data-pane="world"] .map-dock'), graph && graph.left < world.right - 1 && graph.top > world.top ? graph : undefined]
    .map((r) => (r && r.height ? Math.max(0, world.bottom - r.top) : 0));
  return { top: tools && tools.height ? Math.max(0, tools.bottom - world.top) : 0, bottom: Math.max(0, ...below) };
}
