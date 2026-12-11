import type { Society } from "@noopolis/model";
import { drawIcons } from "@noopolis/ui";
import type { Bounds4, Point, SceneCamera } from "../layout/index.ts";
import { cityLabels, citySymbols, type CrownOf } from "./city-labels.ts";
import { cityNameTags } from "./city-name-tags.ts";
import { cityVitalsOverlay } from "./city-vitals.ts";
import type { AgentPoseOf, AgentVitalsOf, CityLabelUi, LabelDistrict, LabelInside, LabelPlace, PositionLabels } from "./city-labels.ts";
import { citySentimentOverlay, type AgentSentimentsOf } from "./city-sentiments.ts";
import { citySpeechOverlay } from "./city-speech.ts";
import { bubblesShown, hasSpeech } from "./city-speech-lines.ts";
import { markTalkers, speakerTone, talkDots } from "./city-talk-marks.ts";
import { iconNode } from "./icon-node.ts";
import { placeLabel, type Occupied } from "./scene-labels.ts";

function span(label: string): HTMLSpanElement {
  const el = document.createElement("span");
  el.textContent = label;
  return el;
}

// The world toolbox: a search bar, the tools for what you are looking at, then the
// changes an author can make to the running world (Intervene), grouped by what they touch.
// Ways of showing the world (street plan, walkways) sit with the camera at the bottom.
export function streetToolbar(pane: HTMLElement, plan: unknown, ui: { cityTab?: string | undefined } = {}): {
  toolbar: HTMLElement; actions: HTMLElement; finderButton: HTMLButtonElement; planToggle: HTMLButtonElement;
} {
  const bar = document.createElement("div");
  bar.className = "city-toolbar";
  const open = ui.cityTab === "act";
  const toolbar = document.createElement("div"), act = document.createElement("div");
  toolbar.className = "city-toolbar-panel";
  toolbar.dataset["cityPanel"] = "explore";
  const finderButton = document.createElement("button");
  finderButton.type = "button";
  finderButton.className = "city-place-locator city-search";
  finderButton.setAttribute("aria-label", "Find a place");
  finderButton.title = "Find a place, person or vehicle";
  finderButton.append(iconNode("search"), span("Search places and people"));
  toolbar.append(finderButton);
  const section = document.createElement("section"), toggle = document.createElement("button");
  section.className = "city-intervene";
  toggle.type = "button";
  toggle.className = "city-intervene-toggle";
  toggle.setAttribute("aria-label", "Intervene");
  toggle.title = "Edit street sections while the simulation runs";
  toggle.setAttribute("aria-expanded", String(open));
  toggle.setAttribute("aria-controls", "city-panel-act");
  toggle.append(iconNode("edit"), span("Edit street"), iconNode("down"));
  act.className = "city-toolbar-panel";
  act.id = "city-panel-act";
  act.dataset["cityPanel"] = "act";
  act.hidden = !open;
  section.append(toggle, act);
  bar.append(toolbar, section);
  toggle.addEventListener("click", () => {
    act.hidden = !act.hidden;
    ui.cityTab = act.hidden ? "explore" : "act";
    toggle.setAttribute("aria-expanded", String(!act.hidden));
  });
  // The pane's stand-in for the toolbox (workbench/world-pane) gives way in the same frame, in the same place.
  pane.querySelector('[data-pending-hud="toolbar"]')?.remove();
  (pane.querySelector<HTMLElement>(".world-hud") || pane).append(bar);
  const planToggle = viewLayerButton(pane, "grid", "Street plan", plan);
  planToggle.dataset["cityPlan"] = "";
  drawIcons(bar);
  return { toolbar, actions: act, finderButton, planToggle };
}

// A toggle in the view controls beside Pan and Orbit: it changes what the render shows.
export function viewLayerButton(pane: HTMLElement, symbol: string, label: string, pressed: unknown, iconOnly = false): HTMLButtonElement {
  const layers = pane.querySelector(".view-layers") || pane;
  const button = document.createElement("button");
  button.type = "button";
  button.setAttribute("aria-pressed", String(!!pressed));
  button.setAttribute("aria-label", label);
  button.title = label;
  button.append(iconNode(symbol));
  if (!iconOnly) button.append(span(label));
  layers.append(button);
  drawIcons(button);
  return button;
}

