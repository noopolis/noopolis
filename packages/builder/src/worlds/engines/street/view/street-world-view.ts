// @ts-nocheck
import { cameraFlight, framingPose } from "../../../shared/view/camera-flight.ts";
import { bindOrbitInput } from "../../../shared/view/orbit-input.ts";
import { placeBounds, pivotOn, roomBounds, zoomAt } from "../../../shared/three/city-cutaway.ts";
import { cityFloorView } from "./city-floor-view.ts";
import { metropolisFloor } from "../../../shared/three/metropolis-layout.ts";
import { metropolisScene, neighborhoodScene } from "../three/street-models.ts";
import { romanEmpireScene } from "../three/roman-empire-scene.ts";
import { cityDescription } from "./city-scope.ts";
import { cityTour } from "./city-tour.ts";
import { sceneCamera as cityCamera } from "../../../shared/layout/scene-camera.ts";
import { placeAt } from "../../../shared/view/scene-picking.ts";
import { scenePainter } from "../../../shared/view/scene-painter.ts";
import { count } from "../../../../ui/index.ts";
import { sceneKind, cityHome, romanEmpireHome } from "@noopolis/model";
import { drawIcons, esc, iconMarkup as icon } from "../../../../ui/index.ts";
import { bindStreetDrop, renderMembershipLinks, streetToolbar, streetWorldLabels } from "../../../shared/view/street-world-navigation.ts";
import { streetNavigation } from "../../../shared/three/street-site-navigation.ts";
import { roomLocator } from "../../../shared/view/street-rooms.ts";
import { frameStreetLandmark, visitFoundPlace } from "./street-station-view.ts";
import { createStreetPlaceFinder } from "./street-place-finder.ts";
import { streetPlaybackView } from "./street-playback-view.ts";
import { streetFollow } from "./street-follow.ts";
import { streetTooltip } from "./street-tooltip.ts";

const models = { city: neighborhoodScene, metropolis: metropolisScene, "roman-empire": romanEmpireScene };

