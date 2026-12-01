import { skins } from "../contract/skins.ts";
import { sceneBranch, sceneLayout, sceneHash, skinOwner, worldBranch, isBuildingSkin, type Society, type Team } from "@noopolis/model";
import type { EngineId, MountSteps, WorldActions, WorldDressing, WorldEngine, WorldInspect, WorldPoint, WorldUi, WorldView } from "../contract/world-engine.ts";
import { finishSteps, inOneStep } from "../contract/steps.ts";
import { cityLayout } from "../shared/layout/city-layout.ts";
import { metropolisLayout } from "../shared/layout/metropolis-layout.ts";
import { dressingOf } from "../contract/dressing.ts";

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
export type MountSceneInSteps = (...args: Parameters<MountScene>) => Generator<void, MountedScene, void>;

type EngineMount = (canvas: HTMLCanvasElement, project: Society, ui: WorldUi, inspect: WorldInspect, actions: WorldActions,
  dressing: WorldDressing) => MountSteps;

function otherMemberships(pane: HTMLElement, project: Society, branch: Society, selected: string | null | undefined,
  go: (id: string, person?: string) => void): void {
  const person = branch.people.find((p) => p.id === selected);
  if (!person) return;
  const localGroups = new Set([branch.id, ...branch.teams.map((g) => g.id)]);
  const groups = new Map<string | null, Team>(project.teams.map((g) => [g.id, g]));
  const seen = new Set<string>();
  let links = pane.querySelector(".city-connections");
  for (const id of person.teamIds) {
    if (localGroups.has(id)) continue;
    let group: Team | undefined = groups.get(id);
    const destination = sceneBranch(project, id);
    const layout = sceneLayout(destination);
    if (layout === "city" || layout === "metropolis") {
      const { places } = layout === "city" ? cityLayout(destination) : metropolisLayout(destination);
      while (group && !places.has(group.id)) group = groups.get(group.parentId);
    }
    if (!group || seen.has(group.id)) continue;
    seen.add(group.id);
    if (!links) {
      links = document.createElement("div");
      links.className = "city-connections";
      links.setAttribute("aria-label", "Other places for " + person.name);
      pane.append(links);
    }
    const button = document.createElement("button");
    const target = group.id;
    button.type = "button";
    button.textContent = group.name;
    button.onclick = () => go(target, person.id);
    links.append(button);
  }
}

// The host mounts whichever engine draws the focused branch's skin and hands it that skin's words.
export function createMountScene(engines: Readonly<Record<EngineId, WorldEngine>>): { mountScene: MountScene; mountSceneInSteps: MountSceneInSteps } {
  const worldRenderer = skins.bind<EngineMount>(Object.fromEntries(Object.entries(engines).map(([id, engine]): [string, EngineMount] =>
    [id, (canvas, project, ui, inspect, actions, dressing) => {
      const target = { canvas, project, ui, inspect, actions, dressing };
      return engine.mountInSteps ? engine.mountInSteps(target) : inOneStep(() => engine.mount(target));
    }])));
  const mountSceneInSteps: MountSceneInSteps = (canvas, project, u, inspect, actions) => mountScene(worldRenderer, canvas, project, u, inspect, actions);
  return { mountScene: (...args) => finishSteps(mountSceneInSteps(...args)), mountSceneInSteps };
}

function* mountScene(worldRenderer: ReturnType<typeof skins.bind<EngineMount>>, canvas: HTMLCanvasElement, project: Society, u: SceneUi,
  inspect: WorldInspect, actions: SceneActions): Generator<void, MountedScene, void> {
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
  const graph = yield* renderer.mount(canvas, branch, u, inspect, scopedActions, dressingOf(renderer));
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
      pane.querySelector(".city-connections")?.remove();
      graph.select?.();
      otherMemberships(pane, project, branch, u.selected, go);
    };
    select();
  }
  actions.visitScene?.(u.focus === project.id ? null : u.focus, sceneHash(project, u.focus), branch === project);
  const mounted: MountedScene = { ...graph, owner: branch.id };
  if (select) mounted.select = select;
  return mounted;
}