export function vitalsLayerButton(
  pane: HTMLElement,
  ui: { showVitals?: boolean | undefined },
  redraw: () => void,
): HTMLButtonElement {
  const button = viewLayerButton(pane, "vitals", "Vitals", ui.showVitals);
  button.dataset["vitalsToggle"] = "";
  button.setAttribute("aria-label", "Show agent vitals");
  button.title = "Show overhead energy, hunger, social and mood bars above visible agents";
  button.setAttribute("aria-description", button.title);
  button.onclick = () => {
    ui.showVitals = !ui.showVitals;
    button.setAttribute("aria-pressed", String(ui.showVitals));
    pane.dataset["showVitals"] = String(ui.showVitals);
    redraw();
  };
  return button;
}

export function sentimentLayerButton(
  pane: HTMLElement,
  ui: { showSentiments?: boolean | undefined },
  redraw: () => void,
): HTMLButtonElement {
  const on = ui.showSentiments !== false;
  const button = viewLayerButton(pane, "sentiment", "Sentiment", on, true);
  button.dataset["sentimentToggle"] = "";
  button.setAttribute("aria-label", "Show agent sentiments");
  button.title = "Show floating sentiment speech bubbles above visible agents";
  button.setAttribute("aria-description", button.title);
  button.onclick = () => {
    const next = ui.showSentiments === false;
    ui.showSentiments = next;
    button.setAttribute("aria-pressed", String(next));
    pane.dataset["showSentiments"] = String(next);
    redraw();
  };
  return button;
}

// A settlement of the empire map, as far as the town under the camera is concerned.
interface TownLike { type: string; bounds: Bounds4; anchor: Point }
export function townAt<R extends TownLike>(regions: ReadonlyMap<string, R>, camera: SceneCamera): R | undefined {
  let nearest: R | undefined, distance = Infinity;
  for (const region of regions.values()) {
    if (region.type === "province") continue;
    const span = (region.bounds[1] - region.bounds[0]) * camera.scale;
    if (span < Math.min(185, camera.w * .32)) continue;
    const p = camera.project(region.anchor);
    const d = Math.hypot(p.x - camera.w / 2, p.y - camera.h / 2);
    if (d < distance && d < Math.hypot(camera.w, camera.h) * .55 + span * .55) {
      nearest = region;
      distance = d;
    }
  }
  return nearest;
}

interface WorldRegion extends TownLike { id: string; name: string }
// The fields of a street scene the world labels read.
export interface LabelledScene {
  regions?: ReadonlyMap<string, WorldRegion> | undefined;
  buildings: ReadonlyMap<string, LabelPlace & { cityId?: string | undefined; district: string }>;
  districtFootprints?: ReadonlyMap<string, unknown> | undefined;
  landmarks?: readonly { name: string; at: [number, number, number] }[] | undefined;
  terrainHeight?: ((x: number, z: number) => number) | undefined;
}
export type WorldLabels = (camera: SceneCamera, inside: LabelInside | null | undefined, district: { id: string } | null | undefined,
  away?: ReadonlySet<string> | null, reserved?: readonly Occupied[] | null, vitalsOnly?: boolean) => Occupied[];

