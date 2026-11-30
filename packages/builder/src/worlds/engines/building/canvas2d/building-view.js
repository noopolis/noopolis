import { summitCamera } from "./summit-camera.js";
import { buildingLabels } from "./building-labels.js";
import { buildingLayout } from "../../../shared/layout/building-layout.ts";
import { buildingFloorView } from "./building-floor-view.js";
import { floorNavigation } from "../../../shared/canvas2d/floor-navigation.js";
import { zoomAt } from "../../../shared/canvas2d/city-cutaway.js";
import { mindVoice } from "./mind-voice.js";
import { cityCamera, moveCamera, placeAt } from "../../../shared/canvas2d/city-painter.js";
import { buildingLive } from "./building-live.ts";
import { pedestrianFlow, walkingLayerButton } from "../../../shared/canvas2d/street-foot-flow.js";
import { viewLayerButton } from "../../../shared/canvas2d/street-world-navigation.js";
import { isometric, mindHome } from "@noopolis/model";
import { drawIcons, esc, iconMarkup as icon } from "../../../../ui/index.ts";
import { bindOrbitInput } from "../../../shared/canvas2d/orbit-input.js";
import { count } from "../../../../ui/index.ts";

function floorName(f, i) {
  const names = [...new Set(f.map((r) => r.name))];
  return "Floor " + (i + 1) + (names.length <= 2 ? " · " + names.join(" / ") : "");
}
export function mountBuilding(canvas, s, u, inspect, actions, dressing) {
  const b = buildingLayout(s),
    kind = b.summit ? "summit" : b.mind ? "mind" : "building";
  const scoped = u.focus !== s.id && u.focus !== s.rootGroupId;
  let focus =
    b.rooms.find((r) => r.key === u.buildingRoom && r.groupId === u.focus) ||
    (scoped ? b.rooms.find((r) => r.groupId === u.focus) : null);
  let level = focus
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
  const voice = b.mind ? mindVoice(space, b) : null;
  pane.dataset.scene = kind;
  let overview = b.summit && !focus && u.buildingFloor == null;
  let cameraRoom = focus,
    cameraFrom;
  function describe() {
    pane.dataset.floor = overview ? "all" : String(level + 1);
    space.setAttribute(
      "aria-label",
      s.name +
        (b.summit ? " summit hall" : b.mind ? " robot mind" : " building") +
        ", " +
        (overview ? count(b.floors.length, "open floor") : floorName(b.floors[level], level)),
    );
    heading.textContent = focus?.title || s.name;
    summary.textContent = focus
      ? count(
          focus.people.length,
          focus.delegation ? "representative" : "agent",
          focus.delegation ? "representatives" : "agents",
        ) +
        " · Floor " +
        (level + 1)
      : [
          count(b.floors.length, "floor"),
          count(b.rooms.length, b.rooms.every((r) => r.delegation) ? "delegation room" : "room"),
          count(s.people.length, "agent"),
        ].join(" · ");
  }
  describe();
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
    '<label class="city-locator">' +
    icon("compass") +
    '<select aria-label="Find a room"><option value="">Find a room</option>' +
    options +
    "</select></label>";
  (pane.querySelector(".world-hud") || pane).append(toolbar);
  drawIcons(toolbar);
  const planButton = viewLayerButton(pane, "grid", "Floor plan", u.cityPlan);
  planButton.dataset.buildingPlan = "";
  const flows = walkingLayerButton(pane, u, draw, "Show pedestrian flow", "Pedestrian flow");
  flows.hidden = true;
  function showRoom() {
    toolbar.querySelector("select").value = focus?.key || "";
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
  }
  showRoom();
  const abort = new AbortController(),
    { signal } = abort;
  let scene, position, labelScene, labelFocus, cam, roomCamera;
  const floors = buildingFloorView(canvas, b),
    live = buildingLive(canvas, b, s);
  let away = null;
  const summitNav = b.summit && summitCamera(u, b, draw, signal);
  const nav = floorNavigation(pane, {
    signal,
    draw,
    overview: b.summit,
    change(index, visit) {
      level = index;
      overview = !!visit?.overview;
      u.buildingFloor = overview ? null : level;
      cameraFrom = !summitNav && (visit || (cameraFrom && nav.progress < 1)) ? cam : null;
      if (visit || focus) {
        const previousRoom = focus;
        focus = visit?.room || null;
        u.focus = focus?.groupId || s.id;
        u.buildingRoom = focus?.key || null;
        showRoom();
        actions.visitScene?.(u.focus === u.societyId ? null : u.focus, kind);
        if (visit) {
          cameraRoom = focus;
          if (!summitNav) Object.assign(u, { zoom: 1, orbitPan: { x: 0, y: 0 } });
          pane.querySelector(".city-connections")?.remove();
          inspect(visit.person || focus?.groupId || b.root.id, false, !!focus, true);
        } else if (u.selected === previousRoom?.groupId) inspect(b.root.id, false, u.inspectorOpen, true);
      }
      describe();
      if (summitNav) summitNav.frame(overview ? "all" : focus?.key || "@floor/" + index, true, true);
    },
  });
  const roomByKey = new Map(b.rooms.map((r) => [r.key, r]));
  const roomFor = (id) => b.rooms.find((r) => r.groupId === id || r.people.some((p) => p.id === id));
  function resetCamera() {
    Object.assign(u, { zoom: 1, orbitPan: { x: 0, y: 0 }, ...(b.mind ? mindHome : isometric) });
  }
  function navigate(room, person, chosenFloor = room?.floor ?? level) {
    if (actions.sameSkin(room?.groupId || s.id)) {
      const all = b.summit && !room;
      nav.request(all ? b.floors.length - 1 : chosenFloor, { room, person, overview: all });
      return;
    }
    u.focus = room?.groupId || s.id;
    u.buildingRoom = room?.key || null;
    u.buildingFloor = summitNav && !room ? null : chosenFloor;
    if (summitNav) u.summitCamera = { ...u.summitCamera, pending: room?.key || "all" };
    else resetCamera();
    actions.visitScene?.(room?.groupId, kind);
    inspect(person || room?.groupId || b.root.id, false, !!room);
  }
  function up() {
    if (!focus) return false;
    navigate(null);
    return true;
  }
  function open(id) {
    if (nav.open(id)) return;
    const deck = summitNav && scene.decks.find((d) => d.key === id);
    if (deck) {
      if (!nav.request(deck.index)) summitNav.frame(id, true);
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
    nav.sync(s.id, level, b.floors.length, true, overview);
    const section = floors.prepare(u, w < h, nav.position);
    scene = section.scene;
    if (scene !== labelScene || focus !== labelFocus) {
      position = buildingLabels(layer, s, u, b, scene, focus);
      labelScene = scene;
      labelFocus = focus;
    }
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
    }
    const bounds = cameraRoom
      ? [
          cameraRoom.x - b.rw * 0.73,
          cameraRoom.x + b.rw * 0.73,
          cameraRoom.z - b.rd * 0.83,
          cameraRoom.z + b.rd * 0.83,
        ]
      : scene.bounds;
    const pivot = cameraRoom ? [cameraRoom.x, 0.57 + nav.position * b.story + 1, cameraRoom.z] : null;
    if (summitNav) cam = summitNav.draw(scene, w, h, focus, nav.progress);
    else {
      roomCamera = cityCamera(bounds, cameraRoom ? 2.8 : 0.57 + nav.position * b.story + 2.35, u, w, h, u.cityPlan, pivot);
      cam = moveCamera(cameraFrom, roomCamera, nav.progress);
      if (nav.progress === 1) cameraFrom = null;
    }
    away = live.prepare(scene);
    const traffic = live.traffic(nav.position);
    const figures = u.showWalkways ? pedestrianFlow(traffic) : traffic;
    const idle = floors.draw(cam, ratio, section, away, figures, live.lighting, live.atmosphere(cam), u.selected, live.motion);
    pane.toggleAttribute("data-idle-actors", idle);
    voice?.place(cam);
    layer.style.opacity = String(b.summit ? 1 : nav.labelOpacity);
    nav.landings(cam, section.landings, position(cam, away));
    badge.textContent = Math.round(u.zoom * 100) + "%";
  }
  function fit() {
    interrupt();
    if (focus) navigate(null);
    else {
      cameraRoom = null;
      resetCamera();
      if (summitNav) {
        overview = true;
        level = b.floors.length - 1;
        u.buildingFloor = null;
        describe();
        summitNav.stop();
        u.summitCamera = null;
      }
      draw();
    }
  }
  function zoom(delta, p) {
    interrupt();
    if (summitNav) return summitNav.zoom(delta, p);
    if (cam) {
      zoomAt(u, Math.max(0.38, Math.min(12, u.zoom + delta * (p ? 1 : u.zoom))), cam, p);
      draw();
    }
  }
  function interrupt() {
    if (summitNav) return summitNav.stop();
    if (!cameraFrom || !roomCamera) return;
    const at = cam.project(roomCamera.center);
    u.zoom = cam.scale / roomCamera.fit;
    u.orbitPan = { x: at.x - cam.w / 2, y: at.y - cam.h / 2 };
    cameraFrom = null;
  }
  const syncTools = bindOrbitInput(
    space,
    u,
    tools,
    { draw, open, up, fit, zoom, interrupt, panOnly: () => u.cityPlan },
    signal,
  );
  function planMode(on) {
    interrupt();
    u.cityPlan = on;
    syncTools();
    tools.hidden = on;
    planButton.setAttribute("aria-pressed", String(on));
  }
  planButton.addEventListener("click", () => { planMode(!u.cityPlan); draw(); }, { signal });
  if (summitNav) {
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
      if (e.target.value) open(e.target.value);
    },
    { signal },
  );
  function hit(e) {
    const rect = space.getBoundingClientRect();
    return (
      e.target.closest("[data-orbit-id]")?.dataset.orbitId ||
      (cam && placeAt(scene.mesh, cam, e.clientX - rect.left, e.clientY - rect.top, away && { layers: [], hidden: away }))
    );
  }
  pane.addEventListener(
    "click",
    (e) => {
      if (e.target.closest("[data-building-back]")) up();
      else if (!e.defaultPrevented && space.contains(e.target) && !e.target.closest("button")) open(hit(e));
    },
    { signal },
  );
  space.addEventListener(
    "dragover",
    (e) => {
      if (actions.drop && e.dataTransfer.types.includes("application/x-noopolis")) e.preventDefault();
    },
    { signal },
  );
  space.addEventListener(
    "drop",
    (e) => {
      const payload = e.dataTransfer.getData("application/x-noopolis");
      if (!actions.drop || !payload) return;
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
    // The room or member under a point in canvas pixels.
    pick: ({ x, y }) => (cam && placeAt(scene.mesh, cam, x, y, away && { layers: [], hidden: away })) || null,
    select() { labelScene = null; },
    setLiveFrame(frame) {
      flows.hidden = !frame?.physicalWalk;
      live.set(frame);
      voice?.update(frame);
      draw();
    },
    dispose() {
      abort.abort();
      if (summitNav) summitNav.stop();
      live.dispose();
      floors.dispose();
      voice?.dispose();
    },
    follow(id) {
      const r = roomFor(id);
      if (!r) return false;
      navigate(r, id === r.groupId ? null : id);
      return true;
    },
  };
}
