import { streetLive, type TrackedPose, type TrackEntry } from "./street-live.ts";
import type { Society } from "@noopolis/model";
import type { UndergroundCutSpec } from "../../../shared/layout/place-frame.ts";
import type { SceneCamera } from "../../../shared/layout/scene-camera.ts";
import type { LiveFrame } from "../../../contract/world-engine.ts";
import type { LiveAgentVitals } from "../../../contract/live-frame.ts";
import type { LiveAgentSentiment } from "../../../contract/live-sentiment.ts";
import type { ResolveSite } from "../../../shared/layout/live-anchor-types.ts";
import type { ScenePainter } from "../../../shared/view/scene-painter.ts";
import type { Occupied } from "../../../shared/view/scene-labels.ts";
import type { DrawnStreetScene } from "../three/street-drawing.ts";
import type { BackdropFocus } from "../../../shared/three/city-mesh.ts";
import type { Span } from "../../../shared/three/scene-frame.ts";
import type { TrafficInstance, TrafficPose } from "../../../shared/three/traffic-models.ts";
import type { VehicleSnapshot, VehicleState } from "../layout/vehicle-inspection.ts";
import type { StreetPose } from "../three/street-movement.ts";
import type { StreetActor } from "../three/street-vehicle-picking.ts";
import type { StreetCut } from "./street-playback-types.ts";
import type { DistrictUi } from "./street-district-controls.ts";
import { vehicleDisplay } from "../layout/vehicle-inspection.ts";
import { streetActorAt, streetVehicleAt } from "../three/street-vehicle-picking.ts";
import { activeLandmarkNightEffects } from "../three/city-landmark-effects.ts";
import { streetRoadControls } from "./street-road-controls.ts";
import { streetDistrictControls } from "./street-district-controls.ts";
import { pedestrianFlow } from "../../../shared/view/street-foot-flow.ts";
import { mountMapLayersPicker, type TrafficFilter } from "../../../shared/view/map-layers-picker.ts";
import { createStreetTrafficHeatmap } from "./street-traffic-heatmap.ts";
import { DOT_INSTANCE_FLOATS } from "../../../shared/layout/walker-markers.ts";
import type { DotDraw } from "../../../shared/three/scene-frame.ts";
import { RAILWAY_PLATFORM_Y } from "../layout/city-map-levels.ts";

const captureRailAt = (mode: string, at: readonly number[]): number[] => {
  if (mode !== "train" && mode !== "rail") return at;
  const surfaceY = at[1] ?? 0;
  if (surfaceY > RAILWAY_PLATFORM_Y + 0.05) return at;
  return [at[0]!, RAILWAY_PLATFORM_Y + 1.05, at[2]!];
};

// The view state the playback reads and the map layers picker writes.
export interface PlaybackUi extends DistrictUi {
  showTraffic?: boolean | undefined;
  trafficFilter?: TrafficFilter | undefined;
  showTransit?: boolean | undefined;
  showActivity?: boolean | undefined;
  showWalkways?: boolean | undefined;
  showVitals?: boolean | undefined;
  showSentiments?: boolean | undefined;
  selected?: string | null | undefined;
}

// What the street world drives: poses and picking for the live frame, and the paint that follows a camera.
export interface StreetPlayback {
  agentPose(id: string): StreetPose | undefined;
  trackingPose(entry: TrackEntry): TrackedPose | undefined;
  vehicles(): ReadonlyMap<string, TrafficPose>;
  stationOccupancy(underground: UndergroundCutSpec, maxDepthMetres?: number): number;
  readonly vitals: Readonly<Record<string, LiveAgentVitals>> | undefined;
  readonly sentiments: Readonly<Record<string, LiveAgentSentiment>> | undefined;
  readonly hoveredAgent: string | null;
  onPaint(listener: (changedCamera: boolean) => void): void;
  vehicleAt(x: number, y: number): StreetActor | null;
  actorAt(x: number, y: number): StreetActor | null;
  districtAt(x: number, y: number): string | null;
  readonly editingStreet: boolean;
  roadTap(x: number, y: number): boolean;
  moveCamera(): void;
  draw(
    view: SceneCamera,
    pixelRatio: number,
    overlay: StreetCut | undefined,
    position: (reserved: Occupied[], vitalsOnly?: boolean) => void,
    detailFocus?: boolean,
    focus?: BackdropFocus | null,
    ghostSpans?: readonly Span[],
  ): void;
  set(frame: LiveFrame | null | undefined, animate: boolean | undefined, track?: () => boolean | undefined): void;
  dispose(): void;
}