// Only labels change with distance. The streets, rooftops and landmarks always occupy the same mesh.
export function streetWorldLabels(layer: HTMLElement, project: Society, ui: CityLabelUi, city: LabelledScene,
  districts: ReadonlyMap<string, LabelDistrict>, agentPose?: AgentPoseOf,
  vitalsOf?: AgentVitalsOf, hoveredId?: () => string | null | undefined,
  sentimentsOf?: AgentSentimentsOf, crownOf?: CrownOf): WorldLabels {
  const cityLayer = document.createElement("div"), mapLayer = document.createElement("div"), namesLayer = document.createElement("div");
  const vitalsLayer = document.createElement("div"), sentimentsLayer = document.createElement("div"), speechLayer = document.createElement("div");
  const talkLayer = document.createElement("div");
  for (const el of [cityLayer, mapLayer]) el.className = "orbit-nodes";
  namesLayer.className = "orbit-nodes city-names-layer";
  vitalsLayer.className = "orbit-nodes city-vitals-layer";
  vitalsLayer.hidden = !ui.showVitals;
  sentimentsLayer.className = "orbit-nodes city-sentiments-layer";
  sentimentsLayer.hidden = ui.showSentiments === false;
  speechLayer.className = "orbit-nodes city-speech-layer";
  speechLayer.hidden = true;
  talkLayer.className = "orbit-nodes city-talk-layer";
  talkLayer.hidden = true;
  layer.replaceChildren(cityLayer, mapLayer, namesLayer, vitalsLayer, sentimentsLayer, speechLayer, talkLayer);
  // Names out of doors follow their bodies every frame; the city's own labels keep their places among them.
  const updateNames = cityNameTags(namesLayer, project, ui, agentPose, crownOf);
  const updateVitals = cityVitalsOverlay(vitalsLayer, project, ui, agentPose, vitalsOf, hoveredId);
  const updateSentiments = citySentimentOverlay(sentimentsLayer, project, ui, agentPose, sentimentsOf);
  const updateSpeech = citySpeechOverlay(speechLayer, project, ui, agentPose);
  const updateDots = talkDots(talkLayer, project, agentPose);
  const tones = new Map<string, string>();
  const toneOf = (id: string): string => tones.get(id) ?? tones.set(id, speakerTone(project, id)).get(id) ?? "";
  const pane = layer.closest<HTMLElement>(".orbit-pane");
  // What agents say goes up first, so the sentiment bubbles keep clear of the lines. While a line is up or waiting, the
  // bubbles follow on their own frames from the last drawn camera, so a still world needs no repaint to pace them.
  let pending = 0, last: [SceneCamera, LabelInside | null | undefined, readonly Occupied[]] | null = null;
  const updateBubbles = (camera: SceneCamera, inside: LabelInside | null | undefined, reserved: readonly Occupied[]): void => {
    last = [camera, inside, reserved];
    const speech = updateSpeech(camera, inside, reserved);
    updateSentiments(camera, inside, speech.occupied, speech.speaking);
    // Who talks now: their names light up and the rest dim; with the chat window open and no bubbles, a speaker with no
    // name showing gets a dot over the head.
    const named = markTalkers([cityLayer, namesLayer], speech.talking, toneOf);
    const chatOpen = !bubblesShown(pane?.dataset["chatOpen"]);
    updateDots(camera, inside, chatOpen ? new Set([...speech.talking].filter((id) => !named.has(id))) : new Set());
    if (!pending && (hasSpeech() || !speechLayer.hidden) && typeof requestAnimationFrame !== "undefined") {
      pending = requestAnimationFrame(() => {
        pending = 0;
        if (last && layer.isConnected) updateBubbles(...last);
      });
    }
  };
  const labels = Array.from(city.regions?.values() || []).map(region => {
    const el = document.createElement("button");
    el.type = "button";
    el.className = "roman-place roman-" + region.type;
    el.dataset["orbitId"] = region.id;
    el.textContent = region.name;
    mapLayer.append(el);
    return { region, el };
  });
  let previous: string | undefined, position: PositionLabels | undefined, lastOccupied: Occupied[] = [];
  return (camera, inside, district, away, reserved, vitalsOnly = false) => {
    const local = city.regions ? townAt(city.regions, camera) : district;
    const key = local?.id || "";
    if (vitalsOnly) {
      updateBubbles(camera, inside, updateVitals(camera, inside, updateNames(camera, lastOccupied)));
      return lastOccupied;
    }
    if (previous !== key || !position) {
      previous = key;
      const sites = [...city.buildings.values()].filter(b => !local || (city.regions ? b.cityId === key : b.district === key));
      position = cityLabels(cityLayer, project, ui, { places: city.buildings, districts, footprints: city.districtFootprints, landmarks: city.landmarks, terrainHeight: city.terrainHeight },
        !city.regions && !local, sites, agentPose, crownOf);
    }
    cityLayer.hidden = !!city.regions && !local && !inside;
    const occupied = cityLayer.hidden ? [...(reserved || [])] : position(camera, camera.w, camera.h, inside, away, reserved);
    for (const { region, el } of labels) {
      const p = camera.project(region.anchor);
      el.hidden = !!inside || local?.id === region.id || p.x < 0 || p.x > camera.w || p.y < 0 || p.y > camera.h;
      if (!el.hidden) {
        el.setAttribute("aria-pressed", String(region.id === ui.selected));
        placeLabel(el, p, camera, occupied, { anchor: 1 });
      }
    }
    lastOccupied = occupied;
    updateBubbles(camera, inside, updateVitals(camera, inside, updateNames(camera, occupied)));
    return occupied;
  };
}

