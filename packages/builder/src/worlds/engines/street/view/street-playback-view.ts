// @ts-nocheck
import { streetLive } from "./street-live.ts";
import { vehicleDisplay } from "../layout/vehicle-inspection.ts";
import { streetActorAt, streetVehicleAt } from "../three/street-vehicle-picking.ts";
import { streetRoadControls } from "./street-road-controls.ts";
import { streetDistrictControls } from "./street-district-controls.ts";
import { pedestrianFlow, walkingLayerButton } from "../../../shared/view/street-foot-flow.ts";

// A moving resident needs another picture. Only a camera change or a resident
// entering or leaving the open floor needs new label positions.
export function streetPlaybackView(canvas, city, project, resolve, painter, toolbar, ui, redrawCamera, inspectDriver) {
  const live = streetLive(canvas, city, project, resolve);
  walkingLayerButton(canvas.closest(".orbit-pane"), ui, () => paint(), "Show walkways", "Walkways");
  const warning = document.createElement("output");
  warning.className = "city-route-warning";
  warning.hidden = true;
  toolbar.closest(".orbit-pane").append(warning);
  const pane = canvas.closest(".orbit-pane");
  const roads = streetRoadControls(canvas, toolbar, city.streetPaths, () => queue());
  const districts = streetDistrictControls(canvas, city, project, ui, () => queue());
  const stationCount = [...(city.transit?.stations.values() || [])].filter(s => s.terminal).length;
  pane.dataset.transitStations = String(stationCount);
  const fleet = vehicleDisplay(pane.closest(".map-panel"));
  fleet.inspect = inspectDriver;
  let traffic = [], overlay, notify, canInspect = false;
  let camera, ratio, cut, labels, detail, lastHidden, lastBedtime, scheduled = 0, cameraDirty = false;

  function paint(changedCamera = false) {
    if (!camera) return;
    live.prepare(cut);
    traffic = live.traffic(cut);
    const { vehicles, parked, driving, waiting } = fleet.update(traffic);
    if (pane.dataset.liveVehicles !== String(vehicles)) pane.dataset.liveVehicles = String(vehicles);
    if (pane.dataset.liveCarsParked !== String(parked)) pane.dataset.liveCarsParked = String(parked);
    if (pane.dataset.liveCarsDriving !== String(driving)) pane.dataset.liveCarsDriving = String(driving);
    if (pane.dataset.liveCarsWaiting !== String(waiting)) pane.dataset.liveCarsWaiting = String(waiting);
    roads.hover(city.mesh, camera, cut, changedCamera);
    overlay = roads.decorate(live.network(cut, ui.showWalkways));
    const counts = {liveBuses:0, liveTrains:0, liveTrams:0, liveBusRiders:0, liveRailRiders:0};
    for (const item of traffic) if (item.service) {
      if (item.mode === "bus") { counts.liveBuses++; counts.liveBusRiders+=item.passengers.length; }
      else { if (item.mode === "train") counts.liveTrains++; else if (item.mode === "tram") counts.liveTrams++;
        counts.liveRailRiders+=item.passengers.length; }
    }
    for (const [key,count] of Object.entries(counts))
      if (pane.dataset[key] !== String(count)) pane.dataset[key] = String(count);
    canInspect = parked + driving + waiting + counts.liveBuses + counts.liveTrams + counts.liveTrains > 0;
    const names = districts.prepare(camera, cut, detail || cut?.amount > .72, roads.editing);
    const figures = ui.showWalkways ? pedestrianFlow(traffic) : traffic;
    const idle = painter.paint({ camera, ratio, mesh: city.mesh, overlay, traffic: figures, lighting: live.lighting,
      atmosphere: live.atmosphere(camera), districts: names, selected: ui.selected, motion: live.motion });
    pane.toggleAttribute("data-idle-actors", idle);
    live.paint(cut);
    if (warning.textContent !== live.warning) {
      warning.textContent = live.warning;
      warning.hidden = !live.warning;
    }
    if (changedCamera || (cut?.amount > .72 && (cut.hidden !== lastHidden || live.bedtime !== lastBedtime))) labels(districts.reserved);
    lastHidden = cut?.hidden; lastBedtime = live.bedtime;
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
  return {
    agentPose: live.agentPose,
    trackingPose: entry => live.trackingPose(entry),
    vehicles: () => live.vehicles,
    onPaint: listener => { notify = listener; },
    vehicleAt: (x, y) => !roads.editing && camera && canInspect && !districts.hit(x, y)
      ? streetVehicleAt(city.mesh, camera, x, y, overlay, traffic) : null,
    actorAt: (x, y) => !roads.editing && camera ? streetActorAt(city.mesh, camera, x, y, overlay, traffic) : null,
    districtAt: districts.hit,
    get editingStreet() { return roads.editing; },
    roadTap: (x, y) => roads.tap(city.mesh, camera, x, y, cut),
    moveCamera: () => queue(true),
    draw(view, pixelRatio, overlay, position, detailFocus) {
      if (scheduled) cancelAnimationFrame(scheduled);
      scheduled = 0;
      cameraDirty = false;
      camera = view; ratio = pixelRatio; cut = overlay; labels = position; detail = detailFocus;
      paint(true);
    },
    set(frame, animate, track) {
      roads.observe(frame);
      live.set(frame);
      const tracked = track?.();
      if (animate) queue(tracked);
      else if (cameraDirty || tracked) redrawCamera();
      else {
        cancelAnimationFrame(scheduled);
        scheduled = 0;
        paint();
      }
    },
    dispose() {
      cancelAnimationFrame(scheduled);
      roads.dispose();
      districts.dispose();
      warning.remove();
      delete fleet.inspect;
      fleet.clear();
      live.dispose();
    },
  };
}
