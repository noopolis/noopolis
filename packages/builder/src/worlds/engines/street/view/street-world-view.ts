import { cityHome, dressedArchitecture, romanEmpireHome, sceneLayout } from "@noopolis/model";
import type { MountSteps, WorldMount, WorldPoint, WorldView } from "../../../contract/world-engine.ts";
import { word } from "../../../contract/dressing.ts";
import { cameraKey, sceneCamera as cityCamera, type Point, type SceneCamera } from "../../../shared/layout/scene-camera.ts";
import type { Bounds4 } from "../../../shared/layout/indoor-walk.ts";
import { cameraFlight, framingPose } from "../../../shared/view/camera-flight.ts";
import { bindOrbitInput } from "../../../shared/view/orbit-input.ts";
import { zoomAt } from "../../../shared/three/city-cutaway.ts";
import { placeBounds } from "../../../shared/layout/city-floors.ts";
import { metropolisFloor } from "../../../shared/layout/metropolis-layout.ts";
import { streetNavigation, type NavigatedDistrict, type NavRoom } from "../../../shared/layout/street-site-navigation.ts";
import { placeAt } from "../../../shared/view/scene-picking.ts";
import { scenePainterInSteps } from "../../../shared/view/scene-painter.ts";
import { roomLocator } from "../../../shared/view/street-rooms.ts";
import { bindStreetDrop, streetToolbar, streetWorldLabels } from "../../../shared/view/street-world-navigation.ts";
import { count } from "../../../../ui/index.ts";
import type { StreetBuilding, StreetDistrict, StreetSite } from "../layout/street-scene.ts";
import { drawnStreetModel } from "../three/street-drawing.ts";
import { cityFloorView, type StreetOverlay } from "./city-floor-view.ts";
import { cityTour, type CityTour } from "./city-tour.ts";
import { createStreetPlaceFinder } from "./street-place-finder.ts";
import { streetFollow } from "./street-follow.ts";
import { pivotStreet, pivotStreetCenter } from "./street-pivot.ts";
import { streetPlaybackView } from "./street-playback-view.ts";
import { describeScope, renderBreadcrumb } from "./street-scope-view.ts";
import { frameStreetLandmark, visitFoundPlace } from "./street-station-view.ts";
import { streetTooltip } from "./street-tooltip.ts";
import { actorId, actorPose, floorCamera, labelInside, required, roomFocus, trackedVehicles } from "./street-view-adapters.ts";
import type { ActorPose, FollowEntry, Landmark, StreetActions, StreetUi } from "./street-view-types.ts";
import { renderRatio } from "../../../shared/three/quality.ts";
import { mountMapCredit } from "./map-credit.ts";

const still = { x: 0, y: 0 };

