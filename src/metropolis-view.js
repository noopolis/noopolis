import { sceneArchitecture } from "./architecture-kits.js";
import { cameraFlight, framingPose } from "./camera-flight.js";
import { placeBounds, zoomAt } from "./city-cutaway.js";
import { cityFloorView } from "./city-floor-view.js";
import { cityLabels, citySymbols } from "./city-labels.js";
import { cityCamera, cityPainter, placeAt } from "./city-painter.js";
import { count } from "./elements.js";
import { metropolisFloor, metropolisLayout } from "./metropolis-layout.js";
import { metropolisMesh } from "./metropolis-streets.js";
import { cityHome } from "./orbit-camera.js";
import { bindOrbitInput } from "./orbit-input.js";
import { drawIcons, esc, icon } from "./visuals.js";

export function metropolisScene(project) {
  const architecture = sceneArchitecture(project);
  const layout = metropolisLayout(project, architecture);
  const mesh = metropolisMesh(layout, architecture === "roman");
  const height = [...mesh.owners.values()].reduce((tallest, owner) => Math.max(tallest, owner.max[1]), 2.8);
  return { ...layout, mesh, height };
}

function districtBounds(city, id) {
  const blocks = city.blocks.filter(block => block.district === id && block.sites.length);
  if (!blocks.length) return city.bounds;
  return [
    Math.min(...blocks.map(b => b.x - b.width / 2 - 1)),
    Math.max(...blocks.map(b => b.x + b.width / 2 + 1)),
    Math.min(...blocks.map(b => b.z - b.depth / 2 - 1)),
    Math.max(...blocks.map(b => b.z + b.depth / 2 + 1)),
  ];
}

