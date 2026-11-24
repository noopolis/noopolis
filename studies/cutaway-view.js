import {
  DirectionalLight,
  HemisphereLight,
  OrthographicCamera,
  PCFSoftShadowMap,
  Raycaster,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { mountBuilding as standardBuilding } from "../src/building-view.js";
import { bindOrbitInput } from "../src/orbit-input.js";
import { projectCamera } from "../src/orbit-camera.js";
import { cityWallContours } from "../src/city-wall-contours.js";
import { drawRobotAvatars } from "../src/robot-avatars.js";
import { avatar } from "../src/elements.js";
import { drawIcons, esc, icon } from "../src/visuals.js";
import { newsroomModel } from "./newsroom-model.js";

function lamps(scene) {
  scene.add(new HemisphereLight("#eff7f2", "#c1bfb5", 1.78));
  const sun = new DirectionalLight("#ffecd8", 2.42);
  sun.position.set(-10, 22, 14);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -17, right: 17, bottom: -17, top: 17, near: 1, far: 60 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.00028;
  sun.shadow.normalBias = 0.014;
  scene.add(sun);
  return sun;
}

function boundsFor(room, plan) {
  if (room) return [-3.55 + room.center, 3.55 + room.center, -3.98, 3.91, 0.03, 3.45];
  return plan ? [-9.88, 11.78, -5.72, 9.07, -1.07, 3.4] : [-9.88, 11.78, -5.72, 9.07, -1.07, 3.7];
}

function aim(camera, u, room, plan, w, h) {
  const angle = plan ? 0 : -u.yaw,
    pitch = plan ? Math.PI / 2 : Math.max(0.1, u.tilt);
  const direction = new Vector3(
    Math.sin(angle) * Math.cos(pitch),
    Math.sin(pitch),
    Math.cos(angle) * Math.cos(pitch),
  );
  const right = new Vector3(Math.cos(angle), 0, -Math.sin(angle));
  const up = new Vector3().crossVectors(direction, right);
  const [xa, xb, za, zb, ya, yb] = boundsFor(room, plan);
  const projected = [];
  for (const x of [xa, xb])
    for (const z of [za, zb]) {
      projected.push(new Vector3(x, ya, z));
      // The tall walls are at the back. Empty air over the street needs no framing.
      if (room || plan) projected.push(new Vector3(x, yb, z));
    }
  if (!room && !plan)
    for (const [x, z] of [
      [-7.15, -3.8],
      [7, -3.8],
      [-7.15, 3.8],
      [-8.6, 2],
      [7.72, -4.65],
    ])
      projected.push(new Vector3(x, yb, z));
  const xs = projected.map((p) => p.dot(right)),
    ys = projected.map((p) => p.dot(up));
  const l = Math.min(...xs),
    r = Math.max(...xs),
    b = Math.min(...ys),
    t = Math.max(...ys);
  const padX = w < 500 ? 8 : 22,
    padY = h < 220 ? 5 : 14;
  const scale = Math.max(0.1, Math.min((w - 2 * padX) / (r - l), (h - 2 * padY) / (t - b))) * u.zoom;
  const target = right
    .clone()
    .multiplyScalar((l + r) / 2 - u.orbitPan.x / scale)
    .addScaledVector(up, (t + b) / 2 + u.orbitPan.y / scale);
  camera.left = -w / (2 * scale);
  camera.right = -camera.left;
  camera.top = h / (2 * scale);
  camera.bottom = -camera.top;
  camera.position.copy(target).addScaledVector(direction, 50);
  camera.up.copy(up);
  camera.lookAt(target);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

export function mountBuilding(canvas, s, u, inspect, actions) {
  const rooms = ["news-desk", "field-reporting"].map((id) =>
    s.teams.find((t) => t.id === id && t.parentId === s.rootGroupId),
  );
  if (
    rooms.some((room) => !room) ||
    s.teams.length !== 3 ||
    rooms.some((room, i) => s.people.filter((p) => p.teamIds.includes(room.id)).length > (i ? 3 : 2))
  )
    return standardBuilding(canvas, s, u, inspect, actions);
  let renderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  } catch {
    return standardBuilding(canvas, s, u, inspect, actions);
  }
  const space = canvas.parentElement,
    pane = space.parentElement,
    stage = pane.parentElement;
  pane.classList.add("cutaway-pane");
  space.setAttribute("aria-label", "Newsroom cutaway. Choose a room on the model to inspect its team.");
  const scene = new Scene(),
    model = newsroomModel(s, rooms);
  const outlines = cityWallContours(space);
  scene.add(model.group);
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 120),
    sun = lamps(scene);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  renderer.setClearColor(0x000000, 0);
  const toolbar = document.createElement("div");
  toolbar.className = "cutaway-modes";
  toolbar.setAttribute("role", "group");
  toolbar.setAttribute("aria-label", "Building view");
  toolbar.innerHTML =
    '<button data-building-mode="cutaway">Cutaway</button><button data-building-mode="plan">Floor plan</button>';
  pane.append(toolbar);
  const layer = space.querySelector(".orbit-nodes"),
    crumb = pane.querySelector(".orbit-path");
  const tools = stage.querySelector(".orbit-tools"),
    badge = stage.querySelector("[data-zoom]");
  const abort = new AbortController(),
    { signal } = abort;
  const highlighted = s.people.find((p) => p.id === u.selected);
  let room = model.rooms.find((r) => r.id === u.focus),
    plan = u.cutawayMode === "plan",
    labels = [];
  let width = 0,
    height = 0,
    dpr = 0;
  const ray = new Raycaster(),
    pointer = new Vector2();
  function items() {
    pane.dataset.buildingView = plan ? "plan" : "cutaway";
    renderer.shadowMap.enabled = !plan;
    renderer.shadowMap.needsUpdate = !plan;
    for (const b of toolbar.children)
      b.setAttribute("aria-pressed", String((b.dataset.buildingMode === "plan") === plan));
    tools.hidden = plan;
    crumb.hidden = !room;
    crumb.innerHTML = room
      ? '<button type="button" data-building-back>' + icon("left") + "Whole building</button>"
      : "";
    drawIcons(crumb);
    labels = room ? model.members.filter((p) => p.room === room.id) : model.rooms;
    layer.innerHTML = labels
      .map((n) => {
        const p = room ? s.people.find((p) => p.id === n.id) : null;
        return (
          '<button type="button" class="cutaway-label ' +
          (p ? "resident" : "office") +
          (highlighted?.id === n.id ? " chosen" : "") +
          '" data-orbit-id="' +
          esc(n.id) +
          '" aria-label="' +
          esc((p ? "Inspect " : "Open ") + n.name) +
          '">' +
          (p ? avatar(s, p) : '<i class="' + esc(n.color) + '"></i>') +
          "<span>" +
          esc(n.name) +
          "</span>" +
          (p ? "" : "<small>" + n.count + "</small>") +
          "</button>"
        );
      })
      .join("");
    drawRobotAvatars(layer);
  }
  function draw() {
    const w = space.clientWidth,
      h = space.clientHeight,
      ratio = Math.min(devicePixelRatio || 1, 2);
    if (!w || !h) return;
    if (w !== width || h !== height || ratio !== dpr) {
      width = w;
      height = h;
      dpr = ratio;
      renderer.setPixelRatio(ratio);
      renderer.setSize(w, h, false);
    }
    aim(camera, u, room, plan, w, h);
    renderer.render(scene, camera);
    const walls = model.walls;
    outlines(
      {
        project(point) {
          const p = new Vector3(...point).project(camera);
          return { x: ((p.x + 1) * w) / 2, y: ((1 - p.y) * h) / 2 };
        },
      },
      [
        {
          ...walls,
          contours: plan ? walls.contours.filter((wall) => !wall.exterior) : walls.contours,
          outlineOpacity: 1,
        },
      ],
    );
    const positioned = [];
    labels.forEach((n, i) => {
      const el = layer.children[i],
        at = [...n.at];
      if (plan && !room) {
        at[1] = 0.2;
        at[2] = 2.97;
      }
      const p = new Vector3(...at).project(camera),
        lx = ((p.x + 1) * w) / 2,
        ly = ((1 - p.y) * h) / 2;
      el.hidden = lx < 0 || ly < 0 || lx > w || ly > h;
      if (el.hidden) return;
      const bw = el.offsetWidth,
        bh = el.offsetHeight,
        x = Math.min(w - bw - 2, Math.max(2, lx - bw / 2));
      let y = Math.max(2, Math.min(h - bh - 2, ly - bh - 5));
      for (const box of positioned)
        if (x < box.x + box.w + 3 && x + bw > box.x - 3 && y < box.y + box.h + 3 && y + bh > box.y - 3)
          y = Math.min(h - bh - 2, box.y + box.h + 4);
      el.style.transform = "translate(" + x + "px," + y + "px)";
      positioned.push({ x, y, w: bw, h: bh });
    });
    badge.textContent = Math.round(u.zoom * 100) + "%";
  }
  function restart() {
    u.zoom = 1;
    u.orbitPan = { x: 0, y: 0 };
  }
  function open(id) {
    if (model.rooms.some((r) => r.id === id)) {
      u.focus = id;
      restart();
      inspect(id, false);
    } else if (s.people.some((p) => p.id === id)) inspect(id, true);
  }
  function up() {
    if (!room) return false;
    u.focus = s.id;
    restart();
    inspect(s.rootGroupId, false);
    return true;
  }
  function fit() {
    Object.assign(u, projectCamera(s));
    restart();
    if (room) up();
    else draw();
  }
  function ownerAt(x, y) {
    if (!width || !height) return;
    pointer.set((x / width) * 2 - 1, 1 - (y / height) * 2);
    ray.setFromCamera(pointer, camera);
    const hit = ray.intersectObjects(model.group.children, false)[0];
    if (hit) return hit.object.userData.owners?.[hit.instanceId] ?? hit.object.userData.owner;
  }
  function zoom(step, pivot, id) {
    const next = Math.min(3.2, Math.max(0.65, u.zoom + step));
    const p = pivot || { x: width / 2, y: height / 2 };
    if (step < 0 && room && next < 0.79) {
      up();
      return;
    }
    if (step > 0 && !room && next > 1.55) {
      const hit = id || ownerAt(p.x, p.y);
      const team =
        model.rooms.find((r) => r.id === hit) ||
        model.rooms.find((r) => model.members.some((m) => m.id === hit && m.room === r.id));
      if (team) {
        open(team.id);
        return;
      }
    }
    const ratio = next / u.zoom;
    u.orbitPan.x += (p.x - width / 2 - u.orbitPan.x) * (1 - ratio);
    u.orbitPan.y += (p.y - height / 2 - u.orbitPan.y) * (1 - ratio);
    u.zoom = next;
    draw();
  }
  // This camera's azimuth is the negative of the saved yaw.
  const syncTools = bindOrbitInput(space, u, tools, { draw, open, zoom, up, fit, panOnly: () => plan }, signal);
  space.addEventListener(
    "click",
    (e) => {
      if (e.target.closest("button") || e.defaultPrevented) return;
      const r = space.getBoundingClientRect(),
        hit = ownerAt(e.clientX - r.left, e.clientY - r.top);
      if (!hit) return;
      if (!room) {
        const seat = model.members.find((m) => m.id === hit);
        open(seat?.room || hit);
      } else open(hit);
    },
    { signal },
  );
  toolbar.addEventListener(
    "click",
    (e) => {
      const b = e.target.closest("[data-building-mode]");
      if (!b || (b.dataset.buildingMode === "plan") === plan) return;
      plan = !plan;
      u.cutawayMode = plan ? "plan" : "cutaway";
      syncTools();
      restart();
      items();
      draw();
    },
    { signal },
  );
  crumb.addEventListener("click", up, { signal });
  items();
  draw();
  const observer = new ResizeObserver(draw);
  observer.observe(space);
  return {
    draw,
    resize: draw,
    zoom,
    fit,
    dispose() {
      observer.disconnect();
      abort.abort();
      sun.shadow.dispose();
      model.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
