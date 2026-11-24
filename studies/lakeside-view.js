import { europeanDistrict } from "../src/european-district.js";
import { sceneBranch } from "../src/scene-kind.js";
import { cityLayout } from "../src/city-layout.js";
import { streetMesh } from "../src/city-blocks.js";
import { cityCamera, cityPainter } from "../src/city-painter.js";
import { cityHome } from "../src/orbit-camera.js";
import { bindOrbitInput } from "../src/orbit-input.js";
import { zoomAt } from "../src/city-cutaway.js";
import { placeLabel } from "../src/scene-labels.js";
import { lakesideStreets, walkingRoute } from "./lakeside-streets.js";

const project = europeanDistrict(),
  city = cityLayout(sceneBranch(project, "lakeside"));
const base = streetMesh(city),
  proposal = lakesideStreets(city);
const person = project.people.find((p) => p.id === "quill-3"),
  route = walkingRoute(city, proposal.crossings, person);
const canvas = document.querySelector("canvas"),
  space = canvas.parentElement,
  painter = cityPainter(canvas, proposal.mesh);
const streetView = { yaw: -1.3, tilt: 0.85 };
const state = { ...streetView, zoom: 1, orbitPan: { x: 0, y: 0 }, cameraTool: "pan" };
const labels = [...city.places.values()].map((p) => {
  const el = document.createElement("span");
  el.className = "label";
  el.textContent = p.name;
  space.append(el);
  return { p, el };
});
let plan = false,
  detail = true,
  proposed = true,
  trace = false,
  cam;
const closeBounds = [route.home.x - 6, route.work.x + 6, route.home.z - 2.2, route.work.z + 2.2];
const sync = bindOrbitInput(
  space,
  state,
  document.querySelector(".orbit-tools"),
  { draw, zoom, fit, up: () => false, open: () => {}, panOnly: () => plan },
  new AbortController().signal,
);
function button(id, pressed) {
  document.getElementById(id).setAttribute("aria-pressed", String(pressed));
}
function zoom(delta, pivot) {
  if (cam) zoomAt(state, Math.min(6, Math.max(0.5, state.zoom + delta * (pivot ? 1 : state.zoom))), cam, pivot);
  draw();
}
function fit() {
  Object.assign(state, detail ? streetView : cityHome, { zoom: 1, orbitPan: { x: 0, y: 0 } });
  draw();
}
function draw() {
  const w = space.clientWidth,
    h = space.clientHeight,
    ratio = Math.min(2, devicePixelRatio || 1);
  if (!w || !h) return;
  if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
  }
  cam = cityCamera(detail ? closeBounds : city.bounds, detail ? 3.4 : 5.1, state, w, h, plan);
  painter.draw(
    cam,
    ratio,
    trace
      ? {
          replaceAll: true,
          layers: [
            { mesh: proposed ? proposal.mesh : base, alpha: 1 },
            { mesh: route.mesh, alpha: 1 },
          ],
        }
      : null,
  );
  const used = [];
  for (const { p, el } of labels) {
    const point = cam.project(p.anchor);
    if (
      (detail && p !== route.home && p !== route.work) ||
      point.x < 0 ||
      point.x > w ||
      point.y < 0 ||
      point.y > h
    )
      el.hidden = true;
    else placeLabel(el, point, cam, used, { room: true });
  }
  button("current", !proposed);
  button("proposed", proposed);
  button("plan", plan);
  button("walk", detail);
  button("town", !detail);
  button("route", trace);
}
document.addEventListener("click", (e) => {
  switch (e.target.closest("button")?.id) {
    case "current":
    case "proposed":
      proposed = e.target.closest("button").id === "proposed";
      painter.replace(proposed ? proposal.mesh : base);
      break;
    case "town":
    case "walk":
      detail = e.target.closest("button").id === "walk";
      fit();
      return;
    case "plan":
      plan = !plan;
      sync();
      document.querySelector(".orbit-tools").hidden = plan;
      break;
    case "route":
      trace = !trace;
      break;
    case "fit":
      fit();
      return;
    default:
      return;
  }
  draw();
});
document.querySelector("output").textContent =
  person.name + " · " + person.trips[0].minutes + " min walk from home to " + route.work.name;
new ResizeObserver(draw).observe(space);
draw();
