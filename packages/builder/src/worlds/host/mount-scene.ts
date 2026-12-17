import { skins, finishSteps, type Steps, dressingOf } from "../core/index.ts";
import { sceneLayout, sceneHash, skinOwner, worldBranch, isBuildingSkin, type Society } from "@noopolis/model";
import type {
  EngineId, MountSteps, WorldActions, WorldDressing, WorldEngine, WorldInspect, WorldPoint, WorldUi, WorldView,
} from "../core/index.ts";

// The editor state this host reads and writes on top of what every engine sees.
export interface SceneUi extends WorldUi {
  mountedSkin?: string;
  floorEntry?: { id: string; index: number };
}

// The editor callbacks the host itself calls; engines may read more from the same object.
export type SceneActions = WorldActions & {
  visitScene?(place: string | null, hash: string, onlyIfStale?: boolean): void;
  dropPreset?(id: string, parent: string | null, point: WorldPoint | null): void;
};

// What the world pane holds after mounting: the engine's view plus the branch that owns it.
export interface MountedScene extends WorldView { owner: string }

export type MountScene = (canvas: HTMLCanvasElement, project: Society, ui: SceneUi, inspect: WorldInspect, actions: SceneActions) => MountedScene;
// The same mount in steps that may yield to the page between them (see MountSteps).
export type MountSceneInSteps = (...args: [...Parameters<MountScene>, layoutReady?: Promise<void>]) => Steps<MountedScene>;

type EngineMount = (canvas: HTMLCanvasElement, project: Society, ui: WorldUi, inspect: WorldInspect, actions: WorldActions,
  dressing: WorldDressing, layoutReady?: Promise<void>) => MountSteps;

// The host mounts whichever engine draws the focused branch's skin and hands it that skin's words.
export function createMountScene(engines: Readonly<Record<EngineId, WorldEngine>>): { mountScene: MountScene; mountSceneInSteps: MountSceneInSteps } {
  const worldRenderer = skins.bind<EngineMount>(Object.fromEntries(Object.entries(engines).map(([id, engine]): [string, EngineMount] =>
    [id, function* (canvas, project, ui, inspect, actions, dressing, layoutReady) {
      const target = { canvas, project, ui, inspect, actions, dressing };
      if (engine.mountInSteps) return yield* engine.mountInSteps(target, layoutReady);
      if (layoutReady) yield layoutReady;
      return engine.mount(target);
    }])));
  const mountSceneInSteps: MountSceneInSteps = (...args) => mountScene(worldRenderer, ...args);
  return { mountScene: (...args) => finishSteps(mountSceneInSteps(...args)), mountSceneInSteps };
}

function* mountScene(worldRenderer: ReturnType<typeof skins.bind<EngineMount>>, canvas: HTMLCanvasElement, project: Society, u: SceneUi,
  inspect: WorldInspect, actions: SceneActions, layoutReady?: Promise<void>): Steps<MountedScene> {
  const branch = worldBranch(project, u.focus),
    renderer = worldRenderer(branch);
  if (!renderer) throw Error("No world renderer for " + branch.id);
  const skin = renderer.id,
    key = JSON.stringify([project.id, branch.id, skin]);
  if (u.focus !== project.id) u.cityTourSeen = true;
  if (u.mountedSkin && u.mountedSkin !== key)
    Object.assign(u, {
      zoom: 1,
      orbitPan: { x: 0, y: 0 },
      ...renderer.camera(branch),
      cityScope: null,
      cityAnchor: null,
      cityTarget: null,
      cityPlan: false,
      cityFloor: 0,
      cityFloorPlace: null,
      buildingFloor: null,
      buildingRoom: null,
      summitCamera: null,
      orbitPage: 0,
      orbitMembers: false,
    });
  if (u.floorEntry?.id === branch.id && isBuildingSkin(skin)) {
    u.buildingFloor = u.floorEntry.index;
    if (skin === "summit") u.summitCamera = { pending: "@floor/" + u.floorEntry.index };
  }
  delete u.floorEntry;
  u.mountedSkin = key;
  const scopedActions: SceneActions = { ...actions, sameSkin: (id: string) => skinOwner(project, id).id === branch.id };
  const dropPreset = actions.dropPreset;
  if (branch !== project && dropPreset)
    scopedActions.dropPreset = (id, parent, point) => dropPreset(id, parent || branch.id, point);
  const graph = yield* renderer.mount(canvas, branch, u, inspect, scopedActions, dressingOf(renderer), layoutReady);
  const pane = canvas.closest<HTMLElement>(".orbit-pane");
  if (!pane) throw Error("The world canvas needs its pane");
  pane.dataset["skin"] = skin;
  pane.dataset["skinOwner"] = branch.id;
  // The art set the skin dresses with and the skin whose layout it dresses: Roman on a Metropolis layout.
  pane.dataset["artSet"] = renderer.artSet;
  pane.dataset["worldLayout"] = sceneLayout(branch);
  let select: (() => void) | undefined = graph.select;
  if (branch !== project) {
    const group = project.teams.find((t) => t.id === branch.id);
    const parent = project.teams.find((t) => t.id === group?.parentId) || project;
    const back = document.createElement("button");
    back.className = "skin-back";
    back.type = "button";
    back.setAttribute("aria-label", "Back to " + parent.name);
    back.textContent = "‹ " + parent.name;
    pane.closest(".map-panel")?.querySelector(".title-line")?.prepend(back);
    const go = (id: string, person?: string): void => {
      u.focus = id;
      actions.visitScene?.(id === project.id ? null : id, sceneHash(project, id));
      inspect(person || id, false, !!person);
    };
    back.onclick = () => go(parent.id);
    select = () => {
      graph.select?.();
    };
    select();
  }
  actions.visitScene?.(u.focus === project.id ? null : u.focus, sceneHash(project, u.focus), branch === project);
  const mounted: MountedScene = { ...graph, owner: branch.id };
  if (select) mounted.select = select;
  return mounted;
}
