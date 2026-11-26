import { cameraFlight, framingPose } from "./camera-flight.js";
import { zoomAt } from "./city-cutaway.js";
import { cityCamera, cityPainter, placeAt } from "./city-painter.js";
import { romanEmpireHome } from "./orbit-camera.js";
import { bindOrbitInput } from "./orbit-input.js";
import { romanEmpireScene, romanScope } from "./roman-empire-scene.js";

export { romanEmpireScene } from "./roman-empire-scene.js";

export function mountRomanEmpire(canvas, project, ui, inspect, actions) {
  const scene = romanEmpireScene(project);
  const people = new Set(project.people.map(person => person.id));
  const space = canvas.closest(".orbit-space"), pane = space.parentElement, stage = pane.parentElement;
  const layer = space.querySelector(".orbit-nodes");
  const tools = stage.querySelector(".orbit-tools"), badge = stage.querySelector("[data-zoom]");
  const heading = stage.parentElement.querySelector(".canvas-heading");
  const toolbar = document.createElement("div"), locator = document.createElement("select");
  const label = document.createElement("label"), back = document.createElement("button");
  pane.classList.add("roman-empire-pane");
  toolbar.className = "city-toolbar roman-empire-toolbar";
  label.className = "city-locator";
  label.textContent = "Find";
  locator.setAttribute("aria-label", "Find a place or resident");
  back.textContent = "Back";
  back.type = "button";
  label.append(locator);
  toolbar.append(back, label);
  pane.append(toolbar);

  const painter = cityPainter(canvas, scene.mesh);
  const abort = new AbortController(), { signal } = abort;
  const flight = cameraFlight(signal);
  let scope, pivot, camera, controls, crossing = false;
  const world = id => id === project.id || id === project.rootGroupId;
  const current = () => cityCamera(scope.bounds, scene.height, ui, space.clientWidth, space.clientHeight, false, pivot);
  function targetCamera(next) {
    return cityCamera(next.bounds, scene.height, { ...ui, zoom: 1, orbitPan: { x: 0, y: 0 } }, camera.w, camera.h);
  }
  function options(name, nodes) {
    const list = document.createElement("optgroup");
    list.label = name;
    for (const node of nodes) list.append(new Option(node.name, node.id));
    if (list.children.length) locator.append(list);
  }
  function show(next) {
    scope = next;
    const group = scene.groups.get(scope.id);
    heading.textContent = group?.name || project.name;
    back.hidden = !scope.parent;
    if (scope.parent) back.setAttribute("aria-label", "Back to " + (scene.groups.get(scope.parent)?.name || project.name));
    locator.replaceChildren(new Option("Place or resident", ""));
    options("Places", scope.groups.map(id => scene.groups.get(id)));
    options("Residents", scope.residents);
    label.hidden = locator.options.length === 1;
    controls = scope.visible.map(place => {
      const node = scene.groups.get(place.id), button = document.createElement("button");
      button.type = "button";
      button.dataset.orbitId = node.id;
      button.className = "roman-place roman-" + place.type;
      button.textContent = node.name;
      return { button, place };
    });
    layer.replaceChildren(...controls.map(({ button }) => button));
    syncSelection();
  }
  function syncSelection() {
    for (const { button, place } of controls)
      button.setAttribute("aria-pressed", String(ui.selected === place.id));
    locator.value = ui.selected || "";
    if (locator.selectedIndex < 0) locator.selectedIndex = 0;
  }
  function draw() {
    const w = space.clientWidth, h = space.clientHeight;
    if (!w || !h) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
    }
    camera = current();
    painter.draw(camera, ratio);
    for (const { button, place } of controls) {
      const point = camera.project([place.x, place.type === "capital" ? 6.2 : 4.7, place.z]);
      button.hidden = point.x < 0 || point.x > w || point.y < 0 || point.y > h;
      button.style.transform = `translate(${point.x}px, ${point.y}px) translate(-50%, calc(-100% - 7px))`;
    }
    badge.textContent = Math.round(ui.zoom * 100) + "%";
  }
  function interrupt() {
    flight.cancel();
    crossing = false;
  }
  function go(id, personId, home = false) {
    if (!world(id) && !scene.groups.has(id)) return;
    interrupt();
    const from = camera, next = romanScope(scene, project, id);
    const before = space.getBoundingClientRect();
    const focusOnMap = space.contains(document.activeElement);
    if (home) Object.assign(ui, romanEmpireHome);
    const local = world(id) || actions.sameSkin(id);
    function enter() {
      ui.focus = next.id;
      if (local) actions.visitScene?.(world(id) ? null : id, "roman-empire");
      inspect(personId || next.id, !!personId, !!personId, local);
    }
    if (local) {
      pivot = null;
      show(next);
      enter();
      if (focusOnMap && !space.contains(document.activeElement)) space.focus({ preventScroll: true });
    }
    if (!from) {
      if (!local) enter();
      return;
    }
    if (local) {
      const after = space.getBoundingClientRect();
      const to = cityCamera(next.bounds, scene.height, ui, after.width, after.height);
      const pose = framingPose(ui, from, to, to.fit, before.left - after.left, before.top - after.top);
      flight.start(t => { pose(t); draw(); });
    } else {
      const to = targetCamera(next), fit = current().fit;
      pivot = to.center;
      const pose = framingPose(ui, from, to, fit);
      crossing = true;
      flight.start(t => { pose(t); draw(); }, () => {
        crossing = false;
        enter();
      });
    }
  }
  function open(id) {
    if (people.has(id)) return inspect(id, true);
    if (id === scope.id) return inspect(id, true);
    go(id);
  }
  function up() {
    if (!scope.parent) return false;
    go(scope.parent);
    return true;
  }
  function fit() {
    go(project.id, null, true);
  }
  function zoom(delta, at, target) {
    if (crossing || !camera) return;
    interrupt();
    const scale = Math.min(5, Math.max(.55, ui.zoom + delta));
    const hit = target || (at && placeAt(scene.mesh, camera, at.x, at.y));
    if (delta > 0 && scale > 1.9 && hit && hit !== scope.id && scope.visible.some(place => place.id === hit))
      return go(hit);
    if (delta < 0 && scale < .66 && up()) return;
    zoomAt(ui, scale, camera, at);
    draw();
  }
  function pick(e) {
    if (!camera) return null;
    const bounds = space.getBoundingClientRect();
    return placeAt(scene.mesh, camera, e.clientX - bounds.left, e.clientY - bounds.top);
  }
  bindOrbitInput(space, ui, tools, { draw, open, up, zoom, fit, interrupt }, signal);
  space.addEventListener("click", e => {
    if (e.defaultPrevented || e.target.closest("button")) return;
    const id = pick(e);
    if (id) open(id);
  }, { signal });
  locator.addEventListener("change", () => { if (locator.value) open(locator.value); }, { signal });
  back.addEventListener("click", up, { signal });
  space.addEventListener("dragover", e => {
    if (actions.drop && e.dataTransfer.types.includes("application/x-noopolis")) e.preventDefault();
  }, { signal });
  space.addEventListener("drop", e => {
    const payload = e.dataTransfer.getData("application/x-noopolis");
    if (!actions.drop || !payload) return;
    e.preventDefault();
    const id = e.target.closest("[data-orbit-id]")?.dataset.orbitId || pick(e) || scope.id;
    if (payload.startsWith("preset:")) actions.dropPreset?.(payload.slice(7), world(id) ? null : id);
    else if (payload.startsWith("asset:")) actions.dropAsset?.(payload.slice(6), id);
    else if (payload.startsWith("skin:")) actions.dropSkin?.(payload.slice(5), id);
    else actions.drop(payload, id);
  }, { signal });
  show(romanScope(scene, project, ui.focus));
  draw();
  if (camera && scene.places.has(actions.previousOwner)) {
    const from = targetCamera(romanScope(scene, project, actions.previousOwner));
    const to = targetCamera(scope), pose = framingPose(ui, from, to, to.fit);
    flight.start(t => { pose(t); draw(); });
  }
  return {
    draw, resize: draw, fit, zoom, select: syncSelection,
    follow(id) {
      const person = project.people.find(entry => entry.id === ui.selected);
      if (!person?.teamIds.includes(id)) return false;
      go(id, person.id);
      return true;
    },
    dispose() { abort.abort(); painter.dispose(); },
  };
}