// In steps: the drawn scene, the WebGL context and its buffer, then the controls with the first frame (nothing shows before it).
export function* streetWorldSteps({ canvas, project, ui: world, inspect, actions: shared, dressing }: WorldMount): MountSteps {
  const ui = world as StreetUi, actions = shared as StreetActions; // open records: this engine reads the fields it keeps in them
  const skin = sceneLayout(project);
  const art = dressedArchitecture(project, dressing.artSet) ?? (dressing.artSet !== "modern" && dressing.artSet !== "roman" ? dressing.artSet : undefined);
  const build = drawnStreetModel(skin, dressing, art);
  if (!build) throw new Error("No street scene for " + skin);
  const city = build(project);
  const space = required(canvas.parentElement, "map space"), pane = required(space.parentElement, "pane"), stage = required(pane.parentElement, "stage");
  yield;
  const painter = yield* scenePainterInSteps(canvas, () => [space.clientWidth, space.clientHeight, renderRatio()], city.mesh);
  const { buildings, places, memberships, mesh } = city;
  const classic = skin === "city", home = city.regions ? romanEmpireHome : cityHome;
  const { districts: districtViews, parents, resolve } = streetNavigation(city, project);
  const layer = required(space.querySelector<HTMLElement>(".orbit-nodes"), "label layer"), tools = required(stage.querySelector<HTMLElement>(".orbit-tools"), "camera tools");
  const heading = required(pane.closest(".map-panel")?.querySelector<HTMLElement>(".canvas-heading"), "heading"),
    subtitle = heading.closest("header")?.querySelector("p") ?? null;
  const badge = required(stage.querySelector("[data-zoom]"), "zoom badge"), breadcrumb = required(pane.querySelector<HTMLElement>(".orbit-path"), "breadcrumb");
  pane.classList.add("city-pane", "street-pane");
  pane.dataset["frameHeight"] = String(city.height); // the layout preview frames by it on the next visit
  if (city.regions) pane.classList.add("roman-empire-pane");
  const agentPose = (id: string): ActorPose | undefined => actorPose(live.agentPose(id));
  const trackingPose = (entry: FollowEntry): ActorPose | undefined => actorPose(live.trackingPose(entry));
  const positionLabels = streetWorldLabels(layer, project, ui, city, districtViews, agentPose, () => live.vitals, () => live.hoveredAgent);
  const { toolbar, finderButton, planToggle } = streetToolbar(pane, ui.cityPlan, ui);
  const abort = new AbortController(), { signal } = abort;
  mountMapCredit(space, city.attribution, signal);
  const showRooms = roomLocator(toolbar, ui, go, signal);
  const flight = cameraFlight(signal);
  const inspectDriver = (id: string): void => inspect(id, true, true, true);
  const live = streetPlaybackView(canvas, city, project, resolve, painter, toolbar, ui, draw, inspectDriver);
  const follow = streetFollow(pane, finderButton, project, ui, { trackingPose }, { signal, dressing, cancel: flight.cancel, inspect: inspectDriver,
    begin: () => { tour?.stop(); flight.cancel(); tip.hide(); setScope(project.id); },
    start: mark => frameStreetLandmark(mark, city, space, ui, camera, flight, draw) });
  const finder = createStreetPlaceFinder({pane, button:finderButton, city, project, dressing, getAgentPosition:agentPose, getVehicles:() => trackedVehicles(live.vehicles()),
    getVehiclePosition:id => actorPose(live.vehicles().get(id)),
    onOpen:() => { tour?.stop(); flight.cancel(); tip.hide(); },
    onFollow(entry) { if (entry.type === "agent") inspect(entry.id, false, false, true); follow.follow(entry); },
    onChoose(entry) {
      follow.stop();
      if (entry.type === "vehicle") {
        const pose = trackingPose(entry);
        if (pose?.at) showLandmark({ ...entry, at: pose.at });
      } else visitFoundPlace(entry, city, { open, go, inspect, showLandmark, agentPose });
      follow.select(entry);
    }});
  const floors = cityFloorView(space, ui, mesh, draw, signal, visitUnit);
  let camera: SceneCamera | undefined, worldFit = 1, overlay: StreetOverlay | null | undefined, target: StreetBuilding | undefined;
  let site: StreetSite | undefined, district: NavigatedDistrict<StreetDistrict> | null | undefined, room: NavRoom | undefined;
  let tour: CityTour | null | undefined, tourEvents: AbortController | undefined, reframing = false;
  const tip = streetTooltip(space, signal, project, live.vehicleAt, (x, y) => {
    if (live.editingStreet || live.districtAt(x, y)) return "";
    const id = !target && camera ? placeAt(mesh, camera, x, y, overlay) : null, stop = id ? city.transit?.stations.get(id) : undefined;
    if (stop) return stop.name;
    const b = id ? buildings.get(id) : undefined;
    return b ? b.name + " · " + (b.unitSites.length > 1 ? count(b.unitSites.length, "household") : count(b.members.length, "agent")) : "";
  }, dressing);
  live.onPaint(tip.refresh);
  signal.addEventListener("abort", () => tourEvents?.abort(), { once: true });
  // The home view frames the neighborhoods; a transit hub widens the ground beyond them.
  const homeBounds: Bounds4 = city.frame || city.bounds;
  let scopeBounds: Bounds4 = homeBounds, scopeHeight = city.height, destinations: StreetSite[] = [], landmark: Landmark | undefined;
  const localPoint = (event: MouseEvent): WorldPoint => {
    const rect = space.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  let lastSelection: string | null | undefined;
  function updateSelection(): void {
    const person = project.people.find(p => p.id === ui.selected);
    if (lastSelection !== ui.selected) {
      lastSelection = ui.selected;
      follow.select(person && { id: person.id, name: person.name, type: "agent" });
    }
    destinations = (person ? memberships.get(person.id) || [] : []).filter(p => p !== site);
  }

  function setScope(id: string, building?: StreetBuilding | null, mark?: Landmark): void {
    landmark = mark;
    ({ site, district, room } = resolve(id, ui.buildingRoom ?? undefined));
    target = building || site?.building;
    showRooms(target, room);
    ui.buildingRoom = room?.key || null;
    ui.cityScope = room?.groupId || site?.id || district?.id || project.id;
    ui.cityTarget = target?.id || null;
    pane.dataset["cityScope"] = ui.cityScope;
    if (mark) pane.dataset["cityLandmark"] = mark.id;
    else delete pane.dataset["cityLandmark"];
    const area = district;
    scopeBounds = (room && target && roomFocus(target, room)) || (target ? placeBounds(target) : area?.bounds || homeBounds);
    scopeHeight = target ? target.shell.base + target.shell.height + 1.8 : city.height;
    const districtBuildings = [...buildings.values()].filter(p => !area || parents(p.district).some(d => d.id === area.id));
    const text = describeScope({ mark, room, site, target, district, projectName: project.name, districtBuildings, classic,
      districtWord: word(dressing, "district", "neighborhood") });
    heading.textContent = text.name;
    if (subtitle) subtitle.textContent = text.subtitle;
    space.setAttribute("aria-label", text.label);
    breadcrumb.hidden = !target && !district && !mark;
    renderBreadcrumb(breadcrumb, [{ id: project.id, name: project.name },
      ...(district ? parents(district.id).filter(d => target || d.id !== district?.id) : []),
      ...(room && site ? [site] : [])], text.name);
    const planLabel = target && target.kind !== "park" ? "Floor plan" : "Street plan";
    if (planToggle.lastChild) planToggle.lastChild.textContent = planLabel;
    planToggle.setAttribute("aria-label", planLabel);
    planToggle.title = "Show the " + planLabel.toLowerCase() + " from above";
    updateSelection();
    tourEvents?.abort();
    tour = null;
    delete pane.dataset["tour"];
    if (classic && !target && !mark && !follow.active) {
      tourEvents = new AbortController();
      tour = cityTour({ pane, toolbar, state: ui, bounds: scopeBounds, places: districtBuildings.filter(b => b.kind !== "park"),
        camera: () => camera, draw, signal: tourEvents.signal, autoplay: !district && !ui.shelf && ui.focus === project.id });
    }
  }

  function visitUnit(building: StreetBuilding, index: number): void {
    if (building !== target) return;
    const unit = building.use === "apartments" ? building.unitSites[index] : site;
    if (!unit || (site === unit && (!room || room.floor === index))) return;
    const leavingRoom = !!room;
    ui.focus = unit.id;
    setScope(unit.id);
    if (leavingRoom && camera) {
      const next = makeCamera({ ...ui, zoom: 1, orbitPan: { ...still } }, scopeBounds, scopeHeight);
      framingPose(ui, camera, next, next.fit)(0);
    }
    actions.visitScene?.(unit.id, skin);
    const member = unit.members.some(person => person.id === ui.selected);
    inspect(member && ui.selected ? ui.selected : unit.id, false, !!ui.inspectorOpen, true);
  }
  function floorIndex(building: StreetBuilding | null | undefined = target): number {
    return building && ui.cityFloorPlace === building.id
      ? Math.max(0, Math.min(ui.cityFloor || 0, building.plan.floors.length - 1))
      : 0;
  }
  function makeCamera(state: StreetUi, bounds: Bounds4, height: number, anchor: Point | null | undefined = state.cityAnchor): SceneCamera {
    const w = space.clientWidth, h = space.clientHeight;
    if (!target) return cityCamera(bounds, height, state, w, h, state.cityPlan, anchor);
    return floorCamera(target, state === ui ? floors.cameraFloor(target, floorIndex()) : floorIndex(), bounds, height, state, w, h, anchor);
  }

  function draw(): void {
    const w = space.clientWidth, h = space.clientHeight;
    if (reframing || !w || !h) return;
    const ratio = renderRatio();
    const width = Math.round(w * ratio), height = Math.round(h * ratio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const pointed = ui.cityTarget ? buildings.get(ui.cityTarget) : undefined;
    floors.cameraFloor(pointed, floorIndex(pointed));
    const view = makeCamera(ui, scopeBounds, scopeHeight);
    camera = view;
    pane.dataset["camera"] = cameraKey(view); // the projection, as the layout preview stamped it (contract/preview.ts)
    worldFit = scopeBounds === homeBounds && !target ? view.fit
      : cityCamera(homeBounds, city.height, ui, w, h, ui.cityPlan).fit;
    const distance = (b: StreetBuilding): number => {
      const p = view.project([b.x, b.shell.base, b.z]);
      return Math.hypot(p.x - w / 2, p.y - h / 2);
    };
    const previous = overlay?.id ? buildings.get(overlay.id) : undefined;
    let near: StreetBuilding | null | undefined = pointed || target || previous;
    if (flight.active && previous && near && distance(previous) + 8 < distance(near)) near = previous;
    if (!near || distance(near) > Math.hypot(w, h) * .55)
      near = [...buildings.values()].reduce<StreetBuilding | null>((best, b) => !best || distance(b) < distance(best) ? b : best, null);
    if (near && distance(near) > Math.hypot(w, h) * .64) near = null;
    if (follow.active) near = pointed;
    if (landmark) {
      const p = view.project(landmark.walk || landmark.at);
      if (flight.active || (Math.abs(p.x-w/2) < w*.4 && Math.abs(p.y-h/2) < h*.4)) near = null;
      else setScope(project.id);
    }
    const street = near && districtViews.get(near.district);
    const streetScale = street ? cityCamera(street.bounds, city.height, ui, w, h, ui.cityPlan).fit : 0;
    const leaving = flight.active && near === previous && near !== pointed && overlay?.amount ? overlay : null;
    overlay = floors.drawFloor(near, leaving ? leaving.inside.index : floorIndex(near), view, streetScale, follow.active && !!pointed);
    const inside = overlay && overlay.amount > .72 ? overlay.inside : null;
    if (pane.dataset["cutaway"] !== (overlay?.id || "")) pane.dataset["cutaway"] = overlay?.id || "";
    if (pane.dataset["cutDepth"] !== String(overlay?.amount || 0)) pane.dataset["cutDepth"] = String(overlay?.amount || 0);
    live.draw(view, ratio, overlay ?? undefined, (reserved, vitalsOnly) => {
      const occupied = positionLabels(view, labelInside(inside), district, overlay?.hidden, reserved, vitalsOnly);
      if (!vitalsOnly) floors.landings(view, [overlay?.stairs], occupied);
    }, !!target || !!landmark || follow.active);
    const zoomText = Math.round(view.scale / worldFit * 100) + "%";
    if (badge.textContent !== zoomText) badge.textContent = zoomText;
    tour?.ready();
  }

  function showLandmark(mark: Landmark): boolean {
    tour?.stop(); flight.cancel(); tip.hide(); setScope(project.id, null, mark);
    frameStreetLandmark(mark,city,space,ui,camera,flight,draw);
    return true;
  }
  function go(id: string, personId?: string | null, building?: StreetBuilding | null, notify = true): boolean {
    follow.stop();
    tour?.stop();
    const stop = city.transit?.stations.get(id);
    if (stop && camera) return showLandmark(stop);
    const { site: destination, district: area, room: nextRoom } = resolve(id, ui.buildingRoom ?? undefined);
    if (!camera || (!building && !destination && !area && id !== project.id)) return false;
    const next = building || destination?.building;
    const from = camera;
    const before = space.getBoundingClientRect();
    const focusOnMap = space.contains(document.activeElement);
    flight.cancel();
    tip.hide();
    ui.cityPlan = false;
    planToggle.setAttribute("aria-pressed", "false");
    tools.hidden = false;
    syncTools();
    const level = nextRoom?.floor ?? (next && overlay?.id === next.id && overlay.amount > .72 && !personId && next.unitSites.length === 1
      ? floorIndex(next) : destination ? metropolisFloor(destination, personId) : 0);
    const park = next?.kind === "park";
    const local = park || !!building || actions.sameSkin(id);
    function enter(): void {
      ui.focus = park ? area?.id || project.id : id;
      if (park) return;
      if (!local && next?.childSkin) ui.floorEntry = { id, index: level };
      if (local) actions.visitScene?.(id === project.id ? null : id, skin);
      if (notify) inspect(personId || id, false, !!next && !building, local);
    }
    // Inspector and breadcrumb layout can resize the canvas before the first flight frame.
    reframing = true;
    try {
      if (local) {
        ui.cityAnchor = null;
        if (next) Object.assign(ui, { cityFloorPlace: next.id, cityFloor: level });
        setScope(id, building);
        enter();
      } else inspect(personId || id, false, true, true);
    } finally {
      reframing = false;
    }
    const after = space.getBoundingClientRect();
    const state: StreetUi = { ...ui, zoom: 1, orbitPan: { ...still }, cityAnchor: null };
    let end: SceneCamera, fit: number | undefined;
    if (local) end = makeCamera(state, scopeBounds, scopeHeight);
    else {
      const focusBounds = next ? placeBounds(next) : districtViews.get(id)?.bounds || homeBounds;
      const focusHeight = next ? next.shell.base + next.shell.height : city.height;
      end = cityCamera(focusBounds, focusHeight, state, from.w, from.h);
      ui.cityAnchor = [...end.center];
      fit = cityCamera(scopeBounds, scopeHeight, state, from.w, from.h).fit;
    }
    const pose = framingPose(ui, from, end, fit || end.fit, before.left - after.left, before.top - after.top);
    flight.start(t => { pose(t); draw(); }, local ? undefined : enter);
    if (focusOnMap && document.activeElement === document.body) space.focus({ preventScroll: true });
    return true;
  }

  function open(id: string, roomKey?: string): void {
    if (follow.active) {
      if (id.startsWith("@region/")) id = id.slice(8);
      if (project.people.some(p => p.id === id)) return inspect(id, true, true, true);
      const building = buildings.get(id);
      const unit = building && !places.has(id) ? (building.unitSites[floorIndex(building)] || building.unitSites[0]) : undefined;
      return inspect(unit?.id || id, false, true, true);
    }
    if (floors.open(id)) return;
    if (roomKey) ui.buildingRoom = roomKey;
    if (id.startsWith("@region/")) id = id.slice(8);
    if (project.people.some(p => p.id === id)) return inspect(id, true);
    const building = buildings.get(id);
    if (building && !places.has(id)) {
      const unit = building.unitSites[floorIndex(building)] || building.unitSites[0];
      if (unit) go(unit.id);
      else go(project.id, null, building);
    } else go(id);
  }
  function up(): boolean {
    if (landmark) return go(project.id);
    if (!target && !district) return false;
    return go(room && site ? site.id : target ? district?.id || project.id : district?.parent || project.id);
  }
  function fit(): void {
    follow.stop(); tour?.stop();
    if (landmark) setScope(project.id);
    if (target || district) go(project.id);
    else {
      flight.cancel();
      Object.assign(ui, home, { cityAnchor: null, cityTarget: null, zoom: 1, orbitPan: { ...still } });
      draw();
    }
  }
  function zoom(delta: number, pivot?: WorldPoint, id?: string): void {
    tour?.stop();
    if (!camera) return;
    flight.cancel();
    const at = !follow.active && pivot || { x: camera.w / 2, y: camera.h / 2 };
    const hit = !follow.active && delta > 0 && (id || live.districtAt(at.x, at.y) || placeAt(mesh, camera, at.x, at.y, overlay));
    const building = hit ? buildings.get(hit) || places.get(hit)?.building : undefined;
    if (delta > 0 && building && (ui.cityTarget !== building.id || !ui.cityAnchor)) {
      if (landmark) setScope(project.id);
      ui.cityTarget = building.id;
      pivotStreet(camera, ui, [building.x, building.shell.base + .4, building.z]);
    }
    const next = ui.zoom + delta * (pivot ? 1 : ui.zoom);
    zoomAt(ui, Math.min(Math.max(3.2, 280 / camera.fit), Math.max(worldFit * .5 / camera.fit, next)), camera, at);
    if (pivot) live.moveCamera();
    else draw();
  }
  function orbitStart(): void {
    if (!camera || follow.active) return;
    const planeY = overlay && overlay.amount > .5
      ? overlay.inside.base
      : target ? target.shell.base + target.shell.height / target.plan.floors.length * floors.cameraFloor(target, floorIndex(target)) : 0;
    pivotStreetCenter(camera, ui, planeY);
  }
  const syncTools = bindOrbitInput(space, ui, tools, {
    draw: live.moveCamera, open, up, zoom, fit, interrupt: flight.cancel, pan: follow.stop, orbitStart, minTilt: .14, panOnly: () => !!ui.cityPlan,
  }, signal);
  tools.hidden = !!ui.cityPlan;

  // The plan toggle sits with the camera controls in the view dock.
  planToggle.addEventListener("click", () => {
    follow.stop();
    if (landmark) setScope(project.id);
    flight.cancel();
    ui.cityPlan = !ui.cityPlan;
    tools.hidden = ui.cityPlan;
    planToggle.setAttribute("aria-pressed", String(ui.cityPlan));
    syncTools();
    Object.assign(ui, { cityAnchor: null, zoom: 1, orbitPan: { ...still } });
    draw();
  }, { signal });
  pane.addEventListener("click", event => {
    const hit = event.target;
    if (!(hit instanceof Element)) return;
    const nav = hit.closest<HTMLElement>("[data-city-go]");
    if (nav) { go(nav.dataset["cityGo"] ?? "", nav.dataset["cityPerson"]); return; }
    if (event.defaultPrevented || !camera || hit.closest("button") || !space.contains(hit)) return;
    const { x, y } = localPoint(event);
    if (live.roadTap(x, y)) return;
    const neighborhood = live.districtAt(x, y);
    if (neighborhood) return open(neighborhood);
    if (follow.pick(live.actorAt(x, y), inspectDriver, () => tip.showAt(x, y))) return;
    const id = placeAt(mesh, camera, x, y, overlay);
    if (id && id !== target?.id) open(id);
  }, { signal });
  bindStreetDrop(space, project, city, actions, classic, event => {
    const { x, y } = localPoint(event);
    const hit = (event.target instanceof Element ? event.target.closest<HTMLElement>("[data-orbit-id]")?.dataset["orbitId"] : undefined) ||
      live.districtAt(x, y) || (camera && placeAt(mesh, camera, x, y, overlay));
    return { hit, target, site, district };
  }, signal);

  const initial = resolve(ui.focus).site || (ui.focus === project.id && project.rootGroupId ? places.get(project.rootGroupId) : undefined);
  const previous = actions.previousOwner ? places.get(actions.previousOwner) : undefined;
  if (initial && ui.cityFloorPlace !== initial.building.id) {
    ui.cityFloorPlace = initial.building.id;
    ui.cityFloor = resolve(ui.focus, ui.buildingRoom ?? undefined).room?.floor ?? metropolisFloor(initial, ui.selected);
  }
  setScope(ui.focus === project.id && initial ? initial.id : ui.focus);
  draw();
  if (previous && camera && previous !== initial) {
    const from = cityCamera(placeBounds(previous.building), previous.building.shell.height, ui, camera.w, camera.h);
    const pose = framingPose(ui, from, camera, camera.fit);
    flight.start(t => { pose(t); draw(); });
  }

  return {
    draw, resize: draw, select: updateSelection, fit, zoom,
    // The place, district or traveller under a point in canvas pixels.
    pick: ({ x, y }: WorldPoint): string | null => { const actor = live.actorAt(x, y); return live.districtAt(x, y) || actorId(actor) || (camera && placeAt(mesh, camera, x, y, overlay)) || null; },
    focus: (id: string) => { go(id, null, null, false); },
    follow(id: string): boolean {
      if (follow.active) return false;
      const destination = destinations.find(p => p.id === id);
      return !!destination && go(id, ui.selected);
    },
    memory: painter.memory,
    setLiveFrame(frame: Parameters<WorldView["setLiveFrame"]>[0], animate?: boolean): void { live.set(frame, animate, follow.sync); finder.refresh(); },
    dispose(): void {
      abort.abort();
      finder.dispose();
      live.dispose();
      painter.dispose();
    },
  };
}
