import { cameraFlight, framingPose } from "./camera-flight.js";
import { placeBounds, pivotOn, roomBounds, zoomAt } from "./city-cutaway.js";
import { cityFloorView } from "./city-floor-view.js";
import { citySymbols } from "./city-labels.js";
import { cityCamera, cityPainter, placeAt } from "./city-painter.js";
import { count } from "./elements.js";
import { metropolisFloor } from "./metropolis-layout.js";
import { metropolisScene, neighborhoodScene } from "./street-models.js";
import { romanEmpireScene } from "./roman-empire-scene.js";
import { sceneKind } from "./scene-kind.js";
import { cityDescription } from "./city-scope.js";
import { cityTour } from "./city-tour.js";
import { streetNavigation, streetToolbar, streetWorldLabels } from "./street-world-navigation.js";
import { frameStreetLandmark, visitFoundPlace } from "./street-station-view.js";
import { createStreetPlaceFinder } from "./street-place-finder.js";
import { roomLocator } from "./street-rooms.js";
import { streetPlaybackView } from "./street-playback-view.js";
import { streetTooltip } from "./street-tooltip.js";
import { cityHome, romanEmpireHome } from "./orbit-camera.js";
import { bindOrbitInput } from "./orbit-input.js";
import { drawIcons, esc, icon } from "./visuals.js";

const models = { city: neighborhoodScene, metropolis: metropolisScene, "roman-empire": romanEmpireScene };

