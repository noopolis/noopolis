import { summitScene } from "./summit-scene.js";
import { summitCamera } from "./summit-camera.js";
import { buildingLabels } from "./building-labels.js";
import { buildingLayout } from "./building-layout.js";
import { buildingMesh } from "./building-mesh.js";
import { cityCamera, cityPainter, placeAt } from "./city-painter.js";
import { zoomAt } from "./city-cutaway.js";
import { isometric } from "./orbit-camera.js";
import { bindOrbitInput } from "./orbit-input.js";
import { sceneUrl } from "./routes.js";
import { count } from "./elements.js";
import { drawIcons, esc, icon } from "./visuals.js";

function floorName(f, i) {
  const names = [...new Set(f.map((r) => r.name))];
  return "Floor " + (i + 1) + (names.length <= 2 ? " · " + names.join(" / ") : "");
}
export function mountBuilding(canvas, s, u, inspect, actions) {
  const b = buildingLayout(s),
    kind = b.summit ? "summit" : "building";
  const scoped = u.focus !== s.id && u.focus !== s.rootGroupId;
  const focus =
    b.rooms.find((r) => r.key === u.buildingRoom && r.groupId === u.focus) ||
    (scoped ? b.rooms.find((r) => r.groupId === u.focus) : null);
  const level = focus
    ? focus.floor
    : Math.max(0, Math.min(b.floors.length - 1, u.buildingFloor ?? b.floors.length - 1));
  const space = canvas.parentElement,
    pane = space.parentElement,
    stage = pane.parentElement;
  const layer = space.querySelector(".orbit-nodes"),
    tools = stage.querySelector(".orbit-tools"),
    crumb = pane.querySelector(".orbit-path");
  const heading = stage.parentElement.querySelector(".canvas-heading"),
    summary = heading.closest("header").querySelector("p");
  const badge = stage.querySelector("[data-zoom]");
  pane.classList.add("city-pane", "building-pane");
  pane.dataset.scene = kind;
  pane.dataset.floor = b.summit ? "all" : String(level + 1);
  space.setAttribute(
    "aria-label",
    s.name +
      (b.summit ? " summit hall" : " building") +
      ", " +
      (b.summit ? count(b.floors.length, "open floor") : floorName(b.floors[level], level)),
  );
  heading.textContent = focus?.title || s.name;
  summary.textContent = focus
    ? count(
        focus.people.length,
        focus.delegation ? "representative" : "person",
        focus.delegation ? "representatives" : "people",
      ) +
      " · Floor " +
      (level + 1)
    : [
        count(b.floors.length, "floor"),
        count(b.rooms.length, b.rooms.every((r) => r.delegation) ? "delegation room" : "room"),
        count(s.people.length, "person", "people"),
      ].join(" · ");
  const toolbar = document.createElement("div");
  toolbar.className = "city-toolbar building-toolbar";
  const options = b.floors
    .map(
      (floor, i) =>
        '<optgroup label="' +
        esc(floorName(floor, i)) +
        '">' +
        floor
          .map(
            (r) =>
              '<option value="' +
              esc(r.key) +
              '"' +
              (r === focus ? " selected" : "") +
              ">" +
              esc([...r.parents, r.title].join(" / ")) +
              "</option>",
          )
          .join("") +
        "</optgroup>",
    )
    .join("");
  toolbar.innerHTML =
    (!b.summit && b.floors.length > 1
      ? '<select aria-label="Building floor">' +
        b.floors
          .map(
            (f, i) =>
              '<option value="' +
              i +
              '"' +
              (i === level ? " selected" : "") +
              ">" +
              esc(floorName(f, i)) +
              "</option>",
          )
          .join("") +
        "</select>"
      : "") +
    '<label class="city-locator">' +
    icon("compass") +
    '<select aria-label="Find a room"><option value="">Find a room</option>' +
    options +
    "</select></label>" +
    '<button type="button" data-building-plan aria-pressed="' +
    !!u.cityPlan +
    '">' +
    icon("grid") +
    "Floor plan</button>";
  pane.append(toolbar);
  drawIcons(toolbar);
  crumb.hidden = !focus;
  if (focus)
    crumb.innerHTML =
      '<button type="button" data-building-back>' +
      esc(s.name) +
      "</button>" +
      icon("right") +
      '<span aria-current="page">' +
      esc([...focus.parents, focus.title].join(" / ")) +
      "</span>";
  drawIcons(crumb);
  const abort = new AbortController(),
    { signal } = abort;
  let scene,
    painter,
    position,
    geometryKey = "",
    cam;
  const summitNav = b.summit && summitCamera(u, b, draw);
  const roomByKey = new Map(b.rooms.map((r) => [r.key, r]));
  const roomFor = (id) => b.rooms.find((r) => r.groupId === id || r.people.some((p) => p.id === id));
  function resetCamera() {
    Object.assign(u, { zoom: 1, orbitPan: { x: 0, y: 0 }, ...isometric });
  }
  function navigate(room, person, chosenFloor = room?.floor ?? level) {
    u.focus = room?.groupId || s.id;
    u.buildingRoom = room?.key || null;
    u.buildingFloor = chosenFloor;
    if (summitNav) u.summitCamera = { ...u.summitCamera, pending: room?.key || "all" };
    else resetCamera();
    history.replaceState(null, "", sceneUrl(room?.groupId, kind));
    inspect(person || room?.groupId || b.root.id, false, !!room);
  }
  function up() {
    if (!focus) return false;
    navigate(null);
    return true;
  }
  function open(id) {
    if (summitNav && scene.decks.some((d) => d.key === id)) {
      summitNav.frame(id, true);
      draw();
      return;
    }
    const room = roomByKey.get(id);
    if (room) navigate(room);
    else if (s.people.some((p) => p.id === id)) inspect(id, true);
  }
  function draw() {
    const w = space.clientWidth,
      h = space.clientHeight,
      ratio = Math.min(2, devicePixelRatio || 1);
    if (!w || !h) return;
    const narrow = w / h < 1.0;
    const key = [!!u.cityPlan, Math.sin(u.yaw) > 0, Math.cos(u.yaw) > 0, b.summit && narrow].join("/");
    if (key !== geometryKey) {
      geometryKey = key;
      scene = b.summit ? summitScene(b, u.yaw, u.cityPlan, narrow) : buildingMesh(b, level, u.yaw, u.cityPlan);
      if (painter) painter.replace(scene.mesh);
      else painter = cityPainter(canvas, scene.mesh);
      position = buildingLabels(layer, s, u, b, scene, focus);
    }
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
    }
    const bounds = focus
      ? [focus.x - b.rw * 0.73, focus.x + b.rw * 0.73, focus.z - b.rd * 0.83, focus.z + b.rd * 0.83]
      : scene.bounds;
    const pivot = focus ? [focus.x, 0.57 + level * b.story + 1, focus.z] : null;
    cam = summitNav
      ? summitNav.draw(scene, w, h, focus)
      : cityCamera(bounds, focus ? 2.8 : scene.height, u, w, h, u.cityPlan, pivot);
    painter.draw(cam, ratio);
    position(cam);
    badge.textContent = Math.round(u.zoom * 100) + "%";
  }
  function fit() {
    if (focus) navigate(null);
    else {
      resetCamera();
      if (summitNav) {
        summitNav.stop();
        u.summitCamera = null;
      }
      draw();
    }
  }
  function zoom(delta, p) {
    if (summitNav) return summitNav.zoom(delta, p);
    if (cam) {
      zoomAt(u, Math.max(0.38, Math.min(12, u.zoom + delta * (p ? 1 : u.zoom))), cam, p);
      draw();
    }
  }
  bindOrbitInput(space, u, tools, { draw, open, up, fit, zoom }, signal);
  function planMode(on) {
    const previous = u.cityPreviousTool || "orbit";
    if (on && !u.cityPreviousTool) u.cityPreviousTool = u.orbitTool;
    u.cityPlan = on;
    tools.querySelector('[data-orbit-tool="' + (on ? "pan" : previous) + '"]').click();
    tools.hidden = on;
    if (!on) u.cityPreviousTool = null;
    toolbar.querySelector("[data-building-plan]").setAttribute("aria-pressed", String(on));
    stage.querySelector(".gesture-hint").innerHTML =
      (on ? "Drag to pan" : "Hold ⌘ to pan") + "<i></i>Scroll to zoom";
  }
  if (summitNav) {
    space.addEventListener("pointerdown", summitNav.stop, { signal });
    space.addEventListener(
      "keydown",
      (e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          fit();
        }
      },
      { signal },
    );
  }
  if (u.cityPlan) planMode(true);
  toolbar.addEventListener(
    "change",
    (e) => {
      if (e.target.getAttribute("aria-label") === "Building floor") navigate(null, null, Number(e.target.value));
      else if (e.target.value) open(e.target.value);
    },
    { signal },
  );
  function hit(e) {
    const rect = space.getBoundingClientRect();
    return (
      e.target.closest("[data-orbit-id]")?.dataset.orbitId ||
      (cam && placeAt(scene.mesh, cam, e.clientX - rect.left, e.clientY - rect.top))
    );
  }
  pane.addEventListener(
    "click",
    (e) => {
      if (e.target.closest("[data-building-back]")) up();
      else if (e.target.closest("[data-building-plan]")) {
        planMode(!u.cityPlan);
        draw();
      } else if (!e.defaultPrevented && space.contains(e.target) && !e.target.closest("button")) open(hit(e));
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
      const id = hit(e),
        room = roomByKey.get(id) || roomFor(id),
        group = room?.groupId || focus?.groupId || b.root.id;
      const target = s.people.some((p) => p.id === id) ? id : group;
      if (payload.startsWith("preset:")) actions.dropPreset(payload.slice(7), group === s.id ? null : group);
      else if (payload.startsWith("asset:")) actions.dropAsset(payload.slice(6), target);
      else if (payload.startsWith("skin:")) actions.dropSkin(payload.slice(5), group);
      else actions.drop(payload, target);
    },
    { signal },
  );
  draw();
  return {
    draw,
    zoom,
    fit,
    resize: draw,
    dispose() {
      abort.abort();
      if (summitNav) summitNav.stop();
      painter?.dispose();
    },
    follow(id) {
      const r = roomFor(id);
      if (!r) return false;
      navigate(r, id === r.groupId ? null : id);
      return true;
    },
  };
}
