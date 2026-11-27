import { streetLive } from "./live-scenes.js";
import { drawIcons, icon } from "./visuals.js";
import { vehicleDisplay } from "./vehicle-inspection.js";
import { streetVehicleAt } from "./street-vehicle-picking.js";
import { streetRoadControls } from "./street-road-controls.js";

// A moving resident needs another picture. Only a camera change or a resident
// entering or leaving the open floor needs new label positions.
export function streetPlaybackView(canvas, city, project, resolve, painter, toolbar, ui, redrawCamera, inspectDriver) {
  const live = streetLive(canvas, city, project, resolve);
  const paths = document.createElement("button");
  paths.type = "button";
  paths.className = "street-layer-toggle";
  paths.innerHTML = icon("walkway") + "<span>Walkways</span>";
  paths.setAttribute("aria-label", "Walkways");
  paths.title = "Show walkable paths and crossings";
  paths.setAttribute("aria-pressed", String(!!ui.showWalkways));
  toolbar.append(paths);
  drawIcons(paths);
  const warning = document.createElement("output");
  warning.className = "city-route-warning";
  warning.hidden = true;
  toolbar.parentElement.append(warning);
  const pane = canvas.closest(".orbit-pane");
  const roads = streetRoadControls(canvas, toolbar, city.streetPaths?.roads, () => queue());
  const fleet = vehicleDisplay(pane.closest(".map-panel"));
  fleet.inspect = inspectDriver;
  let traffic = [], overlay, pavement, notify;
  let camera, ratio, cut, labels, lastHidden, scheduled = 0, cameraDirty = false;

  function paint(changedCamera = false) {
    if (!camera) return;
    live.prepare(cut);
    traffic = live.traffic(cut);
    const { vehicles, parked, driving, waiting } = fleet.update(traffic);
    if (pane.dataset.liveVehicles !== String(vehicles)) pane.dataset.liveVehicles = String(vehicles);
    if (pane.dataset.liveCarsParked !== String(parked)) pane.dataset.liveCarsParked = String(parked);
    if (pane.dataset.liveCarsDriving !== String(driving)) pane.dataset.liveCarsDriving = String(driving);
    if (pane.dataset.liveCarsWaiting !== String(waiting)) pane.dataset.liveCarsWaiting = String(waiting);
    pavement = live.network(cut, ui.showWalkways);
    overlay = roads.decorate(pavement);
    const buses = traffic.filter(item => item.mode === "bus" && item.service);
    const riders = buses.reduce((count, bus) => count + bus.passengers.length, 0);
    if (pane.dataset.liveBuses !== String(buses.length)) pane.dataset.liveBuses = String(buses.length);
    if (pane.dataset.liveBusRiders !== String(riders)) pane.dataset.liveBusRiders = String(riders);
    painter.draw(camera, ratio, overlay, traffic, live.lighting, live.atmosphere(camera));
    live.paint(cut);
    if (warning.textContent !== live.warning) {
      warning.textContent = live.warning;
      warning.hidden = !live.warning;
    }
    if (changedCamera || (cut?.amount > .72 && cut.hidden !== lastHidden)) labels();
    lastHidden = cut?.hidden;
    notify?.(changedCamera);
  }
  function queue(cameraChanged = false) {
    cameraDirty ||= cameraChanged;
    if (!scheduled) scheduled = requestAnimationFrame(() => {
      scheduled = 0;
      if (cameraDirty) { cameraDirty = false; redrawCamera(); }
      else paint();
    });
  }
  paths.onclick = () => {
    ui.showWalkways = !ui.showWalkways;
    paths.setAttribute("aria-pressed", String(ui.showWalkways));
    paint();
  };
  return {
    onPaint: listener => { notify = listener; },
    vehicleAt: (x, y) => !roads.editing && camera && fleet.read()?.rows.length ? streetVehicleAt(city.mesh, camera, x, y, overlay, traffic) : null,
    roadHint: (x, y) => roads.editing ? roads.describe(roads.hit(city.mesh, camera, x, y, pavement)) : undefined,
    roadTap(x, y) {
      if (!roads.editing) return false;
      roads.request(roads.hit(city.mesh, camera, x, y, pavement));
      return true;
    },
    moveCamera: () => queue(true),
    draw(view, pixelRatio, overlay, position) {
      if (scheduled) cancelAnimationFrame(scheduled);
      scheduled = 0;
      cameraDirty = false;
      camera = view; ratio = pixelRatio; cut = overlay; labels = position;
      paint(true);
    },
    set(frame, animate) {
      roads.observe(frame);
      live.set(frame);
      if (animate) queue();
      else if (cameraDirty) redrawCamera();
      else {
        cancelAnimationFrame(scheduled);
        scheduled = 0;
        paint();
      }
    },
    dispose() {
      cancelAnimationFrame(scheduled);
      roads.dispose();
      warning.remove();
      delete fleet.inspect;
      fleet.clear();
      live.dispose();
    },
  };
}