export function mountStreetWorld(canvas, project, ui, inspect, actions) {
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
  const positionLabels = streetWorldLabels(layer, project, ui, city, districtViews);
  const navMarkup = (id, name) =>
    '<button type="button" data-city-go="' + esc(id) + '" aria-label="Back to ' + esc(name) + '">' + esc(name) + "</button>";
  const { toolbar, finderButton, planToggle } = streetToolbar(pane, ui.cityPlan);
  const travel = document.createElement("div");
  const abort = new AbortController(), { signal } = abort;
  const showRooms = roomLocator(toolbar, ui, go, signal);
  const painter = cityPainter(canvas, mesh), flight = cameraFlight(signal);
  const inspectDriver = id => inspect(id, true, true, true);
  const live = streetPlaybackView(canvas, city, project, resolve, painter, toolbar, ui, draw, inspectDriver);
  const finder = createStreetPlaceFinder({pane, button:finderButton, city, project, getAgentPosition:live.agentPose,
    onOpen:() => { tour?.stop(); flight.cancel(); tip.hide(); },
    onChoose:entry => visitFoundPlace(entry, city, { open, go, inspect, showLandmark, agentPose:live.agentPose })});
  const floors = cityFloorView(space, ui, mesh, draw, signal, visitUnit);
  let camera, worldFit, overlay, target, site, district, room, tour, tourEvents, reframing = false;
  const tip = streetTooltip(space, signal, project, live.vehicleAt, (x, y) => {
    if (live.editingStreet || live.districtAt(x, y)) return "";
    const id = !target && camera && placeAt(mesh,camera,x,y,overlay), stop = city.transit?.stations.get(id);
    if (stop) return stop.name;
    const b = buildings.get(id);
    return b ? b.name + " · " + (b.unitSites.length > 1 ? count(b.unitSites.length, "household") : count(b.members.length, "agent")) : "";
  });
  live.onPaint(tip.refresh);
  signal.addEventListener("abort", () => tourEvents?.abort(), { once: true });
  let scopeBounds = city.bounds, scopeHeight = city.height, destinations = [], landmark;
  const localPoint = event => {
    const rect = space.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  function updateSelection() {
    const person = project.people.find(p => p.id === ui.selected);
    destinations = (memberships.get(person?.id) || []).filter(p => p !== site);
    travel.remove();
    if (!destinations.length) return;
    travel.className = "city-connections";
    travel.setAttribute("aria-label", "Other places for " + person.name);
    travel.innerHTML = destinations.map(p =>
      '<button type="button" data-city-go="' + esc(p.id) +
      '" data-city-person="' + esc(person.id) + '">' + icon(citySymbols[p.kind]) +
      "<span>" + esc(p.name) + "</span>" + icon("right") + "</button>").join("");
    pane.append(travel);
    drawIcons(travel);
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
    heading.closest("header").querySelector("p").textContent = mark ? (mark.mode ? "Public transport" : "Agent location") : target?.kind === "park" ? "Public park" : classic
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
    planToggle.title = planToggle.lastChild.textContent;
    updateSelection();
    tourEvents?.abort();
    tour = null;
    delete pane.dataset.tour;
    if (classic && !target && !mark) {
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
    }, !!target || !!landmark);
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
    tour?.stop();
    if (landmark) setScope(project.id);
    if (target || district) go(project.id);
    else {
      flight.cancel();
      Object.assign(ui, home, { cityAnchor: null, cityTarget: null, zoom: 1, orbitPan: { x: 0, y: 0 } });
      draw();
    }
  }
  function zoom(delta, pivot, id) {
    tour?.stop();
    if (!camera) return;
    flight.cancel();
    const at = pivot || { x: camera.w / 2, y: camera.h / 2 };
    const hit = delta > 0 && (id || live.districtAt(at.x, at.y) || placeAt(mesh, camera, at.x, at.y, overlay));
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
    draw: live.moveCamera, open, up, zoom, fit, interrupt: flight.cancel, panOnly: () => ui.cityPlan,
  }, signal);
  tools.hidden = !!ui.cityPlan;

  pane.addEventListener("click", event => {
    const nav = event.target.closest("[data-city-go]");
    if (nav) return go(nav.dataset.cityGo, nav.dataset.cityPerson);
    if (event.target.closest("[data-city-plan]")) {
      if (landmark) setScope(project.id);
      flight.cancel();
      ui.cityPlan = !ui.cityPlan;
      tools.hidden = ui.cityPlan;
      planToggle.setAttribute("aria-pressed", String(ui.cityPlan));
      syncTools();
      Object.assign(ui, { cityAnchor: null, zoom: 1, orbitPan: { x: 0, y: 0 } });
      draw();
      return;
    }
    if (event.defaultPrevented || !camera || event.target.closest("button") || !space.contains(event.target)) return;
    const { x, y } = localPoint(event);
    if (live.roadTap(x, y)) return;
    const neighborhood = live.districtAt(x, y);
    if (neighborhood) return open(neighborhood);
    const vehicle = live.vehicleAt(x, y);
    if (vehicle) return vehicle.service ? tip.showAt(x,y) : inspectDriver(vehicle.driver);
    const id = placeAt(mesh, camera, x, y, overlay);
    if (id && id !== target?.id) open(id);
  }, { signal });
  space.addEventListener("dragover", event => {
    if (actions.drop && event.dataTransfer.types.includes("application/x-noopolis")) event.preventDefault();
  }, { signal });
  space.addEventListener("drop", event => {
    const payload = event.dataTransfer.getData("application/x-noopolis");
    if (!actions.drop || !payload) return;
    event.preventDefault();
    const { x, y } = localPoint(event);
    const hit = event.target.closest("[data-orbit-id]")?.dataset.orbitId || live.districtAt(x, y) ||
      (camera && placeAt(mesh, camera, x, y, overlay));
    const ground = target?.use === "apartments" && hit === target.id ? site : buildings.get(hit)?.unitSites[0];
    const area = hit?.startsWith("@region/") ? hit.slice(8) : hit;
    const parent = site?.id || (classic ? ground?.district : ground?.id) || (districtViews.has(area) && area)
      || district?.id || project.rootGroupId || project.id;
    const group = ground?.id || (project.teams.some(t => t.id === hit) && hit) || parent;
    const entity = project.people.some(p => p.id === hit) ? hit : group;
    if (payload.startsWith("preset:")) actions.dropPreset(payload.slice(7), parent === project.id ? null : parent);
    else if (payload.startsWith("asset:")) actions.dropAsset(payload.slice(6), entity);
    else if (payload.startsWith("skin:")) actions.dropSkin(payload.slice(5), group);
    else actions.drop(payload, entity);
  }, { signal });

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
    focus: id => go(id, null, null, false),
    follow(id) {
      const destination = destinations.find(p => p.id === id);
      return !!destination && go(id, ui.selected);
    },
    setLiveFrame(frame, animate) { live.set(frame, animate); finder.refresh(); },
    dispose() {
      abort.abort();
      finder.dispose();
      live.dispose();
      painter.dispose();
    },
  };
}