// What a drop on the street can do to the project.
export interface DropActions {
  drop?: ((payload: string, entity: string) => void) | undefined;
  dropPreset(id: string, parent: string | null): void;
  dropAsset(id: string, entity: string): void;
  dropSkin(id: string, group: string): void;
}
// What the pointer is over when something is dropped: the picked id, its building, site and district.
export interface DropTarget {
  hit?: string | null | undefined;
  target?: { id: string; use?: string | undefined } | null | undefined;
  site?: { id: string; district?: string | undefined } | null | undefined;
  district?: { id: string } | null | undefined;
}

export function bindStreetDrop(space: HTMLElement, project: Society,
  city: { buildings: ReadonlyMap<string, { unitSites: readonly { id: string; district?: string | undefined }[] }>; districts: ReadonlyMap<string, unknown> },
  actions: DropActions, classic: boolean, context: (event: DragEvent) => DropTarget, signal: AbortSignal,
  pointing?: (event: DragEvent) => void): void {
  const buildings = city.buildings, districtViews = city.districts;
  space.addEventListener("dragover", event => {
    if (!actions.drop || !event.dataTransfer?.types.includes("application/x-noopolis")) return;
    event.preventDefault();
    // What a drop here lands in, named at the pointer.
    pointing?.(event);
  }, { signal });
  space.addEventListener("drop", event => {
    const payload = event.dataTransfer?.getData("application/x-noopolis");
    if (!actions.drop || !payload) return;
    event.preventDefault();
    const { hit, target, site, district } = context(event);
    const ground = target?.use === "apartments" && hit === target.id ? site : (hit ? buildings.get(hit)?.unitSites[0] : undefined);
    const area = hit?.startsWith("@region/") ? hit.slice(8) : hit;
    const parent = site?.id || (classic ? ground?.district : ground?.id) || (area && districtViews.has(area) && area)
      || district?.id || project.rootGroupId || project.id;
    const group = ground?.id || (project.teams.some(t => t.id === hit) && hit) || parent;
    const entity = hit && project.people.some(p => p.id === hit) ? hit : group;
    if (payload.startsWith("preset:")) actions.dropPreset(payload.slice(7), parent === project.id ? null : parent);
    else if (payload.startsWith("asset:")) actions.dropAsset(payload.slice(6), entity);
    else if (payload.startsWith("skin:")) actions.dropSkin(payload.slice(5), group);
    // A new group dropped on a building of the city's map that no place stands in moves into that building.
    else actions.drop(payload, payload === "new-team" && /^map\/\d+$/.test(hit ?? "") ? hit ?? entity : entity);
  }, { signal });
}

export function renderMembershipLinks(travel: HTMLElement, destinations: readonly { id: string; kind: string; name: string }[],
  person: { id: string; name: string }, pane: HTMLElement): void {
  travel.remove();
  if (!destinations.length) return;
  travel.className = "city-connections";
  travel.setAttribute("aria-label", "Other places for " + person.name);
  travel.replaceChildren(...destinations.map(p => {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset["cityGo"] = p.id;
    button.dataset["cityPerson"] = person.id;
    button.append(iconNode(String(citySymbols[p.kind])), span(p.name), iconNode("right"));
    return button;
  }));
  pane.append(travel);
  drawIcons(travel);
}
