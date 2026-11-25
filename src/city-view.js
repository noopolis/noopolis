import { sceneUrl } from "./routes.js";
import { cityLayout } from "./city-layout.js";
import { cameraFlight, framingPose } from "./camera-flight.js";
import { cityScope, showCityScope } from "./city-scope.js";
import { streetMesh } from "./city-blocks.js";
import { pivotOn, zoomAt } from "./city-cutaway.js";
import { cityCamera, cityPainter, placeAt } from "./city-painter.js";
import { bindOrbitInput } from "./orbit-input.js";
import { cityHome } from "./orbit-camera.js";
import { count } from "./elements.js";
import { cityLabels, citySymbols as symbols } from "./city-labels.js";
import { cityFloorView } from "./city-floor-view.js";
import { cityTour } from "./city-tour.js";
import { drawIcons, esc, icon } from "./visuals.js";

export function mountCity(canvas, s, u, inspect, actions) {
  const city = cityLayout(s),
    standalone = city.places.get(s.rootGroupId);
  const mesh = streetMesh(city);
  const places = [...city.places.values()];
  let scope = cityScope(city, s, u.focus);
  let { place, currentDistrict, bounds, whole, sectionPlaces } = scope;
  const floorOf = (p) =>
    p && (u.cityFloorPlace === p.id || (!u.cityFloorPlace && place === p))
      ? Math.max(0, Math.min(u.cityFloor || 0, p.plan.floors.length - 1))
      : 0;
  if (u.cityScope !== scope.id) Object.assign(u, { cityScope: scope.id, cityAnchor: null, cityTarget: place?.id });
  const space = canvas.parentElement,
    pane = space.parentElement,
    stage = pane.parentElement;
  pane.classList.add("city-pane");
  const layer = space.querySelector(".orbit-nodes"),
    tools = stage.querySelector(".orbit-tools");
  const badge = stage.querySelector("[data-zoom]");
  const toolbar = document.createElement("div");
  toolbar.className = "city-toolbar";
  const options = [...city.districts.values()]
    .map(
      (d) =>
        '<optgroup label="' +
        esc(d.name) +
        '">' +
        (d.id !== s.id ? '<option value="' + esc(d.id) + '">' + esc(d.name) + " district</option>" : "") +
        d.places.map((p) => '<option value="' + esc(p.id) + '">' + esc(p.name) + "</option>").join("") +
        "</optgroup>",
    )
    .join("");
  toolbar.innerHTML =
    (!standalone
      ? '<label class="city-locator">' +
        icon("compass") +
        '<select aria-label="Find a place"><option value="">Find a place</option>' +
        options +
        "</select></label>"
      : "") +
    '<button type="button" data-city-plan aria-pressed="' +
    !!u.cityPlan +
    '">' +
    icon("grid") +
    "Street plan" +
    "</button>";
  pane.append(toolbar);
  const travel = document.createElement("div");
  let selected, destinations;
  function updateSelection() {
    const selectedPlace = city.places.get(u.cityTarget) || place;
    selected = selectedPlace?.members.find((p) => p.id === u.selected);
    destinations = selected ? places.filter((p) => p !== selectedPlace && p.members.includes(selected)) : [];
    travel.remove();
    if (destinations.length) {
      travel.className = "city-connections";
      travel.innerHTML = destinations
        .map(
          (p) =>
            '<button type="button" data-city-go="' +
            esc(p.id) +
            '" data-city-person="' +
            esc(selected.id) +
            '">' +
            icon(symbols[p.kind]) +
            "<span>" +
            esc(p.name) +
            "</span>" +
            icon("right") +
            "</button>",
        )
        .join("");
      travel.setAttribute("aria-label", "Other places for " + selected.name);
      pane.append(travel);
      drawIcons(travel);
    }
  }
  updateSelection();
  const tip = document.createElement("output");
  tip.className = "city-tip";
  tip.hidden = true;
  space.append(tip);
  drawIcons(pane);
  const painter = cityPainter(canvas, mesh),
    abort = new AbortController(),
    { signal } = abort;
  const flight = cameraFlight(signal);
  let positionLabels, tourEvents;
  signal.addEventListener("abort", () => tourEvents?.abort(), { once: true });
  const floors = cityFloorView(space, u, mesh, draw, signal);
  let camera,
    tour,
    overlay,
    pending = 0,
    lastHover = null;
  const point = (e) => {
    const b = space.getBoundingClientRect();
    return { x: e.clientX - b.left, y: e.clientY - b.top };
  };
  function resetCamera() {
    Object.assign(u, {
      cityAnchor: null,
      cityTarget: place?.id,
      zoom: 1,
      orbitPan: { x: 0, y: 0 },
      ...cityHome,
    });
  }
  function showScope(next) {
    scope = next;
    ({ place, currentDistrict, bounds, whole, sectionPlaces } = scope);
    u.cityScope = scope.id;
    showCityScope(space, s, scope, standalone, toolbar);
    positionLabels = cityLabels(layer, s, u, city, whole, sectionPlaces);
    tourEvents?.abort();
    tour = null;
    delete pane.dataset.tour;
    if (!place) {
      tourEvents = new AbortController();
      tour = cityTour({
        pane, toolbar, state: u, bounds, places: sectionPlaces, camera: () => camera, draw,
        signal: tourEvents.signal, autoplay: whole && u.focus === u.societyId && !u.shelf,
      });
    }
  }
  function heightOf(p, floor) {
    return p ? p.shell.base + (p.shell.height / p.plan.floors.length) * (floor + 0.7) : 5.1;
  }
  function go(id, personId, home = false) {
    if (!camera || (!city.places.has(id) && !city.districts.has(id) && id !== s.id)) return;
    const target = cityScope(city, s, id), next = target.place, from = camera;
    const before = space.getBoundingClientRect();
    const focusedOnMap = space.contains(document.activeElement);
    const level = next && overlay?.id === id && overlay.amount > 0.72 ? floorOf(next) : null;
    const local = actions.sameSkin(id);
    flight.cancel();
    tour?.stop();
    tip.hidden = true;
    u.cityFloorPlace = id;
    u.cityFloor = personId && next ? Math.max(0, next.plan.floors.findIndex(rooms =>
      rooms.some(r => r.people.some(p => p.id === personId)))) : level ?? 0;
    u.cityTarget = next?.id;
    u.cityPlan = false;
    if (home) Object.assign(u, cityHome);
    syncTools();
    tools.hidden = false;
    toolbar.querySelector("[data-city-plan]").setAttribute("aria-pressed", "false");
    function enter() {
      u.focus = id;
      if (!local && next?.childSkin && (level !== null || personId))
        u.floorEntry = { id, index: u.cityFloor };
      history.replaceState(null, "", sceneUrl(id === s.id ? null : id));
      inspect(personId || id, false, !!next, local);
    }
    if (local) {
      u.focus = id;
      u.cityAnchor = null;
      showScope(target);
      updateSelection();
      enter();
    } else {
      inspect(personId || id, false, !!next, true);
    }
    const after = space.getBoundingClientRect();
    const w = space.clientWidth || from.w, h = space.clientHeight || from.h;
    const end = cityCamera(target.bounds, heightOf(next, u.cityFloor), u, w, h);
    const baseFit = local ? end.fit : cityCamera(bounds, heightOf(place, floorOf(place)), u, w, h).fit;
    if (!local) u.cityAnchor = end.center;
    const pose = framingPose(u, from, end, baseFit, before.left - after.left, before.top - after.top);
    flight.start(t => { pose(t); draw(); }, local ? undefined : enter);
    if (focusedOnMap && document.activeElement === document.body) space.focus({ preventScroll: true });
  }
  function open(id) {
    if (floors.open(id)) return;
    if (s.people.some((p) => p.id === id)) return inspect(id, true);
    if (city.places.has(id) || city.districts.has(id)) go(id);
  }
  function up() {
    if (standalone || whole) return false;
    go(place && currentDistrict ? currentDistrict.id : s.id);
    return true;
  }
  function fit() {
    flight.cancel();
    tour?.stop();
    if (!standalone && !whole) go(s.id, null, true);
    else { resetCamera(); draw(); }
  }
  function zoom(delta, pivot, target) {
    flight.cancel();
    tour?.stop();
    if (!camera) return;
    const p = pivot || { x: camera.w / 2, y: camera.h / 2 };
    const id = target || placeAt(mesh, camera, p.x, p.y, overlay);
    const next =
      city.places.get(id) || (overlay?.inside.seats.some((n) => n.p.id === id) && city.places.get(overlay.id));
    if (next && delta > 0 && (!u.cityAnchor || u.cityTarget !== next.id)) {
      u.cityTarget = next.id;
      pivotOn(camera, u, [next.x, next.shell.base + 0.35, next.z]);
    }
    const fullFit = cityCamera(city.bounds, 5.1, u, camera.w, camera.h, u.cityPlan).fit;
    const scale = Math.max(
      (0.48 * fullFit) / camera.fit,
      Math.min(Math.max(3, 320 / camera.fit), u.zoom + delta * (pivot ? 1 : u.zoom)),
    );
    zoomAt(u, scale, camera, p);
    draw();
  }
  function draw() {
    const w = space.clientWidth,
      h = space.clientHeight,
      ratio = Math.min(window.devicePixelRatio || 1, 2);
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
    }
    const cameraLevel = floors.cameraFloor(place, floorOf(place));
    const height = heightOf(place, cameraLevel);
    camera = cityCamera(bounds, height, u, w, h, u.cityPlan, u.cityAnchor);
    let target = city.places.get(u.cityTarget) || place;
    const centerDistance = (p) => {
      const q = camera.project([p.x, p.shell.base, p.z]);
      return Math.hypot(q.x - w / 2, q.y - h / 2);
    };
    if (!target || centerDistance(target) > Math.hypot(w, h) * 0.66)
      target = places.reduce((best, p) => (!best || centerDistance(p) < centerDistance(best) ? p : best), null);
    if (target && centerDistance(target) > Math.hypot(w, h) * 0.73) target = null;
    const level = floorOf(target);
    overlay = floors.drawFloor(target, level, camera);
    pane.dataset.cutaway = overlay?.id || "";
    pane.dataset.cutDepth = String(overlay?.amount || 0);
    painter.draw(camera, ratio, overlay);
    const occupied = positionLabels(camera, w, h, overlay?.amount > 0.72 ? overlay.inside : null);
    floors.landings(camera, [overlay?.stairs], occupied);
    badge.textContent = Math.round(u.zoom * 100) + "%";
    tour?.ready();
  }
  function setPlan(value) {
    flight.cancel();
    u.cityPlan = value;
    syncTools();
    tools.hidden = value;
    toolbar.querySelector("[data-city-plan]").setAttribute("aria-pressed", String(value));
    u.cityAnchor = null;
    u.zoom = 1;
    u.orbitPan = { x: 0, y: 0 };
    draw();
  }
  const syncTools = bindOrbitInput(space, u, tools, { draw, open, up, zoom, fit, interrupt: flight.cancel, panOnly: () => u.cityPlan }, signal);
  tools.hidden = !!u.cityPlan;
  function handleClick(e) {
    if (e.target.closest("[data-city-tour-button]")) flight.cancel();
    const nav = e.target.closest("[data-city-go]");
    if (nav) {
      go(nav.dataset.cityGo, nav.dataset.cityPerson);
      return;
    }
    if (e.target.closest("[data-city-plan]")) {
      setPlan(!u.cityPlan);
      return;
    }
    if (e.defaultPrevented || !space.contains(e.target) || e.target.closest("button") || !camera) return;
    const { x, y } = point(e),
      id = placeAt(mesh, camera, x, y, overlay);
    if (id && id !== s.id) open(id);
  }
  pane.addEventListener("click", handleClick, { signal });
  toolbar.addEventListener(
    "change",
    (e) => {
      if (e.target.value) go(e.target.value);
    },
    { signal },
  );
  space.addEventListener(
    "pointermove",
    (e) => {
      cancelAnimationFrame(pending);
      if (e.buttons || e.pointerType === "touch" || place || e.target.closest("button")) {
        tip.hidden = true;
        return;
      }
      const { x, y } = point(e);
      pending = requestAnimationFrame(() => {
        const id = camera && placeAt(mesh, camera, x, y, overlay),
          p = city.places.get(id);
        tip.hidden = !p;
        if (!p) return;
        if (lastHover !== id) {
          tip.textContent = p.name + " · " + count(p.members.length, "member");
          lastHover = id;
        }
        tip.style.left = Math.max(4, Math.min(space.clientWidth - tip.offsetWidth - 4, x + 12)) + "px";
        tip.style.top = Math.max(0, y - 32) + "px";
      });
    },
    { signal },
  );
  space.addEventListener(
    "pointerleave",
    () => {
      cancelAnimationFrame(pending);
      tip.hidden = true;
    },
    { signal },
  );
  space.addEventListener(
    "dragover",
    (e) => {
      if (e.dataTransfer.types.includes("application/x-noopolis")) e.preventDefault();
    },
    { signal },
  );
  space.addEventListener(
    "drop",
    (e) => {
      const payload = e.dataTransfer.getData("application/x-noopolis");
      if (!payload) return;
      e.preventDefault();
      const { x, y } = point(e),
        hit =
          e.target.closest("[data-orbit-id]")?.dataset.orbitId || (camera && placeAt(mesh, camera, x, y, overlay));
      const at = city.places.get(hit),
        parent =
          place?.id ||
          at?.district ||
          (city.districts.has(hit) ? hit : currentDistrict?.id) ||
          s.rootGroupId ||
          null;
      if (payload.startsWith("preset:")) actions.dropPreset(payload.slice(7), parent === s.id ? null : parent);
      else if (payload.startsWith("asset:")) actions.dropAsset(payload.slice(6), hit || place?.id || s.id);
      else if (payload.startsWith("skin:")) actions.dropSkin(payload.slice(5), at?.id || place?.id || parent || s.id);
      else actions.drop(payload, hit || place?.id || parent || s.id);
    },
    { signal },
  );
  showScope(scope);
  // A nested interior has its own geometry. On the return trip, start at its
  // exterior in this city, then pull back into the requested neighborhood.
  const previous = actions.previousOwner;
  const w = space.clientWidth, h = space.clientHeight;
  if (w && h && previous && previous !== scope.id && (city.places.has(previous) || city.districts.has(previous))) {
    const origin = cityScope(city, s, previous);
    const from = cityCamera(origin.bounds, heightOf(origin.place, 0), u, w, h);
    const to = cityCamera(bounds, heightOf(place, floorOf(place)), u, w, h);
    const pose = framingPose(u, from, to, to.fit);
    flight.start(t => { pose(t); draw(); });
  } else draw();
  return {
    draw,
    resize: draw,
    select: updateSelection,
    follow(id) {
      if (!destinations.some((p) => p.id === id)) return false;
      go(id, selected.id);
      return true;
    },
    fit,
    zoom,
    dispose() {
      abort.abort();
      cancelAnimationFrame(pending);
      painter.dispose();
    },
  };
}