export function mountStreetWorld(canvas, project, ui, inspect, actions, dressing) {
  const skin = sceneKind(project), city = models[skin](project);
  const { buildings, places, memberships, mesh } = city;
  const classic = skin === "city", home = city.regions ? romanEmpireHome : cityHome;
  const { districts: districtViews, parents, resolve } = streetNavigation(city, project);
  const space = canvas.parentElement, pane = space.parentElement, stage = pane.parentElement;
  const layer = space.querySelector(".orbit-nodes"), tools = stage.querySelector(".orbit-tools");
  const badge = stage.querySelector("[data-zoom]");
  const heading = pane.closest(".map-panel").querySelector(".canvas-heading");
  const breadcrumb = pane.querySelector(".orbit-path");
  pane.classList.add("city-pane", "street-pane");
  if (city.regions) pane.classList.add("roman-empire-pane");
  const positionLabels = streetWorldLabels(layer, project, ui, city, districtViews, id => live.agentPose(id));
  const navMarkup = (id, name) =>
    '<button type="button" data-city-go="' + esc(id) + '" aria-label="Back to ' + esc(name) + '">' + esc(name) + "</button>";
  const { toolbar, finderButton, planToggle } = streetToolbar(pane, ui.cityPlan, ui);
  const travel = document.createElement("div");
  const abort = new AbortController(), { signal } = abort;
  const showRooms = roomLocator(toolbar, ui, go, signal);
  const painter = scenePainter(canvas), flight = cameraFlight(signal);
  const inspectDriver = id => inspect(id, true, true, true);
  const live = streetPlaybackView(canvas, city, project, resolve, painter, toolbar, ui, draw, inspectDriver);
  const follow = streetFollow(pane, finderButton, project, ui, live, { signal, dressing, cancel: flight.cancel,
    begin: () => { tour?.stop(); flight.cancel(); tip.hide(); setScope(project.id); },
    start: mark => frameStreetLandmark(mark, city, space, ui, camera, flight, draw) });
  const finder = createStreetPlaceFinder({pane, button:finderButton, city, project, dressing, getAgentPosition:live.agentPose, getVehicles:live.vehicles,
    onOpen:() => { tour?.stop(); flight.cancel(); tip.hide(); },
    onFollow(entry) { if (entry.type === "agent") inspect(entry.id, false, false, true); follow.follow(entry); },
    onChoose(entry) {
      follow.stop();
      if (entry.type === "vehicle") {
        const pose = live.trackingPose(entry);
        if (pose) showLandmark({ ...entry, at: pose.at });
      } else visitFoundPlace(entry, city, { open, go, inspect, showLandmark, agentPose:live.agentPose });
      follow.select(entry);
    }});
  const floors = cityFloorView(space, ui, mesh, draw, signal, visitUnit);
  let camera, worldFit, overlay, target, site, district, room, tour, tourEvents, reframing = false;
  const tip = streetTooltip(space, signal, project, live.vehicleAt, (x, y) => {
    if (live.editingStreet || live.districtAt(x, y)) return "";
    const id = !target && camera && placeAt(mesh,camera,x,y,overlay), stop = city.transit?.stations.get(id);
    if (stop) return stop.name;
    const b = buildings.get(id);
    return b ? b.name + " · " + (b.unitSites.length > 1 ? count(b.unitSites.length, "household") : count(b.members.length, "agent")) : "";
  }, dressing);
  live.onPaint(tip.refresh);
  signal.addEventListener("abort", () => tourEvents?.abort(), { once: true });
  let scopeBounds = city.bounds, scopeHeight = city.height, destinations = [], landmark;
  const localPoint = event => {
    const rect = space.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  let lastSelection;
  function updateSelection() {
    const person = project.people.find(p => p.id === ui.selected);
    if (lastSelection !== ui.selected) {
      lastSelection = ui.selected;
      follow.select(person && { id: person.id, name: person.name, type: "agent" });
    }
    destinations = (memberships.get(person?.id) || []).filter(p => p !== site);
    renderMembershipLinks(travel, destinations, person, pane);
  }

  function setScope(id, building, mark) {
    landmark = mark;
    ({ site, district, room } = resolve(id, ui.buildingRoom));
    target = building || site?.building;
    showRooms(target, room);
    ui.buildingRoom = room?.key || null;
    ui.cityScope = room?.groupId || site?.id || district?.id || project.id;
    ui.cityTarget = target?.id || null;
    pane.dataset.cityScope = ui.cityScope;
    if (mark) pane.dataset.cityLandmark = mark.id;
    else delete pane.dataset.cityLandmark;
    scopeBounds = room ? roomBounds(target, room) : target ? placeBounds(target) : district?.bounds || city.bounds;
    scopeHeight = target ? target.shell.base + target.shell.height + 1.8 : district?.height || city.height;
    const districtBuildings = [...buildings.values()].filter(p => !district || parents(p.district).some(d => d.id === district.id));
    const name = mark?.name || room?.name || site?.name || target?.name || district?.name || project.name;
    heading.textContent = name;
    const summary = room ? [count(room.people.length, "agent"), "Floor " + (room.floor + 1)] : site
      ? [count(site.members.length, site.kind === "house" ? "resident" : "agent"),
          target.unitSites.length > 1 ? "Floor " + (site.floor + 1) : count(target.plan.floors.length, "floor")]
      : [count(new Set(districtBuildings.flatMap(p => p.members.map(person => person.id))).size, "agent"),
          count(districtBuildings.length, "building")];
    heading.closest("header").querySelector("p").textContent = mark ? (mark.detail || (mark.mode ? "Public transport" : "Agent location")) : target?.kind === "park" ? "Public park" : classic
      ? cityDescription({ place: target, room, sectionPlaces: districtBuildings }) : summary.join(" · ");
    space.setAttribute("aria-label", mark ? name : target?.kind === "park" ? name + " paths and benches" : target ? name + " floor plan" :
      name + " city map. Choose a neighborhood to explore or a building to look inside.");
    breadcrumb.hidden = !target && !district && !mark;
    breadcrumb.innerHTML = [
      navMarkup(project.id, project.name),
      ...parents(district?.id).filter(d => target || d.id !== district.id).map(d => navMarkup(d.id, d.name)),
      ...(room && site ? [navMarkup(site.id, site.name)] : []),
      '<span aria-current="page">' + esc(name) + "</span>",
    ].join(icon("right"));
    drawIcons(breadcrumb);
    planToggle.lastChild.textContent = target && target.kind !== "park" ? "Floor plan" : "Street plan";
    planToggle.setAttribute("aria-label", planToggle.lastChild.textContent);
    planToggle.title = "Show the " + planToggle.lastChild.textContent.toLowerCase() + " from above";
    updateSelection();
    tourEvents?.abort();
    tour = null;
    delete pane.dataset.tour;
    if (classic && !target && !mark && !follow.active) {
      tourEvents = new AbortController();
      tour = cityTour({ pane, toolbar, state: ui, bounds: scopeBounds, places: districtBuildings.filter(b => b.kind !== "park"),
        camera: () => camera, draw, signal: tourEvents.signal, autoplay: !district && !ui.shelf && ui.focus === project.id });
    }
  }

  function visitUnit(building, index) {
    if (building !== target) return;
    const unit = building.use === "apartments" ? building.unitSites[index] : site;
    if (!unit || (site === unit && (!room || room.floor === index))) return;
    const leavingRoom = !!room;
    ui.focus = unit.id;
    setScope(unit.id);
    if (leavingRoom && camera) {
      const next = makeCamera({ ...ui, zoom: 1, orbitPan: { x: 0, y: 0 } }, scopeBounds, scopeHeight);
      framingPose(ui, camera, next, next.fit)(0);
    }
    actions.visitScene?.(unit.id, skin);
    const member = unit.members.some(person => person.id === ui.selected);
    inspect(member ? ui.selected : unit.id, false, !!ui.inspectorOpen, true);
  }
  function floorIndex(building = target) {
    return building && ui.cityFloorPlace === building.id
      ? Math.max(0, Math.min(ui.cityFloor || 0, building.plan.floors.length - 1))
      : 0;
  }
  function makeCamera(state, bounds, height, anchor = state.cityAnchor) {
    const w = space.clientWidth, h = space.clientHeight;
    if (!target) return cityCamera(bounds, height, state, w, h, state.cityPlan, anchor);
    const level = state === ui ? floors.cameraFloor(target, floorIndex()) : floorIndex();
    const { shell } = target;
    const y = shell.base + shell.height / target.plan.floors.length * (level + .38);
    const [l, r, near, far] = bounds;
    const pivot = anchor || [(l + r) / 2, y, (near + far) / 2];
    const frame = [];
    for (const xx of [l, r]) for (const zz of [near, far])
      for (const yy of [y - 1.2, y + 1.2]) frame.push([xx, yy, zz]);
    return cityCamera(bounds, height, state, w, h, state.cityPlan, pivot, frame);
  }

  function draw() {
    if (reframing) return;
    const w = space.clientWidth, h = space.clientHeight;
    if (!w || !h) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.round(w * ratio), height = Math.round(h * ratio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const pointed = buildings.get(ui.cityTarget);
    floors.cameraFloor(pointed, floorIndex(pointed));
    camera = makeCamera(ui, scopeBounds, scopeHeight);
    worldFit = scopeBounds === city.bounds && !target ? camera.fit
      : cityCamera(city.bounds, city.height, ui, w, h, ui.cityPlan).fit;
    const distance = b => {
      const p = camera.project([b.x, b.shell.base, b.z]);
      return Math.hypot(p.x - w / 2, p.y - h / 2);
    };
    const previous = buildings.get(overlay?.id);
    let near = pointed || target || previous;
    if (flight.active && previous && near && distance(previous) + 8 < distance(near)) near = previous;
    if (!near || distance(near) > Math.hypot(w, h) * .55)
      near = [...buildings.values()].reduce((best, b) => !best || distance(b) < distance(best) ? b : best, null);
    if (near && distance(near) > Math.hypot(w, h) * .64) near = null;
    if (follow.active) near = pointed;
    if (landmark) {
      const p = camera.project(landmark.walk || landmark.at);
      if (flight.active || (Math.abs(p.x-w/2) < w*.4 && Math.abs(p.y-h/2) < h*.4)) near = null;
      else setScope(project.id);
    }
    const street = near && districtViews.get(near.district);
    const streetScale = street ? cityCamera(street.bounds, street.height || city.height, ui, w, h, ui.cityPlan).fit : 0;
    const leaving = flight.active && near === previous && near !== pointed && overlay?.amount;
    overlay = floors.drawFloor(near, leaving ? overlay.inside.index : floorIndex(near), camera, streetScale);
    const inside = overlay?.amount > .72 ? overlay.inside : null;
    if (pane.dataset.cutaway !== (overlay?.id || "")) pane.dataset.cutaway = overlay?.id || "";
    if (pane.dataset.cutDepth !== String(overlay?.amount || 0)) pane.dataset.cutDepth = String(overlay?.amount || 0);
    live.draw(camera, ratio, overlay, reserved => {
      const occupied = positionLabels(camera, inside, district, overlay?.hidden, reserved);
      floors.landings(camera, [overlay?.stairs], occupied);
    }, !!target || !!landmark || follow.active);
    const zoomText = Math.round(camera.scale / worldFit * 100) + "%";
    if (badge.textContent !== zoomText) badge.textContent = zoomText;
    tour?.ready();
  }

  function showLandmark(mark) {
    tour?.stop(); flight.cancel(); tip.hide(); setScope(project.id, null, mark);
    frameStreetLandmark(mark,city,space,ui,camera,flight,draw);
    return true;
  }
  function go(id, personId, building, notify = true) {
    follow.stop();
    tour?.stop();
    const stop = city.transit?.stations.get(id);
    if (stop && camera) return showLandmark(stop);
    const { site: destination, district: area, room: nextRoom } = resolve(id, ui.buildingRoom);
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
    function enter() {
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
    const state = { ...ui, zoom: 1, orbitPan: { x: 0, y: 0 }, cityAnchor: null };
    let end, fit;
    if (local) end = makeCamera(state, scopeBounds, scopeHeight);
    else {
      const focusBounds = next ? placeBounds(next) : districtViews.get(id)?.bounds || city.bounds;
      const focusHeight = next ? next.shell.base + next.shell.height : city.height;
      end = cityCamera(focusBounds, focusHeight, state, camera.w, camera.h);
      ui.cityAnchor = end.center;
      fit = cityCamera(scopeBounds, scopeHeight, state, camera.w, camera.h).fit;
    }
    const pose = framingPose(ui, from, end, fit || end.fit, before.left - after.left, before.top - after.top);
    flight.start(t => { pose(t); draw(); }, local ? undefined : enter);
    if (focusOnMap && document.activeElement === document.body) space.focus({ preventScroll: true });
    return true;
  }

  function open(id, roomKey) {
    follow.stop();
    if (floors.open(id)) return;
    if (roomKey) ui.buildingRoom = roomKey;
    if (id?.startsWith("@region/")) id = id.slice(8);
    if (project.people.some(p => p.id === id)) return inspect(id, true);
    const building = buildings.get(id);
    if (building && !places.has(id)) {
      const unit = building.unitSites[floorIndex(building)] || building.unitSites[0];
      if (unit) go(unit.id);
      else go(project.id, null, building);
    } else go(id);
  }
  function up() {
    if (landmark) return go(project.id);
    if (!target && !district) return false;
    return go(room ? site.id : target ? district?.id || project.id : district.parent || project.id);
  }
  function fit() {
    follow.stop(); tour?.stop();
    if (landmark) setScope(project.id);
    if (target || district) go(project.id);
    else {
      flight.cancel();
      Object.assign(ui, home, { cityAnchor: null, cityTarget: null, zoom: 1, orbitPan: { x: 0, y: 0 } });
      draw();
    }
  }
  function zoom(delta, pivot?, id?) {
    tour?.stop();
    if (!camera) return;
    flight.cancel();
    const at = !follow.active && pivot || { x: camera.w / 2, y: camera.h / 2 };
    const hit = !follow.active && delta > 0 && (id || live.districtAt(at.x, at.y) || placeAt(mesh, camera, at.x, at.y, overlay));
    const building = buildings.get(hit) || places.get(hit)?.building;
    if (delta > 0 && building && (ui.cityTarget !== building.id || !ui.cityAnchor)) {
      if (landmark) setScope(project.id);
      ui.cityTarget = building.id;
      pivotOn(camera, ui, [building.x, building.shell.base + .4, building.z]);
    }
    const next = ui.zoom + delta * (pivot ? 1 : ui.zoom);
    zoomAt(ui, Math.min(Math.max(3.2, 280 / camera.fit), Math.max(worldFit * .5 / camera.fit, next)), camera, at);
    if (pivot) live.moveCamera();
    else draw();
  }
  const syncTools = bindOrbitInput(space, ui, tools, {
    draw: live.moveCamera, open, up, zoom, fit, interrupt: flight.cancel, pan: follow.stop, panOnly: () => ui.cityPlan,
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
    Object.assign(ui, { cityAnchor: null, zoom: 1, orbitPan: { x: 0, y: 0 } });
    draw();
  }, { signal });
  pane.addEventListener("click", event => {
    const nav = event.target.closest("[data-city-go]");
    if (nav) return go(nav.dataset.cityGo, nav.dataset.cityPerson);
    if (event.defaultPrevented || !camera || event.target.closest("button") || !space.contains(event.target)) return;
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
    const hit = event.target.closest("[data-orbit-id]")?.dataset.orbitId || live.districtAt(x, y) ||
      (camera && placeAt(mesh, camera, x, y, overlay));
    return { hit, target, site, district };
  }, signal);

  const initial = resolve(ui.focus).site || (ui.focus === project.id ? places.get(project.rootGroupId) : null);
  const previous = places.get(actions.previousOwner);
  if (initial && ui.cityFloorPlace !== initial.building.id) {
    ui.cityFloorPlace = initial.building.id;
    ui.cityFloor = resolve(ui.focus, ui.buildingRoom).room?.floor ?? metropolisFloor(initial, ui.selected);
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
    pick: ({ x, y }) => { const actor = live.actorAt(x, y); return live.districtAt(x, y) || actor?.vehicleId || actor?.id || (camera && placeAt(mesh, camera, x, y, overlay)) || null; },
    focus: id => go(id, null, null, false),
    follow(id) {
      const destination = destinations.find(p => p.id === id);
      return !!destination && go(id, ui.selected);
    },
    memory: painter.memory,
    setLiveFrame(frame, animate) { live.set(frame, animate, follow.sync); finder.refresh(); },
    dispose() {
      abort.abort();
      finder.dispose();
      live.dispose();
      painter.dispose();
    },
  };
}
