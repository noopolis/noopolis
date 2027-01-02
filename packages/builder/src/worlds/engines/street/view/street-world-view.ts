import { CITY_UNIT, cityHome, dressedArchitecture, openingPortraitZoom, sceneLayout } from "@noopolis/model";
import { measuringZoom, onLookChange, word, type MountSteps, type WorldDebug, type WorldMount, type WorldPoint, type WorldView } from "../../../core/index.ts";
import { cameraKey, lensKey, sceneCamera as cityCamera, type Point, type SceneCamera, placeBounds, metropolisFloor, type NavigatedDistrict, type NavRoom, zoomReadout, type Bounds4 } from "../../../shared/layout/index.ts";
import { cameraFlight, collectHudObstacles, framingPose, panKeeper, placeAt, roomLocator, streetToolbar, streetWorldLabels, onNamesChange, watchHudLayout } from "../../../shared/view/index.ts";
import type { StreetBuilding, StreetDistrict, StreetSite } from "../layout/street-scene.ts";
import { drawnStreetModel } from "../three/street-drawing.ts";
import { reopenOnDoralLook } from "../three/doral-look.ts";
import { cityFloorView, cutawayTarget, type StreetOverlay } from "./city-floor-view.ts";
import { prepareStreetOpening, streetFurniture } from "./street-opening.ts";
import { streetPlaceChooser } from "./street-place-chooser.ts";
import { cityTour, type CityTour } from "./city-tour.ts";
import { mountCityDirector } from "./city-director-view.ts";
import { createStreetPlaceFinder } from "./street-place-finder.ts";
import { streetFollow } from "./street-follow.ts";
import { streetCameraModes } from "./street-camera-modes.ts";
import { occludingBuildings } from "./street-occluders.ts";
import { streetPlaybackView } from "./street-playback-view.ts";
import { describeScope, placeOnFloor, showScope } from "./street-scope-view.ts";
import { frameStreetLandmark, navigateStreetMinimap, openStreetPlace, pointWhileFollowing, splitPlaceAnchor, visitFoundPlace } from "./street-station-view.ts";
import { frameStreetPlaces } from "./street-frame-places.ts";
import { streetLinkMarks } from "./street-link-marks.ts";
import { mountStreetMinimap } from "./street-minimap.ts";
import { placeTip, streetTooltip } from "./street-tooltip.ts";
import { actorId, actorPose, captureEyeCamera, floorCamera, labelInside, required, roomFocus, trackedVehicles } from "./street-view-adapters.ts";
import type { ActorPose, FollowEntry, Landmark, StreetActions, StreetUi } from "./street-view-types.ts";
import { bindStreetWorldInput } from "./street-world-input.ts";
import { mountMapCredit } from "./map-credit.ts";
import { streetAreaFrame } from "./street-area-frame.ts"; import { watchShips } from "./colosseum-watch.ts";
import { frontageYaw } from "../layout/place-frontage.ts";
import { streetReturnView } from "./street-return-view.ts";
import { buildingFarFromView, pointFarFromView, rebaseCameraInPlace } from "./street-explore-camera.ts";
import { placeZoomFloor } from "./street-pivot.ts";
import { streetFocusLock } from "./street-focus-lock.ts";
import { streetDebug } from "./street-debug.ts";
const still = { x: 0, y: 0 };
// In steps: the drawn scene, the WebGL context and its buffer, then the controls with the first frame (nothing shows before it).
export function* streetWorldSteps({ canvas, project, ui: world, inspect, actions: shared, dressing }: WorldMount, layoutReady?: Promise<void>): MountSteps {
  const ui = world as StreetUi, actions = shared as StreetActions;
  const skin = sceneLayout(project);
  const art = dressedArchitecture(project, dressing.artSet) ?? (dressing.artSet !== "modern" && dressing.artSet !== "roman" ? dressing.artSet : undefined);
  const build = drawnStreetModel(skin, dressing, art);
  if (!build) throw new Error("No street scene for " + skin);
  const furniture = streetFurniture(skin, art), ready = layoutReady || furniture ? Promise.all([layoutReady, furniture]) : undefined;
  const space = required(canvas.parentElement, "map space"), pane = required(space.parentElement, "pane"), stage = required(pane.parentElement, "stage");
  const { city, navigation, playback, painter, cut, visits, framePeople, roofs, releaseCity } =
    yield* prepareStreetOpening(canvas, space, build.inSteps(project), project, ui, ready);
  const { buildings, places, memberships, mesh } = city;
  const classic = skin === "city", home = cityHome;
  const { districts: districtViews, parents, resolve } = navigation;
  const layer = required(space.querySelector<HTMLElement>(".orbit-nodes"), "label layer"), tools = required(stage.querySelector<HTMLElement>(".orbit-tools"), "camera tools");
  const heading = required(pane.closest(".map-panel")?.querySelector<HTMLElement>(".canvas-heading"), "heading"),
    subtitle = heading.closest("header")?.querySelector("p") ?? null;
  const badge = required(stage.querySelector<HTMLElement>("[data-zoom]"), "zoom badge"), breadcrumb = required(pane.querySelector<HTMLElement>(".orbit-path"), "breadcrumb");
  pane.classList.add("city-pane", "street-pane");
  pane.dataset["frameHeight"] = String(city.height); // the layout preview frames by it on the next visit
  const agentPose = (id: string): ActorPose | undefined => actorPose(live.agentPose(id));
  const trackingPose = (entry: FollowEntry): ActorPose | undefined => actorPose(live.trackingPose(entry));
  const positionLabels = streetWorldLabels(layer, project, ui, city, districtViews, agentPose, () => live.vitals, () => live.hoveredAgent, () => live.sentiments, (id) => live.crown(id));
  const { toolbar, finderButton, planToggle } = streetToolbar(pane, ui.cityPlan, ui);
  const abort = new AbortController(), { signal } = abort;
  reopenOnDoralLook(city.mapCity, signal);
  onLookChange(() => { draw(); void roofs.dress(city).then((changed) => { if (changed && !signal.aborted) draw(); }); }, signal); onNamesChange(() => draw(), signal); watchHudLayout(space, () => live.moveCamera(), signal);
  mountMapCredit(space, city.attribution, signal, mesh.backdrop?.paintings?.credits);
  const showRooms = roomLocator(toolbar, ui, go, signal);
  const flight = cameraFlight(signal, pane);
  const inspectDriver = (id: string): void => inspect(id, true, true, true);
  const live = streetPlaybackView(canvas, city, project, playback, painter, toolbar, ui, draw, inspectDriver);
  const follow = streetFollow(pane, finderButton, project, ui, { trackingPose }, { signal, dressing, cancel: flight.cancel, draw, inspect: inspectDriver,
    begin: () => { tour?.stop(); if (!director?.steering) director?.stop(); flight.cancel(); tip.hide(); lock.release(); setScope(project.id); },
    start: mark => shots.low || (!director?.steering && shots.startHome()) || frameStreetLandmark(mark, city, space, ui, camera, flight, draw) });
  const shots = streetCameraModes({ pane, ui, city, people: project.people.map(p => p.id), building: id => buildings.get(id) ?? visits.get(id), follow,
    camera: () => camera, floor: room => room ? cut.prepared(room.building, room.floor) : overlay?.inside, interrupt: () => { halt(); flight.cancel(); tip.hide(); },
    trackingPose, agentPose, vehicles: () => live.vehicles(), drawnVehicles: () => live.drawnVehicles(), draw, chosen: () => director?.viewerShot(), touring: () => !!director?.active, signal });
  const story = city.mapCity || skin === "metropolis" ? mountCityDirector({ pane, space, ui, project, city, follow, flight, shots, trackingPose, vehicles: () => live.vehicles(),
    camera: () => camera, draw, signal, offer: ui.focus === project.id && !ui.shelf, tell: actions.tell, writer: actions.writer }) : undefined, director = story?.director;
  const halt = (): void => { if (shots.firstPerson) shots.escape(); tour?.stop(); director?.stop(); }; // anything else that moves the camera ends a tour
  const linkMarks = streetLinkMarks(space, signal, ui, () => draw()); // a link to another world, drawn over the map
  const minimap = mountStreetMinimap(pane, city, { signal, onNavigate: (x, z, immediate) => {
    halt(); follow.stop(); tip.hide();
    const from = camera;
    if (target || district || landmark) setScope(project.id);
    navigateStreetMinimap(x, z, immediate, city, space, ui, from, flight, draw);
  } });
  const finder = createStreetPlaceFinder({pane, button:finderButton, city, project, dressing, getAgentPosition:agentPose, getVehicles:() => trackedVehicles(live.vehicles()),
    getVehiclePosition:id => actorPose(live.vehicles().get(id)),
    onOpen:() => { halt(); flight.cancel(); tip.hide(); },
    onFollow(entry) { if (entry.type === "agent") inspect(entry.id, false, false, true); follow.follow(entry); },
    onChoose(entry) {
      follow.stop();
      if (entry.type === "vehicle") {
        const pose = trackingPose(entry);
        if (pose?.at) showLandmark({ ...entry, at: pose.at });
      } else visitFoundPlace(entry, city, { open, go, inspect, showLandmark, agentPose });
      follow.select(entry);
    }});
  // Any map building opens for a look inside; it lives while the view points at it.
  const lock = streetFocusLock(pane, project, ui, buildings, (id, floor) => go(id, null, null, true, floor), () => closeInterior() || draw(), signal);
  const floors = cityFloorView(space, ui, cut, city, draw, signal, visitUnit, () => { closeInterior(); }, lock.fixes, painter.prepareFloor);
  // A new group's building, chosen on the map itself (a real city's map only), and the view an interior returns to.
  const chooser = city.visits ? streetPlaceChooser(space, project, signal, () => camera, visits.pick) : undefined, returnView = streetReturnView();
  let camera: SceneCamera | undefined, worldFit = 1, outerFit = 1, overlay: StreetOverlay | null | undefined, target: StreetBuilding | undefined;
  // Buildings faded in front of a followed agent; clicks pass through them even when no floor is open.
  let fadedIds: ReadonlySet<string> | undefined;
  let site: StreetSite | undefined, district: NavigatedDistrict<StreetDistrict> | null | undefined, room: NavRoom | undefined;
  let tour: CityTour | null | undefined, tourEvents: AbortController | undefined, reframing = false, debugView: WorldDebug | undefined;
  const tip = streetTooltip(space, signal, project, live.vehicleAt, (x, y) => live.editingStreet || live.districtAt(x, y) || target || !camera
    ? "" : placeTip(city, visits, camera, x, y, overlay), dressing);
  live.onPaint(() => {
    tip.refresh(); lock.opening(agentPose, mark => frameStreetLandmark(mark, city, space, ui, camera, flight, draw, camera?.fit)); // a story opens close on its people
    if (target?.frame?.underground && subtitle) {
      const next = describeScope({ target, projectName: project.name, districtBuildings: [], classic, stationPeople: live.stationOccupancy(target.frame.underground) }).subtitle;
      if (subtitle.textContent !== next) subtitle.textContent = next;
    }
  });
  signal.addEventListener("abort", () => tourEvents?.abort(), { once: true });
  // The home view frames the neighborhoods; a transit hub widens the ground beyond them.
  const homeBounds: Bounds4 = city.frame || city.bounds, keepPan = panKeeper(); // a stopped flight leaves the view still
  let scopeBounds: Bounds4 = homeBounds, scopeHeight = city.height, destinations: StreetSite[] = [], landmark: Landmark | undefined;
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
    if (mark) pane.dataset["cityLandmark"] = mark.id; else delete pane.dataset["cityLandmark"];
    window.dispatchEvent(new CustomEvent("noopolis:city-landmark", { detail: mark?.id ?? null }));
    const area = district;
    scopeBounds = (room && target && roomFocus(target, room)) || (target ? placeBounds(target) : area?.bounds || homeBounds);
    scopeHeight = target ? target.shell.base + target.shell.height + 1.8 : city.height;
    const districtBuildings = [...buildings.values()].filter(p => !area || parents(p.district).some(d => d.id === area.id));
    const text = describeScope({ mark, room, site, target, district, projectName: project.name, districtBuildings, classic,
      everyone: project.people.length, districtWord: word(dressing, "district", "neighborhood"),
      ...(target?.frame?.underground && { stationPeople: live.stationOccupancy(target.frame.underground) }) });
    showScope({ heading, subtitle, space, breadcrumb, planToggle }, text, !target && !district && !mark, [{ id: project.id, name: project.name },
      ...(district ? parents(district.id).filter(d => target || d.id !== district?.id) : []),
      ...(room && site ? [site] : [])], target && target.kind !== "park" ? "Floor plan" : "Street plan");
    updateSelection();
    tourEvents?.abort();
    tour = null;
    if (classic) delete pane.dataset["tour"]; // a real map's tour (city-director.ts) keeps its own
    if (classic && !target && !mark && !follow.active) {
      tourEvents = new AbortController();
      tour = cityTour({ pane, toolbar, state: ui, bounds: scopeBounds, places: districtBuildings.filter(b => b.kind !== "park"),
        camera: () => camera, draw, signal: tourEvents.signal, autoplay: !district && !ui.shelf && !ui.cityTourOffer && ui.focus === project.id });
    } else Object.assign(ui, { cityTourSeen: true, cityTourAsked: false }); // The intro is a town's first view only: a world that opened on a place has had its own.
  }
  function visitUnit(building: StreetBuilding, index: number): void {
    if (follow.active && camera && floors.edgePicker(camera, follow.place()?.id)) {
      follow.dismissInterior(); shots.shot("sky", true); go(building.id, null, building, false, index); return;
    }
    if (building !== target) return;
    const unit = building.use === "apartments" ? building.unitSites.find(unit => unit.floor === index) : site;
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
    return building && ui.cityFloorPlace === building.id ? Math.max(0, Math.min(ui.cityFloor || 0, building.plan.floors.length - 1)) : 0;
  }
  function makeCamera(state: StreetUi, bounds: Bounds4, height: number, anchor: Point | null | undefined = state.cityAnchor): SceneCamera {
    const w = space.clientWidth, h = space.clientHeight;
    if (state.captureFov && anchor) return captureEyeCamera(anchor, state.yaw, state.tilt, state.captureFov, w, h, city.weatherBounds ?? city.bounds, city.height, city.terrainHeight, city.mapCity);
    if (!target) return cityCamera(bounds, height, state, w, h, state.cityPlan, anchor);
    return floorCamera(target, state === ui ? floors.cameraFloor(target, floorIndex()) : floorIndex(), bounds, height, state, w, h, anchor);
  }
  function draw(): void {
    const w = space.clientWidth, h = space.clientHeight;
    if (reframing || !w || !h) return;
    const pointed = ui.cityTarget ? buildings.get(ui.cityTarget) ?? visits.get(ui.cityTarget) : undefined;
    floors.cameraFloor(pointed, floorIndex(pointed));
    const sky = (): SceneCamera => keepPan(city.panBounds ?? homeBounds, ui.orbitPan, () => makeCamera(ui, scopeBounds, scopeHeight), flight.active || !!tour?.active || !!ui.captureFov);
    const agentPt = follow.agentPoint() ?? story?.focus();
    // A street eye (a real perspective) passes the follow's framing by; the sky's axis camera is framed round the people.
    const { view, sections, moving } = framePeople(shots.view(w, h, sky) ?? sky(), agentPt, live.walkers(), pointed?.id ?? target?.id);
    camera = view; if (flight.target) view.headingTo = flight.target;
    roofs.approach(city, canvas, view, signal, draw);
    pane.dataset["camera"] = cameraKey(view); // the projection, as the layout preview stamped it (contract/preview.ts)
    pane.dataset["lens"] = lensKey(view); // the plan direction the lens looks along, for a camera map to check its cone against
    worldFit = scopeBounds === homeBounds && !target ? view.fit : cityCamera(homeBounds, city.height, ui, w, h, ui.cityPlan).fit;
    outerFit = Math.min(worldFit, cityCamera(city.bounds, city.height, ui, w, h, ui.cityPlan).fit, mesh.backdrop?.extent ? cityCamera([...mesh.backdrop.extent], city.height, ui, w, h, ui.cityPlan).fit : worldFit);
    const previous = overlay?.id ? buildings.get(overlay.id) ?? visits.get(overlay.id) : undefined;
    let near = cutawayTarget({ pointed, target, previous }, flight.active);
    if (landmark) {
      const p = view.project(landmark.walk || landmark.at);
      if (flight.active || (Math.abs(p.x-w/2) < w*.4 && Math.abs(p.y-h/2) < h*.4)) near = null;
      else setScope(project.id);
    }
    const street = near && districtViews.get(near.district);
    const streetScale = street ? cityCamera(street.bounds, city.height, ui, w, h, ui.cityPlan).fit : 0;
    const leaving = flight.active && near === previous && near !== pointed && near !== target && overlay?.amount ? overlay : null;
    const forceOpen = !!near && !leaving && !flight.active && !tour?.active;
    const drawnFloor = floors.drawFloor(near, leaving ? leaving.inside.index : floorIndex(near), view, streetScale, forceOpen, agentPt);
    const activeFocus = agentPt || shots.firstPerson ? null : drawnFloor?.focus;
    const occluders = occludingBuildings(buildings, view, shots.low ? null : activeFocus, drawnFloor?.id); // a street eye stands in front of them
    fadedIds = occluders.spans.length ? occluders.ids : undefined;
    overlay = drawnFloor && occluders.spans.length
      ? { ...drawnFloor, ghostSpans: occluders.spans, ghostIds: occluders.ids }
      : drawnFloor;
    visits.keep(overlay?.id, target?.id, ui.cityTarget);
    const inside = overlay && overlay.amount > .72 ? overlay.inside : null;
    if (pane.dataset["cutaway"] !== (overlay?.id || "")) pane.dataset["cutaway"] = overlay?.id || "";
    const openPlace = overlay ? placeOnFloor(overlay.id, buildings.get(overlay.id), overlay.inside.index) : "";
    if (pane.dataset["openPlace"] !== openPlace) pane.dataset["openPlace"] = openPlace;
    if (pane.dataset["cutDepth"] !== String(overlay?.amount || 0)) pane.dataset["cutDepth"] = String(overlay?.amount || 0);
    live.draw(view, overlay ?? undefined, (reserved, vitalsOnly) => {
      const edge = !vitalsOnly && floors.edgePicker(view, follow.place()?.id), hud = vitalsOnly ? reserved : [...reserved, ...collectHudObstacles(space)];
      if (edge) floors.landings(view, [overlay?.stairs], hud, true);
      const occupied = positionLabels(view, labelInside(inside), district, overlay?.hidden, hud, vitalsOnly);
      if (!vitalsOnly && !edge) floors.landings(view, [overlay?.stairs], occupied);
    }, !!target || !!landmark || follow.active || shots.firstPerson, activeFocus, occluders.spans, agentPt ? sections : undefined);
    if (moving) live.moveCamera();
    const zoom = zoomReadout(view.w * CITY_UNIT / view.scale, view.scale / worldFit);
    if (!view.perspective?.walkingTo && badge.dataset["zoomLevel"] !== zoom.level) Object.assign(badge, { textContent: zoom.text, title: zoom.title }).dataset["zoomLevel"] = zoom.level;
    minimap?.update(view, follow.position()); linkMarks.paint(view);
    tour?.ready();
  }
  function showLandmark(mark: Landmark): boolean {
    halt(); flight.cancel(); tip.hide(); setScope(project.id, null, mark); frameStreetLandmark(mark, city, space, ui, camera, flight, draw); return true;
  }
  function go(id: string, personId?: string | null, building?: StreetBuilding | null, notify = true, floor?: number, inPlace = false): boolean {
    if (lock.refuses(id)) return false; follow.stop(); halt();
    const stop = city.transit?.stations.get(id);
    if (stop && camera) return showLandmark(stop);
    const { site: destination, district: area, room: nextRoom } = resolve(id, ui.buildingRoom ?? undefined);
    if (!camera || (!building && !destination && !area && id !== project.id)) return false;
    const next = building || destination?.building;
    const from = camera;
    const before = space.getBoundingClientRect(), focusOnMap = space.contains(document.activeElement);
    flight.cancel(); tip.hide(); ui.cityPlan = false;
    planToggle.setAttribute("aria-pressed", "false");
    tools.hidden = false;
    syncTools();
    const level = floor ?? nextRoom?.floor ?? (next && overlay?.id === next.id && overlay.amount > .72 && !personId && next.unitSites.length === 1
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
    if (next && !target && !district) returnView.remember(ui, camera, { id: project.id, bounds: scopeBounds, height: scopeHeight });
    // Inspector and breadcrumb layout can resize the canvas before the first flight frame.
    reframing = true;
    try {
      if (local) {
        ui.cityAnchor = null;
        if (next) Object.assign(ui, { cityFloorPlace: next.id, cityFloor: level });
        setScope(id, building);
        enter();
      } else inspect(personId || id, false, true, true);
    } finally { reframing = false; }
    if (local && inPlace && !next?.childSkin) {
      returnView.clear();
      rebaseCameraInPlace(from, ui, 0, anchor => makeCamera({ ...ui, zoom: 1, orbitPan: { ...still } }, scopeBounds, scopeHeight, anchor).fit);
      draw();
    } else {
      const after = space.getBoundingClientRect(), state: StreetUi = { ...ui, zoom: 1, orbitPan: { ...still }, cityAnchor: null };
      let end: SceneCamera, fit: number | undefined;
      if (local) end = makeCamera(state, scopeBounds, scopeHeight);
      else {
        const focusBounds = next ? placeBounds(next) : districtViews.get(id)?.bounds || homeBounds;
        const focusHeight = next ? next.shell.base + next.shell.height : city.height;
        end = cityCamera(focusBounds, focusHeight, state, from.w, from.h);
        ui.cityAnchor = [...end.center];
        fit = cityCamera(scopeBounds, scopeHeight, state, from.w, from.h).fit;
      }
      flight.flyTo(ui, from, end, fit || end.fit, draw, { offsetX: before.left - after.left, offsetY: before.top - after.top, minScale: worldFit, ...(local ? {} : { done: enter }) });
    }
    if (focusOnMap && document.activeElement === document.body) space.focus({ preventScroll: true });
    return true;
  }
  const openPlace = (id: string, roomKey?: string, inPlace = false): boolean =>
    openStreetPlace(id, roomKey, { city, projectId: project.id, ui, visitBuilding: visits.get, floorIndex, showLandmark, go }, inPlace);
  function open(id: string, roomKey?: string, inPlace = false): void {
    if (floors.open(id)) return;
    const targetId = id.startsWith("@region/") ? id.slice(8) : id;
    if (follow.active && project.people.some(p => p.id === targetId)) return inspect(targetId, true, true, true);
    if (follow.active) return pointWhileFollowing(targetId, { city, ui, inspect, floorIndex, sync: () => follow.sync(), draw });
    if (project.people.some(p => p.id === targetId)) inspect(targetId, true);
    else openPlace(id, roomKey, inPlace);
  }
  function deselect(): void { ui.selected = null; inspect(project.id, false, false, true); updateSelection(); draw(); }
  function closeInterior(dropSelection = false, restore = false): boolean {
    const openId = overlay?.id || (target && target.kind !== "park" ? target.id : null) || ui.cityTarget;
    if (!openId || lock.locked) return false;
    halt(); flight.cancel(); tip.hide();
    const from = camera, before = space.getBoundingClientRect();
    if (target) {
      const back = (restore && returnView.scope()?.id) || district?.id || project.id; // a view put back is of what it showed
      ui.focus = back; ui.buildingRoom = null; ui.cityAnchor = null;
      reframing = true;
      try { setScope(back); actions.visitScene?.(back === project.id ? null : back, skin); } finally { reframing = false; }
    } else { ui.cityTarget = null; follow.dismissInterior(); }
    if (restore) {
      const kept = returnView.scope(); if (kept) ({ bounds: scopeBounds, height: scopeHeight } = kept);
      const after = space.getBoundingClientRect();
      if (from && !follow.active) returnView.flyBack(ui, from, z => makeCamera({ ...ui, zoom: z, orbitPan: { ...still } }, scopeBounds, scopeHeight), flight, draw, { minScale: worldFit, offsetX: before.left - after.left, offsetY: before.top - after.top });
    } else {
      returnView.clear();
      if (from && !follow.active) rebaseCameraInPlace(from, ui, 0, anchor => makeCamera({ ...ui, zoom: 1, orbitPan: { ...still } }, scopeBounds, scopeHeight, anchor).fit);
    }
    if (dropSelection) { ui.selected = null; inspect(project.id, false, false, true); } follow.sync(); draw(); return true;
  }
  function onManualPan(): void {
    if (!camera || lock.locked) return;
    const openB = target ?? (overlay?.id ? buildings.get(overlay.id) ?? visits.get(overlay.id) : undefined);
    const selB = ui.selected ? buildings.get(ui.selected) ?? places.get(ui.selected)?.building ?? visits.get(ui.selected) : undefined;
    const selPt = ui.selected && !selB ? agentPose(ui.selected)?.at : undefined;
    if ((openB && buildingFarFromView(camera, openB)) || (selB && buildingFarFromView(camera, selB)) || (selPt && pointFarFromView(camera, selPt))) {
      if (openB || ui.cityTarget) closeInterior(true); else if (ui.selected && ui.selected !== project.id) deselect();
    }
  }
  watchShips(pane, city, space, ui, () => camera, flight, draw, signal);
  streetAreaFrame({ pane, signal, ui, returnView, flight, camera: () => camera, inside: () => !!target || !!overlay || !!ui.cityTarget, draw,
    boundsOf: (id) => { const building = resolve(id).site?.building; return building && placeBounds(building); },
    visit: (id) => { go(id, null, null, false); }, leave: () => { if (shots.firstPerson) { shots.unwatch(); draw(); } closeInterior(false, true); },
    frontage: (id) => { const b = resolve(id).site?.building; return b && frontageYaw(b); },
    eye: () => shots.watch(), unwatch: () => { if (shots.firstPerson) { shots.unwatch(); draw(); } }, scope: () => ({ id: district?.id || project.id, bounds: scopeBounds, height: scopeHeight }), size: () => ({ w: space.clientWidth, h: space.clientHeight }), worldFit: () => worldFit });
  const up = (): boolean => landmark && !lock.locked ? go(project.id)
    : lock.locked || (!target && !district) ? false : go(room && site ? site.id : target ? district?.id || project.id : district?.parent || project.id);
  function fit(): void {
    follow.stop(); halt();
    if (lock.place && lock.locked) { go(lock.place, null, null, false, lock.floor); return; }
    if (landmark) setScope(project.id);
    if (target || district) go(project.id);
    else { const z = city.mapCity ? openingPortraitZoom(space.clientWidth, space.clientHeight) : 1; flight.cancel(); Object.assign(ui, home, { cityAnchor: null, cityTarget: null, zoom: z, cityOpeningZoom: z, orbitPan: { ...still } }); draw(); }
  }
  const { zoom, settleZoom, syncTools } = bindStreetWorldInput({
    space, pane, tools, planToggle, signal, project, city, ui, actions, classic, mesh, buildings, places, visits,
    follow, flight, tip, live, floors, getCamera: () => camera, getWorldFit: () => outerFit, getOverlay: () => overlay, getTarget: () => target,
    zoomFloor: () => target && camera ? placeZoomFloor(target, floors.cameraFloor(target, floorIndex()), camera, ui) : undefined, getSite: () => site, getDistrict: () => district, getLandmark: () => landmark, getTour: () => tour, touring: () => !!director?.active, shots,
    floorIndex, setScope, go, open, closeInterior, deselect, onManualPan, up, fit, draw, inspectDriver,
  });
  const initial = resolve(ui.focus).site || (ui.focus === project.id && project.rootGroupId ? places.get(project.rootGroupId) : undefined);
  const previous = actions.previousOwner ? places.get(actions.previousOwner) : undefined;
  if (initial && ui.cityFloorPlace !== initial.building.id) { ui.cityFloorPlace = initial.building.id; ui.cityFloor = resolve(ui.focus, ui.buildingRoom ?? undefined).room?.floor ?? metropolisFloor(initial, ui.selected); }
  setScope(ui.focus === project.id && initial ? initial.id : ui.focus);
  if (city.mapCity && !target && !district && !landmark && ui.zoom === 1 && !ui.orbitPan.x && !ui.orbitPan.y && !ui.cityAnchor && !ui.cityPlan) ui.zoom = ui.cityOpeningZoom = openingPortraitZoom(space.clientWidth, space.clientHeight);
  function dispose(): void { abort.abort(); minimap?.dispose(); finder.dispose(); live.dispose(); painter.dispose(); releaseCity(); }
  let drawn = false; try { draw(); if (settleZoom()) draw(); drawn = true; } finally { if (!drawn) dispose(); }
  if (measuringZoom()) { const first = performance.now(); void import("./zoom-stats.ts").then(m => m.zoomStats(pane, project.people, buildings, agentPose, painter.memory, first, signal)); }
  if (previous && camera && previous !== initial) {
    const from = cityCamera(placeBounds(previous.building), previous.building.shell.height, ui, camera.w, camera.h);
    flight.flyTo(ui, from, camera, camera.fit, draw, { minScale: worldFit });
  }
  return {
    draw, resize: draw, select: updateSelection, fit, zoom,
    // The place, district or traveller under a point in canvas pixels.
    pick: ({ x, y }: WorldPoint): string | null => { const actor = live.actorAt(x, y); return live.districtAt(x, y) || actorId(actor) || (camera && placeAt(mesh, camera, x, y, overlay ?? (fadedIds ? { layers: [], ghostIds: fadedIds } : null))) || null; },
    focus: (id: string) => { go(id, null, null, false); },
    // Frames places on the whole world without opening one, unless a place, district or follow already holds the view.
    frame(ids: readonly string[], cover = { top: 0, bottom: 0 }): boolean {
      if (target || district || landmark || follow.active || !frameStreetPlaces(ids, { ui, homeBounds, homeHeight: city.height,
        w: space.clientWidth, h: space.clientHeight, cover, building: id => places.get(id)?.building ?? buildings.get(id) })) return false;
      halt(); flight.cancel(); draw(); return true;
    },
    follow(id: string): boolean { return !follow.active && destinations.some(p => p.id === id) && go(id, ui.selected); },
    followAgent(id: string, name?: string): boolean {
      const person = project.people.find(p => p.id === id);
      if (!person && !live.agentPose(id)) return false;
      follow.follow({ id, name: person?.name ?? name ?? id, type: "agent" });
      if (person) inspect(person.id, true, true, true);
      return true;
    },
    visitPlace(id: string): boolean {
      follow.stop();
      const { placeId, roomKey } = splitPlaceAnchor(id, k => places.has(k) || buildings.has(k) || districtViews.has(k) || k.startsWith("map/") || k.startsWith("underground/"));
      return openPlace(placeId, roomKey);
    },
    memory: painter.memory, choosePlace: (choice) => chooser?.set(choice), linkMarks: (marks) => { linkMarks.set(marks); draw(); },
    debug: () => (debugView ??= streetDebug({ project, ui, city, mesh, buildings, visits, live, pane, camera: () => camera, overlay: () => overlay, faded: () => fadedIds,
      surfaceAt: painter.surfaceAt, setScope, stop: () => { halt(); follow.stop(); flight.cancel(); tip.hide(); }, draw })),
    setLiveFrame(frame: Parameters<WorldView["setLiveFrame"]>[0], animate?: boolean): void { live.set(frame, animate, follow.sync); finder.refresh(); director?.frame(frame); },
    dispose,
  };
}
