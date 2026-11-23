import { sceneUrl } from "./routes.js";
import { cityLayout } from "./city-layout.js";
import { civicStyles } from "./city-architecture.js";
import { streetMesh } from "./city-blocks.js";
import { cutawayAmount, cutawayBuilder, placeBounds, pivotOn, zoomAt } from "./city-cutaway.js";
import { cityCamera, cityPainter, placeAt } from "./city-painter.js";
import { bindOrbitInput } from "./orbit-input.js";
import { count } from "./elements.js";
import { cityLabels, citySymbols as symbols } from "./city-labels.js";
import { drawIcons, esc, icon } from "./visuals.js";

const noun = { house: "home", school: "school", office: "workplace" };

export function mountCity(canvas, s, u, inspect, actions) {
  const city = cityLayout(s),
    standalone = city.places.get(s.rootGroupId);
  const place = city.places.get(u.focus) ?? (u.focus === s.id ? standalone : undefined);
  const district = city.districts.get(place?.district || u.focus);
  const currentDistrict = district?.id !== s.id ? district : null;
  const floorOf = (p) =>
    p && (u.cityFloorPlace === p.id || (!u.cityFloorPlace && place === p))
      ? Math.max(0, Math.min(u.cityFloor || 0, p.plan.floors.length - 1))
      : 0;
  const mesh = streetMesh(city),
    cutaway = cutawayBuilder(mesh);
  const bounds = place ? placeBounds(place) : currentDistrict?.bounds || city.bounds;
  const scope = place?.id || currentDistrict?.id || s.id;
  if (u.cityScope !== scope) Object.assign(u, { cityScope: scope, cityAnchor: null, cityTarget: place?.id });
  const space = canvas.parentElement,
    pane = space.parentElement,
    stage = pane.parentElement;
  pane.classList.add("city-pane");
  pane.dataset.cityScope = place?.id || currentDistrict?.id || s.id;
  space.setAttribute(
    "aria-label",
    place ? place.name + " floor plan" : s.name + " city map. Choose a building to look inside.",
  );
  const layer = space.querySelector(".orbit-nodes"),
    tools = stage.querySelector(".orbit-tools");
  const crumb = pane.querySelector(".orbit-path"),
    badge = stage.querySelector("[data-zoom]");
  const heading = stage.parentElement.querySelector(".canvas-heading"),
    summary = heading.closest("header").querySelector("p");
  const whole = !(place || currentDistrict),
    places = [...city.places.values()];
  const sectionPlaces = currentDistrict?.places || places;
  const homes = sectionPlaces.filter((p) => p.kind === "house");
  const population = new Set((homes.length ? homes : sectionPlaces).flatMap((p) => p.members.map((a) => a.id)));
  const placeCounts = new Map(Object.values(noun).map(name => [name, 0]));
  for (const p of sectionPlaces) {
    const type = civicStyles[p.use]?.noun || noun[p.kind];
    placeCounts.set(type, (placeCounts.get(type) || 0) + 1);
  }
  heading.textContent = place?.name || currentDistrict?.name || s.name;
  summary.textContent = place
    ? [
        count(
          place.members.length,
          place.kind === "house" ? "resident" : "person",
          place.kind === "house" ? "residents" : "people",
        ),
        place.kind === "house" ? count(place.plan.bedrooms, "bedroom") : count(place.plan.desks, "desk"),
        count(place.plan.floors.length, "floor"),
      ].join(" · ")
    : [
        ...[...placeCounts].filter(([, n]) => n).map(([name, n]) => count(n, name)),
        count(population.size, homes.length ? "resident" : "person", homes.length ? "residents" : "people"),
      ].join(" · ");

  const toolbar = document.createElement("div");
  toolbar.className = "city-toolbar";
  const to = (id, name) => '<button type="button" data-city-go="' + esc(id) + '">' + esc(name) + "</button>";
  crumb.hidden = whole || !!standalone;
  crumb.innerHTML = [
    to(s.id, s.name),
    ...(currentDistrict ? [to(currentDistrict.id, currentDistrict.name)] : []),
    ...(place ? ['<span aria-current="page">' + esc(place.name) + "</span>"] : []),
  ].join(icon("right"));
  if (!place && currentDistrict) crumb.lastElementChild?.setAttribute("aria-current", "page");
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
    '<select aria-label="Building floor" hidden></select>' +
    '<button type="button" data-city-plan aria-pressed="' +
    !!u.cityPlan +
    '">' +
    icon("grid") +
    (place ? "Floor plan" : "Street plan") +
    "</button>";
  pane.append(toolbar);
  const travel = document.createElement("div");
  const selectedPlace = city.places.get(u.cityTarget) || place;
  const selected = selectedPlace?.members.find((p) => p.id === u.selected);
  const destinations = selected ? places.filter((p) => p !== selectedPlace && p.members.includes(selected)) : [];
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
  }
  const tip = document.createElement("output");
  tip.className = "city-tip";
  tip.hidden = true;
  space.append(tip);
  drawIcons(pane);
  const painter = cityPainter(canvas, mesh),
    abort = new AbortController(),
    { signal } = abort;
  const positionLabels = cityLabels(layer, s, u, city, whole, sectionPlaces);
  let camera,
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
      yaw: -0.65,
      tilt: 0.64,
    });
  }
  function go(id, personId) {
    const next = city.places.get(id),
      area = city.districts.get(id);
    if (!next && !area && id !== s.id) return;
    u.focus = id;
    u.cityFloorPlace = id;
    u.cityFloor =
      personId && next
        ? Math.max(
            0,
            next.plan.floors.findIndex((rooms) => rooms.some((r) => r.people.some((p) => p.id === personId))),
          )
        : 0;
    // Explicit navigation frames the destination on its street.
    u.cityPlan = false;
    if (u.cityPreviousTool) {
      u.orbitTool = u.cityPreviousTool;
      u.cityPreviousTool = null;
    }
    resetCamera();
    history.replaceState(null, "", sceneUrl(id === s.id ? null : id));
    inspect(personId || id, false, !!next);
  }
  function open(id) {
    if (s.people.some((p) => p.id === id)) return inspect(id, true);
    if (city.places.has(id) || city.districts.has(id)) go(id);
  }
  function up() {
    if (standalone || whole) return false;
    go(place && currentDistrict ? currentDistrict.id : s.id);
    return true;
  }
  function fit() {
    resetCamera();
    if (!standalone && !whole) go(s.id);
    else draw();
  }
  function zoom(delta, pivot, target) {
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
    const height = place
      ? place.shell.base + (place.shell.height / place.plan.floors.length) * (floorOf(place) + 0.7)
      : 5.1;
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
    overlay = cutaway(target, level, target?.childSkin ? 0 : cutawayAmount(target, camera), u.cityPlan ? 0 : u.yaw);
    pane.dataset.cutaway = overlay?.id || "";
    pane.dataset.cutDepth = String(overlay?.amount || 0);
    const floorSelect = toolbar.querySelector('[aria-label="Building floor"]');
    const floors = target?.plan.floors.length || 0;
    floorSelect.hidden = !(overlay?.amount > 0.72 && floors > 1);
    if (!floorSelect.hidden && floorSelect.dataset.place !== target.id) {
      floorSelect.innerHTML = target.plan.floors
        .map((_, i) => '<option value="' + i + '">Floor ' + (i + 1) + " / " + floors + "</option>")
        .join("");
      floorSelect.dataset.place = target.id;
    }
    if (!floorSelect.hidden) floorSelect.value = String(level);
    painter.draw(camera, ratio, overlay);
    positionLabels(camera, w, h, overlay?.amount > 0.72 ? overlay.inside : null);
    badge.textContent = Math.round(u.zoom * 100) + "%";
  }
  function setPlan(value) {
    u.cityPlan = value;
    if (value) {
      u.cityPreviousTool = u.orbitTool;
      tools.querySelector('[data-orbit-tool="pan"]').click();
    } else {
      tools.querySelector('[data-orbit-tool="' + (u.cityPreviousTool === "pan" ? "pan" : "orbit") + '"]').click();
      u.cityPreviousTool = null;
    }
    tools.hidden = value;
    toolbar.querySelector("[data-city-plan]").setAttribute("aria-pressed", String(value));
    const hint = stage.querySelector(".gesture-hint");
    hint.innerHTML = (value ? "Drag to pan" : "Hold ⌘ to pan") + "<i></i>Scroll to zoom";
    u.cityAnchor = null;
    u.zoom = 1;
    u.orbitPan = { x: 0, y: 0 };
    draw();
  }
  bindOrbitInput(space, u, tools, { draw, open, up, zoom, fit }, signal);
  tools.hidden = !!u.cityPlan;
  function handleClick(e) {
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
    if (id && id !== place?.id && id !== currentDistrict?.id && id !== s.id) open(id);
  }
  pane.addEventListener("click", handleClick, { signal });
  toolbar.addEventListener(
    "change",
    (e) => {
      if (e.target.getAttribute("aria-label") === "Building floor") {
        u.cityFloorPlace = e.target.dataset.place;
        u.cityFloor = Number(e.target.value);
        const current = city.places.get(u.cityFloorPlace);
        if (u.cityAnchor && current)
          u.cityAnchor = [
            current.x,
            current.shell.base + ((u.cityFloor + 0.3) * current.shell.height) / current.plan.floors.length,
            current.z,
          ];
        draw();
      } else if (e.target.value) go(e.target.value);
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
  draw();
  return {
    draw,
    resize: draw,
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