const noVehicles: Pick<VehicleSnapshot, "vehicles" | "parked" | "driving" | "waiting"> = { vehicles: 0, parked: 0, driving: 0, waiting: 0 };
const isActor = (item: TrafficInstance): item is TrafficInstance & StreetActor => item.vehicleId === undefined || typeof item.vehicleId === "string";
const text = (value: unknown): string | undefined => (typeof value === "string" ? value : undefined);

// The traffic bodies as the vehicle panel reads them, keeping only the fields it can use.
function* vehicleStates(traffic: readonly TrafficInstance[]): Generator<VehicleState> {
  for (const item of traffic) {
    const fields = { vehicleId: text(item.vehicleId), driver: item.driver, service: text(item.service), waiting: item.waiting ? true : undefined,
      parked: item.parked, parkingPlace: text(item.parkingPlace), from: text(item.from), to: text(item.to), navigation: text(item.navigation),
      stop: text(item.stop), stopName: text(item.stopName), nextStop: text(item.nextStop), nextStopName: text(item.nextStopName),
      layoverUntil: typeof item.layoverUntil === "number" ? item.layoverUntil : undefined, passengers: item.passengers };
    yield { mode: item.mode, ...Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)) };
  }
}

// A moving resident needs another picture. Only a camera change or a resident
// entering or leaving the open floor needs new label positions.
export function streetPlaybackView(canvas: HTMLCanvasElement, city: DrawnStreetScene, project: Society, resolve: ResolveSite, painter: ScenePainter,
  toolbar: HTMLElement, ui: PlaybackUi, redrawCamera: () => void, inspectDriver: (driver: string) => void): StreetPlayback {
  const live = streetLive(canvas, city, project, resolve);
  let early: Parameters<StreetPlayback["set"]> | null = null, disposed = false;
  const wrongPlace = (): never => { throw Error("The street playback needs its world pane"); };
  const pane: HTMLElement = canvas.closest<HTMLElement>(".orbit-pane") ?? wrongPlace();
  const panel: HTMLElement = pane.closest<HTMLElement>(".map-panel") ?? wrongPlace();
  const syncHeatmapLayer = (): void => {
    heatmap.observe(live.frame, live.visibleWalkers, live.vehicleTraffic);
    heatmap.syncUi();
    paint();
  };
  const layersPicker = mountMapLayersPicker(pane, ui, {
    onTrafficChange: syncHeatmapLayer,
    onTransitChange: syncHeatmapLayer,
    onActivityChange: syncHeatmapLayer,
    onWalkwaysChange: () => paint(),
    onVitalsChange: () => paint(true),
    onSentimentsChange: () => paint(true),
  });
  const heatmap = createStreetTrafficHeatmap(canvas, city, ui, () => layersPicker.sync());
  const warning = document.createElement("output");
  warning.className = "city-route-warning";
  warning.hidden = true;
  pane.append(warning);
  const roads = streetRoadControls(canvas, toolbar, city.streetPaths, () => queue());
  const districts = streetDistrictControls(canvas, city, project, ui, () => queue());
  const stationCount = [...(city.transit?.stations.values() || [])].filter(s => s.terminal).length;
  pane.dataset.transitStations = String(stationCount);
  // What the scene was dressed in ("lamp:torch rail:cart-ruts"), so a test can read the costume instead of the pixels.
  pane.dataset.dressing = [...(city.dressed ?? [])].sort().join(" ");
  const fleet = vehicleDisplay(panel);
  fleet.inspect = inspectDriver;
  let traffic: TrafficInstance[] = [], actors: StreetActor[] = [], overlay: StreetCut | undefined, notify: ((changedCamera: boolean) => void) | undefined, canInspect = false;
  let camera: SceneCamera | undefined, ratio = 1, cut: StreetCut | undefined, labels: ((reserved: Occupied[], vitalsOnly?: boolean) => void) | undefined, detail: boolean | undefined;
  let activeFocus: BackdropFocus | null | undefined, activeGhostSpans: readonly Span[] | undefined;
  let lastHidden: ReadonlySet<string> | null | undefined, lastPhase: string | undefined, scheduled = 0, cameraDirty = false;
  let hoveredAgent: string | null = null, hoverRaf = 0;
  const space = canvas.parentElement;
  const hoverAbort = new AbortController();
  const bodyIdOf = (actor: StreetActor | null): string | null => {
    if (!actor || actor.service || actor.driver) return null;
    const body = actor.body;
    return typeof body === "object" && body !== null && "id" in body && typeof body.id === "string" ? body.id : null;
  };
  space?.addEventListener("pointermove", (event) => {
    if (!ui.showVitals || event.buttons || event.pointerType === "touch") return;
    if (hoverRaf) return;
    const hitBadge = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-vital-agent]")?.dataset["vitalAgent"] ?? null : null;
    hoverRaf = requestAnimationFrame(() => {
      hoverRaf = 0;
      let next = hitBadge;
      if (!next && !roads.editing && camera) {
        const rect = space.getBoundingClientRect();
        next = bodyIdOf(streetActorAt(city.mesh, camera, event.clientX - rect.left, event.clientY - rect.top, overlay, actors));
      }
      if (next !== hoveredAgent) {
        hoveredAgent = next;
        if (ui.showVitals) labels?.(districts.reserved, true);
      }
    });
  }, { signal: hoverAbort.signal });
  space?.addEventListener("pointerleave", () => {
    if (hoveredAgent) { hoveredAgent = null; if (ui.showVitals) labels?.(districts.reserved, true); }
  }, { signal: hoverAbort.signal });

  let hiddenCaptureActors: Set<string> | undefined;
  let captureWalkerDots: DotDraw | null = null;
  if (new URLSearchParams(location.search).get("capture") === "landing") {
    window.addEventListener("noopolis:capture-traffic", (event) => {
      if (!(event instanceof CustomEvent) || !camera) return;
      const view = camera;
      const worldNear = (event.detail as { worldNear?: { sx: number; sz: number; r: number } }).worldNear;
      const nearWorld = (at: number[]): boolean =>
        !worldNear || Math.hypot(at[0]! - worldNear.sx, at[2]! - worldNear.sz) <= worldNear.r;
      const items = traffic.flatMap((item) => {
        if (item.underground || item.parked || !nearWorld(item.at)) return [];
        const captureAt = captureRailAt(item.mode, item.at);
        const { x, y, depth } = view.project(captureAt);
        if (!worldNear && (x < 0 || y < 0 || x >= view.w || y >= view.h)) return [];
        return [{ id: item.id, mode: item.mode, x, y, depth, at: captureAt,
          stopped: typeof item.stop === "string" || (typeof item.layoverUntil === "number" && item.layoverUntil > 0),
          ...(typeof item.model === "string" && { model: item.model }),
          ...(typeof item.service === "string" && { service: item.service }) }];
      });
      const dots = captureWalkerDots;
      if (dots?.count) {
        const data = dots.data;
        for (let i = 0; i < dots.count; i++) {
          const o = i * DOT_INSTANCE_FLOATS;
          let at = [data[o]!, data[o + 1]!, data[o + 2]!];
          if (!nearWorld(at)) continue;
          if (worldNear && (at[1] ?? 0) < RAILWAY_PLATFORM_Y
            && Math.hypot(at[0]! - worldNear.sx, at[2]! - worldNear.sz) <= worldNear.r + 10) {
            at = [at[0]!, RAILWAY_PLATFORM_Y + 0.16, at[2]!];
          }
          const { x, y, depth } = view.project(at);
          if (!worldNear && (x < 0 || y < 0 || x >= view.w || y >= view.h)) continue;
          items.push({ id: `walker-dot/${i}`, mode: "walk", x, y, depth, at, stopped: false });
        }
      }
      (event.detail as { items: typeof items }).items = items;
    }, { signal: hoverAbort.signal });
    window.addEventListener("noopolis:capture-hide-actors", (event) => {
      if (!(event instanceof CustomEvent)) return;
      hiddenCaptureActors = Array.isArray(event.detail) ? new Set<string>(event.detail) : undefined;
      paint();
    }, { signal: hoverAbort.signal });
  }

  function paint(changedCamera = false): void {
    if (!camera) return;
    const profile = (globalThis as { __rushProfile?: { traffic: number; painter: number; districts: number; total: number }[] }).__rushProfile;
    const t0 = profile ? performance.now() : 0;
    live.prepare(cut);
    const drawn = live.traffic(cut, camera, ui.selected);
    traffic = drawn.items;
    captureWalkerDots = drawn.dots;
    const tTraffic = profile ? performance.now() : 0;
    const surfaceTraffic = traffic.filter(item => !item.underground);
    actors = surfaceTraffic.filter(isActor);
    if (pane.dataset.drawnWalkers !== String(drawn.drawnWalkers)) pane.dataset.drawnWalkers = String(drawn.drawnWalkers);
    if (pane.dataset.drawnWalkerDots !== String(drawn.drawnDots)) pane.dataset.drawnWalkerDots = String(drawn.drawnDots);
    if (pane.dataset.drawnWalkerRobots !== String(drawn.drawnRobots)) pane.dataset.drawnWalkerRobots = String(drawn.drawnRobots);
    const { vehicles, parked, driving, waiting } = fleet.update(vehicleStates(traffic)) ?? noVehicles;
    if (pane.dataset.liveVehicles !== String(vehicles)) pane.dataset.liveVehicles = String(vehicles);
    if (pane.dataset.liveCarsParked !== String(parked)) pane.dataset.liveCarsParked = String(parked);
    if (pane.dataset.liveCarsDriving !== String(driving)) pane.dataset.liveCarsDriving = String(driving);
    if (pane.dataset.liveCarsWaiting !== String(waiting)) pane.dataset.liveCarsWaiting = String(waiting);
    roads.hover(city.mesh, camera, cut, changedCamera);
    overlay = roads.decorate(live.network(cut, ui.showWalkways));
    const counts = {
      liveBuses: 0, liveTrains: 0, liveTrams: 0, liveSubways: 0, liveFerries: 0,
      liveBusRiders: 0, liveTramRiders: 0, liveTrainRiders: 0, liveSubwayRiders: 0, liveFerryRiders: 0, liveRailRiders: 0,
    };
    const runningLines = new Set<string>();
    const activeLines = new Set<string>();
    for (const item of traffic) if (item.service) {
      const pax = item.passengers?.length ?? 0;
      const svc = typeof item.service === "string" ? item.service : "";
      if (svc) {
        runningLines.add(svc);
        if (pax > 0) activeLines.add(svc);
      }
      if (item.mode === "bus") { counts.liveBuses++; counts.liveBusRiders += pax; }
      else if (item.mode === "ferry") { counts.liveFerries++; counts.liveFerryRiders += pax; }
      else if (item.mode === "subway") { counts.liveSubways++; counts.liveSubwayRiders += pax; counts.liveRailRiders += pax; }
      else if (item.mode === "tram") { counts.liveTrams++; counts.liveTramRiders += pax; counts.liveRailRiders += pax; }
      else { counts.liveTrains++; counts.liveTrainRiders += pax; counts.liveRailRiders += pax; }
    }
    if (pane.dataset.liveTransitLines !== String(runningLines.size)) pane.dataset.liveTransitLines = String(runningLines.size);
    if (pane.dataset.liveActiveLines !== String(activeLines.size)) pane.dataset.liveActiveLines = String(activeLines.size);
    // Each drawn vehicle as mode:model ("bus:carriage"); walkers are robots and not listed.
    const models = [...new Set(surfaceTraffic.filter(item => item.model !== "robot").map(item => item.mode + ":" + item.model))].sort().join(" ");
    if (pane.dataset.liveVehicleModels !== models) pane.dataset.liveVehicleModels = models;
    for (const [key,count] of Object.entries(counts))
      if (pane.dataset[key] !== String(count)) pane.dataset[key] = String(count);
    canInspect = parked + driving + waiting + counts.liveBuses + counts.liveTrams + counts.liveTrains + counts.liveFerries > 0;
    const names = districts.prepare(camera, cut, !!detail || (cut?.amount ?? 0) > .72, roads.editing);
    const tDistricts = profile ? performance.now() : 0;
    const visible = hiddenCaptureActors ? surfaceTraffic.filter(item => !hiddenCaptureActors?.has(item.id)) : surfaceTraffic;
    const figures = ui.showWalkways ? pedestrianFlow(visible) : visible;
    // The train sheds' glass goes over the trains and platforms under it: drawn with the traffic, after the solid bodies.
    // While a building stands open its floors draw after the traffic, so the glass, which keeps its depth, steps aside.
    const sheds = city.sheds && !(cut?.amount ?? 0) ? city.sheds : undefined;
    const nightFx = !(cut?.amount ?? 0)
      ? activeLandmarkNightEffects(city.landmarkEffects, live.lighting.glow, live.motion?.minute ?? 0, live.motion?.tick ?? 0)
      : [];
    const extras = sheds || nightFx.length ? [...figures, ...(sheds ?? []), ...nightFx] : figures;
    const idle = painter.paint({ camera, ratio, mesh: city.mesh, ...(overlay && { overlay }),
      ...(activeFocus !== undefined && { focus: activeFocus }), ...(activeGhostSpans?.length ? { ghostSpans: activeGhostSpans } : {}),
      traffic: extras, ...(drawn.dots && { dots: drawn.dots }), lighting: live.lighting,
      atmosphere: live.atmosphere(camera), districts: names, selected: ui.selected, motion: live.motion });
    pane.toggleAttribute("data-idle-actors", idle);
    // The map's tiles build a few a frame: draw again until the tiles in view are in.
    const mapTiles = painter.tiles();
    if (mapTiles) {
      const held = String(mapTiles.resident);
      if (pane.dataset.mapTiles !== held) pane.dataset.mapTiles = held;
      const pending = String(mapTiles.pending);
      if (pane.dataset.mapTilesPending !== pending) pane.dataset.mapTilesPending = pending;
      if (mapTiles.pending) queue();
    }
    live.paint(cut);
    heatmap.draw(camera, ratio);
    if (warning.textContent !== live.warning) {
      warning.textContent = live.warning;
      warning.hidden = !live.warning;
    }
    if (changedCamera || ((cut?.amount ?? 0) > .72 && (cut?.hidden !== lastHidden || live.housePhase !== lastPhase))) labels?.(districts.reserved, false);
    else if (ui.showVitals || ui.showSentiments !== false) labels?.(districts.reserved, true);
    lastHidden = cut?.hidden; lastPhase = live.housePhase;
    notify?.(changedCamera);
    if (profile && t0) {
      const tEnd = performance.now();
      profile.push({
        traffic: tTraffic - t0,
        districts: tDistricts - tTraffic,
        painter: tEnd - tDistricts,
        total: tEnd - t0,
      });
    }
  }
  function queue(cameraChanged = false): void {
    cameraDirty ||= cameraChanged;
    if (!scheduled) scheduled = requestAnimationFrame(() => {
      scheduled = 0;
      if (cameraDirty) { cameraDirty = false; redrawCamera(); }
      else paint();
    });
  }
  const view: StreetPlayback = {
    agentPose: live.agentPose,
    trackingPose: entry => live.trackingPose(entry),
    vehicles: () => live.vehicles,
    stationOccupancy: live.stationOccupancy,
    get vitals() { return live.vitals; },
    get sentiments() { return live.sentiments; },
    get hoveredAgent() { return hoveredAgent; },
    onPaint: listener => { notify = listener; },
    vehicleAt: (x, y) => !roads.editing && camera && canInspect && !districts.hit(x, y)
      ? streetVehicleAt(city.mesh, camera, x, y, overlay, actors) : null,
    actorAt: (x, y) => !roads.editing && camera ? streetActorAt(city.mesh, camera, x, y, overlay, actors) : null,
    districtAt: districts.hit,
    get editingStreet() { return roads.editing; },
    roadTap: (x, y) => roads.tap(city.mesh, camera, x, y, cut),
    moveCamera: () => queue(true),
    draw(view, pixelRatio, overlay, position, detailFocus, focus, ghostSpans) {
      if (scheduled) cancelAnimationFrame(scheduled);
      scheduled = 0;
      cameraDirty = false;
      camera = view; ratio = pixelRatio; cut = overlay; labels = position; detail = detailFocus;
      activeFocus = focus; activeGhostSpans = ghostSpans;
      paint(true);
    },
    set(frame, animate, track) {
      // A real map's first frame waits for the floors its people stay on; a later frame takes its place meanwhile.
      const waiting = frame ? live.whenPrepared() : null;
      if (waiting || early) {
        early = [frame, animate, track];
        if (waiting) void waiting.then(() => {
          const pending = early;
          early = null;
          if (pending && !disposed) view.set(...pending);
        });
        return;
      }
      roads.observe(frame);
      live.set(frame);
      heatmap.observe(live.frame, live.visibleWalkers, live.vehicleTraffic);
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
      disposed = true;
      cancelAnimationFrame(scheduled);
      cancelAnimationFrame(hoverRaf);
      hoverAbort.abort();
      roads.dispose();
      districts.dispose();
      layersPicker.dispose();
      heatmap.dispose();
      warning.remove();
      delete fleet.inspect;
      fleet.clear();
      live.dispose();
    },
  };
  return view;
}
