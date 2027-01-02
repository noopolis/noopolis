import { touchView } from "./street-touch-view.ts";
import type { StreetLive, TrackedPose, TrackEntry } from "./street-live.ts";
import type { Society } from "@noopolis/model";
import type { Point, UndergroundCutSpec, SceneCamera } from "../../../shared/layout/index.ts";
import { frameWork, onRetryWake, renderLook, WORLD_FIRST_VIEW_READY_EVENT, type LiveFrame, type LiveAgentVitals, type LiveAgentSentiment } from "../../../core/index.ts";
import type { ScenePainter, Occupied } from "../../../shared/view/index.ts";
import type { DrawnStreetScene } from "../three/street-drawing.ts";
import type { BuildingSection, BackdropFocus, Span, TrafficInstance, TrafficItem, TrafficPose } from "../../../shared/three/index.ts";
import type { StreetPose } from "../three/street-movement.ts";
import type { StreetCut } from "./street-playback-types.ts";
import type { DistrictUi } from "./street-district-controls.ts";
import { vehicleDisplay, type VehicleSnapshot } from "../layout/vehicle-inspection.ts";
import { doralDrawing } from "../three/doral-parts.ts";
import { streetActorAt, streetVehicleAt, type StreetActor } from "../three/street-vehicle-picking.ts";
import { activeLandmarkNightEffects } from "../three/city-landmark-effects.ts";
import { berlinHbfGlbDraws } from "../three/berlin-hbf-glb.ts";
import { hbfReplacedKeys } from "../three/berlin-hbf-platforms.ts";
import { stationGlbDraws, stationsReplacedKeys } from "../three/berlin-station-models.ts";
import { stoneGlbDraws, stoneReplacedKeys, stoneReplacedSpans } from "../three/berlin-stone-models.ts";
import { withoutSurveyedStops } from "../three/city-survey.ts";
import { hallOpen, stationPlaceGlbDraws } from "../three/station-place-glb.ts";
import { hallFarBody } from "../three/station-hall-far.ts";
import { cityMapFor } from "../layout/city-map-crop.ts";
import { clearStationScreenCaches } from "../three/station-screens-kit.ts";
import { colosseumDraw } from "./colosseum.ts";
import { opensAs } from "./night-street-life.ts";
import { activeVenueItems } from "../three/pompeii-venue-meshes.ts";
import { streetRoadControls } from "./street-road-controls.ts";
import { streetDistrictControls } from "./street-district-controls.ts";
import { pedestrianFlow, mountMapLayersPicker, type TrafficFilter } from "../../../shared/view/index.ts";
import { bodyCrowns, cardReturned, cityStands, onLibraryLoaded, onPaintingAtlasLoaded, onTreeAssetLoaded, paintWithBodyBudget, streetPixelRatio, warmOpeningTreeAtlas, zoomDetail } from "../../../shared/three/index.ts";
import { createStreetTrafficHeatmap } from "./street-traffic-heatmap.ts";
import { redrawWhenRestored, StreetRepaint } from "./street-repaint.ts";
import { idleStreetWork } from "./street-idle-prepare.ts";
import type { DrawnTraffic } from "./street-walkers.ts";
import { trafficStage } from "./street-traffic-stage.ts";
import { trafficEntities, vehicleStates } from "./street-vehicle-states.ts";
import { streetActivity } from "./street-activity.ts";
import { captureStreetTraffic } from "./street-traffic-capture.ts";
import { openingTileTraffic } from "./street-opening-tiles.ts";
// The view state the playback reads and the map layers picker writes.
export interface PlaybackUi extends DistrictUi {
  showTraffic?: boolean | undefined;
  trafficFilter?: TrafficFilter | undefined;
  showTransit?: boolean | undefined;
  showActivity?: boolean | undefined;
  showWalkways?: boolean | undefined;
  showVitals?: boolean | undefined;
  showSentiments?: boolean | undefined;
  /** While the city tour plays its shots are kept clear of clouds and rain. */
  cityTourPlaying?: boolean | undefined;
  selected?: string | null | undefined;
}
// What the street world drives: poses and picking for the live frame, and the paint that follows a camera.
export interface StreetPlayback {
  walkers(): readonly TrafficInstance[];
  agentPose(id: string): StreetPose | undefined;
  // The top of a body's head as last painted, where its name stands (three/body-crown.ts).
  crown(id: string): Point | undefined;
  trackingPose(entry: TrackEntry): TrackedPose | undefined;
  vehicles(): ReadonlyMap<string, TrafficPose>;
  /** Every vehicle the last frame drew, parked and road traffic included. */
  drawnVehicles(): readonly TrafficPose[];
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
  draw(view: SceneCamera, overlay: StreetCut | undefined, position: (reserved: Occupied[], vitalsOnly?: boolean) => void, detailFocus?: boolean,
    focus?: BackdropFocus | null, ghostSpans?: readonly Span[], sections?: readonly BuildingSection[]): void;
  set(frame: LiveFrame | null | undefined, animate: boolean | undefined, track?: () => boolean | undefined): void;
  dispose(): void;
}
const noVehicles: Pick<VehicleSnapshot, "vehicles" | "parked" | "driving" | "waiting"> = { vehicles: 0, parked: 0, driving: 0, waiting: 0 };
const isActor = (item: TrafficInstance): item is TrafficInstance & StreetActor => item.vehicleId === undefined || typeof item.vehicleId === "string";
// A moving resident needs another picture, and its name moves with it in the same frame.
export function streetPlaybackView(canvas: HTMLCanvasElement, city: DrawnStreetScene, project: Society, live: StreetLive, painter: ScenePainter,
  toolbar: HTMLElement, ui: PlaybackUi, redrawCamera: () => void, inspectDriver: (driver: string) => void): StreetPlayback {
  let early: Parameters<StreetPlayback["set"]> | null = null, disposed = false, frameVersion = 0;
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
  const activity = streetActivity(pane, project);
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
  let crowns: (id: string) => Point | undefined = () => undefined;
  let traffic: TrafficInstance[] = [], actors: StreetActor[] = [], overlay: StreetCut | undefined, notify: ((changedCamera: boolean) => void) | undefined, canInspect = false;
  let entities: readonly (TrafficPose | TrafficInstance)[] = [];
  let camera: SceneCamera | undefined, cut: StreetCut | undefined, labels: ((reserved: Occupied[], vitalsOnly?: boolean) => void) | undefined, detail: boolean | undefined;
  let sections: readonly BuildingSection[] | undefined, lastFraming = 0;
  let activeFocus: BackdropFocus | null | undefined, activeGhostSpans: readonly Span[] | undefined;
  let cameraDirty = false, hoveredAgent: string | null = null, hoverRaf = 0;
  const space = canvas.parentElement, hoverAbort = new AbortController();
  const pixelRatio = streetPixelRatio(queue, hoverAbort.signal);
  if (city.mapCity && city.mesh.backdrop?.usesTreeAtlas && painter.moveCamera) {
    pane.addEventListener(WORLD_FIRST_VIEW_READY_EVENT, () => warmOpeningTreeAtlas(hoverAbort.signal,
      city.mapCity === "rome" && renderLook() === "detailed"),
    { once: true, signal: hoverAbort.signal });
  }
  let displayed: readonly TrafficItem[] | undefined;
  const refresh = (view: SceneCamera, drawn: DrawnTraffic, items = displayed ?? drawn.items) => {
    painter.paint({ camera: view, ratio: 1, mesh: city.mesh, traffic: items,
      dots: drawn.dots, people: drawn.people, lighting: live.lighting, motion: live.motion, selected: ui.selected }, true);
  };
  const stage = trafficStage(live, queue, hoverAbort.signal, painter.moveCamera, refresh, painter.canRefreshTraffic), prepare = idleStreetWork(canvas, hoverAbort.signal);
  let stationStands = false, labelsPending = false, opening = !!city.mesh.backdrop;
  delete pane.dataset.mapOpeningComplete;
  const openingTiles = openingTileTraffic(!!city.mapCity && opening && !!painter.moveCamera, hoverAbort.signal);
  const move = touchView(space, hoverAbort.signal, painter, () => queue(true), function* (view) {
    const drawn = yield* live.trafficSteps(2, undefined, view, ui.selected, stationStands, queue);
    yield;
    refresh(view, drawn, [...drawn.items.filter(item => !item.underground), ...drawn.crowd]);
    stage.touched(drawn);
  });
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
      if (next !== hoveredAgent) { hoveredAgent = next;
        if (ui.showVitals) labels?.(districts.reserved, true);
      }
    });
  }, { signal: hoverAbort.signal });
  space?.addEventListener("pointerleave", () => {
    if (hoveredAgent) { hoveredAgent = null; if (ui.showVitals) labels?.(districts.reserved, true); }
  }, { signal: hoverAbort.signal });
  let hiddenCaptureActors: Set<string> | undefined;
  captureStreetTraffic(hoverAbort.signal, () => camera, () => entities, (hidden) => {
    hiddenCaptureActors = hidden;
    paint();
  });
  function paint(changedCamera = false): void {
    paintWithBodyBudget(() => paintScene(changedCamera), queue);
  }
  function paintScene(changedCamera: boolean): void {
    if (!camera) return;
    if (move(city.mapCity && !cut ? camera : undefined, live.frame?.renderTick)) { stage.moved(); return; }
    city.refresh?.();
    const viewer = camera.perspective?.viewer;
    live.prepare(cut, viewer);
    const cityMap = city.mapCity ? cityMapFor(city.mapCity, city.mapArea) : undefined;
    const landmarkModels = zoomDetail(canvas, camera) < 2 ? [] : [...berlinHbfGlbDraws(cityMap, camera, cut?.id, cut?.inside?.index), ...stationGlbDraws(cityMap, camera), ...stoneGlbDraws(cityMap, camera, cut?.id === undefined ? undefined : city.places.get(cut.id)?.building ?? city.buildings.get(cut.id)), ...stationPlaceGlbDraws(cityMap, camera)];
    const ready = (owner: string): boolean => landmarkModels.some(m => m.owner === owner && painter.landmarkReady?.(m.id)), hbfGlbReady = ready("hauptbahnhof");
    const replacedKeys = [...(hbfGlbReady && cityMap ? hbfReplacedKeys(cityMap) : []), ...stationsReplacedKeys(cityMap, ready), ...stoneReplacedKeys(cityMap, ready, city.mesh.backdrop?.partsOf)];
    const slice = !!city.mapCity && !!live.frame && !ui.cityTourPlaying;
    const openingMode = openingTiles.mode(changedCamera || !!cut || !!camera.perspective);
    stationStands = hbfGlbReady;
    const drawnView = camera, drawn = openingTiles.draw(openingMode, () => stage.draw(slice, cut, drawnView, ui.selected, hbfGlbReady, changedCamera, opening));
    if (!drawn) { labelsPending ||= changedCamera; return; }
    changedCamera ||= labelsPending;
    labelsPending = false;
    // Who sits in the plenary hall is drawn at its table (doral-hall-people.ts) and has no second body.
    const hall = cut ? undefined : doralDrawing(city.mapCity)?.hall(camera, live.frame?.agents, city.mesh.looks);
    traffic = viewer ? drawn.items.filter(item => item.id !== viewer && item.body?.id !== viewer) : drawn.items; if (hall) traffic = traffic.filter((item) => !hall.agents.has(item.id));
    entities = trafficEntities(traffic);
    // The open floor's figures, then the city's own: where a seated or sleeping body's name stands this frame.
    const floors = (cut?.layers ?? []).filter((l) => l.alpha > 0 && (l.floor === undefined || l.floor === cut?.inside?.index)).map((l) => l.mesh);
    crowns = bodyCrowns(traffic, [...floors, city.mesh], city.mesh.looks, live.motion, camera);
    const surfaceTraffic = traffic.filter(item => !item.underground);
    actors = surfaceTraffic.filter(isActor);
    if (pane.dataset.drawnWalkers !== String(drawn.drawnWalkers)) pane.dataset.drawnWalkers = String(drawn.drawnWalkers);
    if (pane.dataset.drawnWalkerDots !== String(drawn.drawnDots)) pane.dataset.drawnWalkerDots = String(drawn.drawnDots);
    if (pane.dataset.drawnWalkerRobots !== String(drawn.drawnRobots)) pane.dataset.drawnWalkerRobots = String(drawn.drawnRobots);
    // Bodies drawn in a look other than the robot (looks only), for tests and captures.
    let looked = 0;
    for (const item of traffic) if (item.body?.look) looked++;
    if (pane.dataset.drawnBodyLooks !== String(looked)) pane.dataset.drawnBodyLooks = String(looked);
    // The idle bodies' clock in whole seconds (body-idle.ts), so a capture can find a habit ahead of time.
    const idleSecond = String(Math.floor(live.motion?.idle ?? 0));
    if (pane.dataset.idleSecond !== idleSecond) pane.dataset.idleSecond = idleSecond;
    const { vehicles, parked, driving, waiting } = fleet.update(vehicleStates(entities)) ?? noVehicles;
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
    for (const item of entities) if (item.service) {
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
    const view = camera, names = frameWork("labels", () => districts.prepare(view, cut, !!detail || (cut?.amount ?? 0) > .72, roads.editing));
    const visible = hiddenCaptureActors ? surfaceTraffic.filter(item => !hiddenCaptureActors?.has(item.consist?.id ?? item.id)) : surfaceTraffic;
    const figures = ui.showWalkways ? pedestrianFlow(visible) : visible;
    const hbfShell = hbfGlbReady ? city.buildings.get("hauptbahnhof")?.shell : undefined;
    const replacedSpans: readonly Span[] = [...stoneReplacedSpans(city.mapCity, city.buildings, ready),
      ...(hbfShell && hbfShell.end !== undefined && hbfShell.first !== undefined && hbfShell.end > hbfShell.first ? [[hbfShell.first, hbfShell.end] as const] : [])];
    const farHall = hallOpen(cityMap, camera) ? [] : hallFarBody(cityMap);
    // The train sheds' glass goes over the trains and platforms under it: drawn with the traffic, after the solid bodies.
    // While a building stands open or an authored GLB replaces it, the placeholder shed glass steps aside.
    const sheds = city.sheds && !(cut?.amount ?? 0) && !hbfGlbReady ? city.sheds : undefined;
    const nightFx = !(cut?.amount ?? 0)
      ? activeLandmarkNightEffects(city.landmarkEffects, live.lighting.glow, live.motion?.minute ?? 0, live.motion?.tick ?? 0)
      : [];
    const venueFx = !(cut?.amount ?? 0) ? activeVenueItems(city.venueMeshes, live.motion?.minute ?? 0, live.frame?.weather ?? undefined, camera) : [];
    const extras = sheds || nightFx.length || venueFx.length || farHall.length || drawn.crowd.length ? [...figures, ...farHall, ...(sheds ?? []), ...nightFx, ...venueFx, ...drawn.crowd] : figures;
    // The positions change in place. Keep the same sheds, glass and evening lights between placements.
    displayed = stage.blending ? extras : undefined;
    const ratio = camera.w < 640 && doralDrawing(city.mapCity) ? Math.min(pixelRatio(camera), 1.4) : pixelRatio(camera), arena = colosseumDraw(cityMap, (b) => {
      const id = opensAs(cityMap!, b.index, city.buildings);
      return { camera: view, pane, open: cut, ghosts: activeGhostSpans, id, place: city.buildings.get(id), square: city.buildings.get("colosseum-plaza"), minute: live.motion?.minute, weather: live.frame?.weather ?? undefined, sun: live.lighting.sun?.shadowDirection, again: queue };
    });
    // When the authored underground Tiefbahnhof GLB is active on Floor 0, suppress the coarse cutaway boxes/block train.
    const paintOverlay = overlay && hbfGlbReady && cut?.id === "hauptbahnhof" && cut?.inside?.index === 0
      ? { ...overlay, layers: [] }
      : overlay;
    const idle = painter.paint({ again: queue, camera, ratio, mesh: city.mesh, openingTiles: openingMode, openingStill: !live.frame && !changedCamera && !nightFx.length && !venueFx.length, ...(paintOverlay && { overlay: paintOverlay }),
      ...(activeFocus !== undefined && { focus: activeFocus }), ...(activeGhostSpans?.length ? { ghostSpans: activeGhostSpans } : {}),
      sections, traffic: extras, ...(drawn.dots && { dots: drawn.dots }), ...(drawn.people && { people: hall ? { ...drawn.people, far: [...drawn.people.far, ...hall.figures] } : drawn.people }), lighting: live.lighting,
      atmosphere: live.atmosphere(camera, !!ui.cityTourPlaying), districts: names, selected: ui.selected, motion: live.motion,
      openWindows: live.applause?.open, shut: withoutSurveyedStops(city.mapCity, city.mesh, live.shut),
      ...(landmarkModels.length ? { landmarkModels } : {}),
      ...(replacedSpans.length ? { replacedSpans } : {}), ...arena,
      ...(replacedKeys.length ? { replacedKeys } : {}) });
    pane.toggleAttribute("data-idle-actors", idle);
    activity.update(painter.posed());
    const characters = String(painter.characters());
    if (pane.dataset.drawnCharacters !== characters) pane.dataset.drawnCharacters = characters;
    const mapTiles = painter.tiles();
    if (mapTiles) {
      openingTiles.report(pane, mapTiles);
      if (!mapTiles.pending && pane.dataset.mapOpeningComplete === undefined) {
        opening = false;
        pane.dataset.mapOpeningComplete = "";
      }
      const held = String(mapTiles.resident), pending = String(mapTiles.pending);
      if (pane.dataset.mapTiles !== held) pane.dataset.mapTiles = held;
      if (pane.dataset.mapTilesPending !== pending) pane.dataset.mapTilesPending = pending;
      if (mapTiles.pending && !mapTiles.asyncOnly) queue(); else cityStands();
      if (city.drawnDetailParts !== undefined && Number(pane.dataset.mapDetailParts) !== city.drawnDetailParts) pane.dataset.mapDetailParts = String(city.drawnDetailParts);
      city.openingDetails?.(camera, mapTiles.pending === 0, queue, hoverAbort.signal, space);
    }
    if (drawn.coming) queue(); // So does the ground its people walk on: a paused city too shows all of them.
    live.paint(cut); heatmap.draw(camera, ratio);
    if (city.mapCity && live.frame && (project.population || project.populationSettings)) prepare?.(live.prepareSquares, () => live.prepareSquares(view));
    if (warning.textContent !== live.warning) {
      warning.textContent = live.warning;
      warning.hidden = !live.warning;
    }
    // Names follow their bodies on open floors. Shared labels move only when the camera or floor changes.
    if (changedCamera || (cut?.amount ?? 0) > .72) labels?.(districts.reserved, false);
    else labels?.(districts.reserved, true);
    notify?.(changedCamera);
  }
  const repaint = new StreetRepaint(() => {
    if (cameraDirty) { cameraDirty = false; redrawCamera(); } else paint();
  });
  function queue(cameraChanged = false): void { cameraDirty ||= cameraChanged; repaint.queue(cameraChanged); }
  redrawWhenRestored(canvas, () => { cardReturned(); queue(true); }, hoverAbort.signal);
  const stopAsyncWatch = [onTreeAssetLoaded(() => queue()), onPaintingAtlasLoaded(() => queue()), onLibraryLoaded(() => queue())];
  stopAsyncWatch.push(onRetryWake(queue));
  const view: StreetPlayback = {
    walkers: () => traffic,
    agentPose: live.agentPose,
    crown: (id) => painter.crown(id) ?? crowns(id),
    trackingPose: entry => live.trackingPose(entry),
    vehicles: () => live.vehicles,
    drawnVehicles: () => live.drawnVehicles,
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
    draw(view, overlay, position, detailFocus, focus, ghostSpans, buildingSections) {
      sections = buildingSections; lastFraming = performance.now();
      repaint.cancel();
      cameraDirty = false;
      camera = view; cut = overlay; labels = position; detail = detailFocus;
      activeFocus = focus; activeGhostSpans = ghostSpans;
      paint(true);
      repaint.drawn();
    },
    set(frame, animate, track) {
      const version = ++frameVersion;
      if (stage.hold(frame && animate ? () => view.set(frame, animate, track) : undefined)) return;
      // A real map's first frame waits for the floors its people stay on; a later frame takes its place meanwhile.
      const waiting = frame ? live.whenPrepared() : null;
      if (waiting || early) {
        // Resolving the first street poses can take a full task. Paint them on the
        // next animation frame instead of drawing in the preparation callback.
        early = [frame, true, track];
        if (waiting) void waiting.then(() => {
          const pending = early;
          early = null;
          if (pending && !disposed) view.set(...pending);
        });
        return;
      }
      // Loading a saved city can restore every walker at once. Place them now, then draw that first
      // frame on the next paint, including when the restored simulation is paused.
      const firstCityFrame = city.mapSkip && frame && !live.frame;
      roads.observe(frame);
      const pendingGuests = stage.set(frame);
      // A paused frame gets no next tick to place a guest whose floor was still being prepared.
      if (pendingGuests) void pendingGuests.then(() => {
        if (!disposed && version === frameVersion) view.set(frame, animate, track);
      });
      heatmap.observe(live.frame, live.visibleWalkers, live.vehicleTraffic);
      const changed = track?.();
      const tracked = !!camera?.perspective?.walkingTo || changed || (sections !== undefined && performance.now() - lastFraming >= 100);
      if (animate || firstCityFrame) queue(tracked);
      else if (cameraDirty || tracked) redrawCamera();
      else {
        repaint.cancel();
        paint();
      }
    },
    dispose() {
      disposed = true;
      for (const stop of stopAsyncWatch) stop();
      repaint.cancel();
      cancelAnimationFrame(hoverRaf);
      hoverAbort.abort();
      roads.dispose();
      districts.dispose();
      layersPicker.dispose();
      heatmap.dispose();
      warning.remove();
      activity.dispose();
      delete fleet.inspect;
      fleet.clear();
      clearStationScreenCaches();
      live.dispose();
    },
  };
  return view;
}