export function mountMetropolis(canvas, project, ui, inspect, actions) {
  const city = metropolisScene(project);
  const { buildings, places, memberships, districts, mesh } = city;
  const space = canvas.parentElement, pane = space.parentElement, stage = pane.parentElement;
  const layer = space.querySelector(".orbit-nodes"), tools = stage.querySelector(".orbit-tools");
  const badge = stage.querySelector("[data-zoom]");
  const heading = pane.closest(".map-panel").querySelector(".canvas-heading");
  const breadcrumb = pane.querySelector(".orbit-path");
  pane.classList.add("city-pane");
  const districtViews = new Map([...districts].map(([id, district]) => [
    id, { ...district, bounds: districtBounds(city, id) },
  ]));
  const navMarkup = (id, name, person) =>
    '<button type="button" data-metro-go="' + esc(id) + '"' +
    (person ? ' data-metro-person="' + esc(person) + '"' : "") + '>' + esc(name) + "</button>";
  const toolbar = document.createElement("div");
  toolbar.className = "city-toolbar";
  const options = [...districtViews.values()].map(district =>
    '<optgroup label="' + esc(district.name) + '">' +
    (district.id === project.id ? "" : '<option value="' + esc(district.id) + '">' +
      esc(district.name) + " district</option>") +
    district.places.map(p => '<option value="' + esc(p.id) + '">' + esc(p.name) + "</option>").join("") +
    "</optgroup>").join("");
  toolbar.innerHTML =
    (options ? '<label class="city-locator">' + icon("compass") +
      '<select aria-label="Find a place"><option value="">Find a place</option>' +
      options + "</select></label>" : "") +
    '<button type="button" data-city-plan aria-pressed="' + !!ui.cityPlan + '">' + icon("grid") +
    "Street plan</button>";
  pane.append(toolbar);
  const locator = toolbar.querySelector("select"), planToggle = toolbar.querySelector("[data-city-plan]");
  drawIcons(toolbar);
  const travel = document.createElement("div");
  const tip = document.createElement("output");
  tip.className = "city-tip";
  tip.hidden = true;
  space.append(tip);
  const abort = new AbortController(), { signal } = abort;
  const painter = cityPainter(canvas, mesh), flight = cameraFlight(signal);
  const floors = cityFloorView(space, ui, mesh, draw, signal, visitUnit);
  let camera, overlay, target, site, district, positionLabels;
  let scopeBounds = city.bounds, scopeHeight = city.height, destinations = [];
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
      '<button type="button" data-city-go="' + esc(p.id) + '" data-metro-go="' + esc(p.id) +
      '" data-metro-person="' + esc(person.id) + '">' + icon(citySymbols[p.kind]) +
      "<span>" + esc(p.name) + "</span>" + icon("right") + "</button>").join("");
    pane.append(travel);
    drawIcons(travel);
  }

  function setScope(id, building) {
    site = places.get(id);
    target = building || site?.building;
    district = districtViews.get(site?.district || target?.district || id);
    if (district?.id === project.id) district = null;
    ui.cityScope = site?.id || district?.id || project.id;
    ui.cityTarget = target?.id || null;
    pane.dataset.cityScope = ui.cityScope;
    scopeBounds = target ? placeBounds(target) : district?.bounds || city.bounds;
    scopeHeight = target ? target.shell.base + target.shell.height + 1.8 : city.height;
    const districtBuildings = [...buildings.values()].filter(p => !district || p.district === district.id);
    const name = site?.name || target?.name || district?.name || project.name;
    heading.textContent = name;
    const summary = site
      ? [count(site.members.length, site.kind === "house" ? "resident" : "agent"),
          target.unitSites.length > 1 ? "Floor " + (site.floor + 1) : count(target.plan.floors.length, "floor")]
      : [count(new Set(districtBuildings.flatMap(p => p.members.map(person => person.id))).size, "agent"),
          count(districtBuildings.length, "building")];
    heading.closest("header").querySelector("p").textContent = summary.join(" · ");
    space.setAttribute("aria-label", target ? name + " floor plan" : name + " city map. Choose a building to look inside.");
    breadcrumb.hidden = !target && !district;
    breadcrumb.innerHTML = [
      navMarkup(project.id, project.name),
      ...(district && target ? [navMarkup(district.id, district.name)] : []),
      '<span aria-current="page">' + esc(name) + "</span>",
    ].join(icon("right"));
    drawIcons(breadcrumb);
    if (locator) locator.value = site?.id || district?.id || "";
    planToggle.lastChild.textContent = target ? "Floor plan" : "Street plan";
    updateSelection();
    positionLabels = cityLabels(layer, project, ui, { places: buildings, districts: districtViews },
      !target && !district, districtBuildings);
  }

  function visitUnit(building, index) {
    if (building.use !== "apartments") return;
    const unit = building.unitSites[index];
    if (!unit || site === unit) return;
    ui.focus = unit.id;
    setScope(unit.id);
    actions.visitScene?.(unit.id, "metropolis");
    const member = unit.members.some(person => person.id === ui.selected);
    inspect(member ? ui.selected : unit.id, false, !!ui.inspectorOpen, true);
  }

  function floorIndex() {
    return target && ui.cityFloorPlace === target.id
      ? Math.max(0, Math.min(ui.cityFloor || 0, target.plan.floors.length - 1))
      : 0;
  }
  function makeCamera(state, bounds, height, anchor = state.cityAnchor) {
    const w = space.clientWidth, h = space.clientHeight;
    if (!target) return cityCamera(bounds, height, state, w, h, state.cityPlan, anchor);
    const level = state === ui ? floors.cameraFloor(target, floorIndex()) : floorIndex();
    const { x, z, shell } = target;
    const y = shell.base + shell.height / target.plan.floors.length * (level + .38);
    const pivot = anchor || [x, y, z];
    const [l, r, near, far] = bounds;
    const frame = [];
    for (const xx of [l, r]) for (const zz of [near, far])
      for (const yy of [y - 1.2, y + 1.2]) frame.push([xx, yy, zz]);
    return cityCamera(bounds, height, state, w, h, state.cityPlan, pivot, frame);
  }

  function draw() {
    const w = space.clientWidth, h = space.clientHeight;
    if (!w || !h) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.round(w * ratio), height = Math.round(h * ratio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    camera = makeCamera(ui, scopeBounds, scopeHeight);
    overlay = floors.drawFloor(target, floorIndex(), camera);
    const inside = overlay?.amount > .72 ? overlay.inside : null;
    pane.dataset.cutaway = overlay?.id || "";
    pane.dataset.cutDepth = String(overlay?.amount || 0);
    painter.draw(camera, ratio, overlay);
    const occupied = positionLabels(camera, w, h, inside);
    floors.landings(camera, [overlay?.stairs], occupied);
    badge.textContent = Math.round(ui.zoom * 100) + "%";
  }

  function go(id, personId, building) {
    if (!camera || (!building && !places.has(id) && !districtViews.has(id) && id !== project.id)) return false;
    const destination = places.get(id);
    const next = building || destination?.building;
    const from = camera;
    const before = space.getBoundingClientRect();
    const focusOnMap = space.contains(document.activeElement);
    flight.cancel();
    tip.hidden = true;
    ui.cityPlan = false;
    planToggle.setAttribute("aria-pressed", "false");
    tools.hidden = false;
    syncTools();
    const level = destination ? metropolisFloor(destination, personId) : 0;
    const local = !!building || actions.sameSkin(id);
    function enter() {
      ui.focus = id;
      if (!local && next?.childSkin) ui.floorEntry = { id, index: level };
      if (local) actions.visitScene?.(id === project.id ? null : id, "metropolis");
      inspect(personId || id, false, !!next && !building, local);
    }
    if (local) {
      Object.assign(ui, { cityAnchor: null, cityFloorPlace: next?.id, cityFloor: level });
      setScope(id, building);
      enter();
    } else {
      inspect(personId || id, false, true, true);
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

  function open(id) {
    if (floors.open(id)) return;
    if (project.people.some(p => p.id === id)) return inspect(id, true);
    const building = buildings.get(id);
    if (building && !places.has(id)) {
      const unit = building.unitSites[0];
      if (unit) go(unit.id);
      else go(project.id, null, building);
    } else go(id);
  }
  function up() {
    if (!target && !district) return false;
    return go(target && district ? district.id : project.id);
  }
  function fit() {
    if (target || district) go(project.id);
    else {
      flight.cancel();
      Object.assign(ui, cityHome, { cityAnchor: null, zoom: 1, orbitPan: { x: 0, y: 0 } });
      draw();
    }
  }
  function zoom(delta, pivot) {
    if (!camera) return;
    flight.cancel();
    zoomAt(ui, Math.max(.55, Math.min(target ? 3.2 : 5.4,
      ui.zoom + delta * (pivot ? 1 : ui.zoom))), camera, pivot);
    draw();
  }
  const syncTools = bindOrbitInput(space, ui, tools, {
    draw, open, up, zoom, fit, interrupt: flight.cancel, panOnly: () => ui.cityPlan,
  }, signal);
  tools.hidden = !!ui.cityPlan;

  pane.addEventListener("click", event => {
    const nav = event.target.closest("[data-metro-go]");
    if (nav) return go(nav.dataset.metroGo, nav.dataset.metroPerson);
    if (event.target.closest("[data-city-plan]")) {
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
    const id = placeAt(mesh, camera, x, y, overlay);
    if (id && id !== target?.id) open(id);
  }, { signal });
  locator?.addEventListener("change", () => go(locator.value || project.id), { signal });
  let hoverFrame;
  space.addEventListener("pointermove", event => {
    cancelAnimationFrame(hoverFrame);
    if (target || event.buttons || event.pointerType === "touch" || event.target.closest("button")) {
      tip.hidden = true;
      return;
    }
    const { x, y } = localPoint(event);
    hoverFrame = requestAnimationFrame(() => {
      const p = camera && buildings.get(placeAt(mesh, camera, x, y));
      tip.hidden = !p;
      if (!p) return;
      tip.textContent = p.name + " · " + (p.unitSites.length > 1 ? count(p.unitSites.length, "household")
        : count(p.members.length, "agent"));
      tip.style.left = Math.max(4, Math.min(space.clientWidth - tip.offsetWidth - 4, x + 12)) + "px";
      tip.style.top = Math.max(0, y - 32) + "px";
    });
  }, { signal });
  space.addEventListener("pointerleave", () => {
    cancelAnimationFrame(hoverFrame);
    tip.hidden = true;
  }, { signal });

  space.addEventListener("dragover", event => {
    if (actions.drop && event.dataTransfer.types.includes("application/x-noopolis")) event.preventDefault();
  }, { signal });
  space.addEventListener("drop", event => {
    const payload = event.dataTransfer.getData("application/x-noopolis");
    if (!actions.drop || !payload) return;
    event.preventDefault();
    const { x, y } = localPoint(event);
    const hit = event.target.closest("[data-orbit-id]")?.dataset.orbitId ||
      (camera && placeAt(mesh, camera, x, y, overlay));
    const ground = target?.use === "apartments" && hit === target.id ? site : buildings.get(hit)?.unitSites[0];
    const group = ground?.id || site?.id || district?.id || project.rootGroupId || project.id;
    if (payload.startsWith("preset:")) actions.dropPreset(payload.slice(7), group === project.id ? null : group);
    else if (payload.startsWith("asset:")) actions.dropAsset(payload.slice(6), group);
    else if (payload.startsWith("skin:")) actions.dropSkin(payload.slice(5), group);
    else actions.drop(payload, project.people.some(p => p.id === hit) ? hit : group);
  }, { signal });

  const initial = places.get(ui.focus) || (ui.focus === project.id ? places.get(project.rootGroupId) : null);
  const previous = places.get(actions.previousOwner);
  if (initial && ui.cityScope !== initial.id) {
    ui.cityFloorPlace = initial.building.id;
    ui.cityFloor = metropolisFloor(initial, ui.selected);
  }
  setScope(initial?.id || ui.focus);
  draw();
  if (previous && camera && previous !== initial) {
    const from = cityCamera(placeBounds(previous.building), previous.building.shell.height, ui, camera.w, camera.h);
    const pose = framingPose(ui, from, camera, camera.fit);
    flight.start(t => { pose(t); draw(); });
  }

  return {
    draw, resize: draw, select: updateSelection, fit, zoom,
    follow(id) {
      const destination = destinations.find(p => p.id === id);
      return !!destination && go(id, ui.selected);
    },
    dispose() {
      abort.abort();
      cancelAnimationFrame(hoverFrame);
      painter.dispose();
    },
  };
}
