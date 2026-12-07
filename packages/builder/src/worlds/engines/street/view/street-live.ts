import { streetLocator } from "../../../shared/layout/live-anchors.ts";
import { housePhase, type HousePhase } from "../../../shared/layout/house-routines.ts";
import type { Anchor, ResolveSite } from "../../../shared/layout/live-anchor-types.ts";
import { footFlowState } from "../../../shared/view/street-foot-flow.ts";
import { DEFAULT_CLIMATE_DAY, sceneArchitecture, sceneLayout, type Society } from "@noopolis/model";
import { smooth } from "../../../contract/live-frame.ts";
import { liveLayer, type LiveLayer } from "../../../shared/view/live-layer.ts";
import { createWalkGaitTracker } from "../../../shared/layout/walk-gait.ts";
import { atSeat } from "../../../shared/layout/live-pose.ts";
import type { SceneCamera } from "../../../shared/layout/scene-camera.ts";
import type { CityLight, SunContext } from "../../../shared/layout/city-lighting.ts";
import { cityById, cityOfProject } from "../layout/city-registry.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { cityMesh, type CityMesh } from "../../../shared/three/city-mesh.ts";
import { liftCabSolids } from "../../../shared/layout/vertical-links.ts";
import { parseLiftService } from "../layout/street-lift-service.ts";
import type { DotDraw } from "../../../shared/three/scene-frame.ts";
import type { LiveAgent, LiveAgentVitals, NormalizedLiveFrame } from "../../../contract/live-frame.ts";
import { createSentimentTracker, deriveFrameSentiments, type LiveAgentSentiment } from "../../../contract/live-sentiment.ts";
import { createStreetRouter } from "../layout/street-paths.ts";
import { streetPose, streetServices, walkwayMesh, type CohortDoor, type PoseFields, type RecordedPlaces, type StreetPose } from "../three/street-movement.ts";
import { streetFleet, type FleetCar } from "../layout/street-vehicles.ts";
import { streetLampPools, type LampStream } from "../layout/street-lights.ts";
import { waitingRiders, type WaitingAgent } from "../layout/street-platform-crowd.ts";
import { trafficInstances, type TrafficInstance, type TrafficPose } from "../../../shared/three/traffic-models.ts";
import { createCityWeather, type WeatherStreams } from "../../../shared/layout/city-weather.ts";
import { streetWeatherSurface, streetWeatherSurfaceInSteps } from "../../../shared/three/city-weather-surface.ts";
import { publicMode } from "../layout/street-transit-world.ts";
import type { StreetScene } from "../layout/street-scene.ts";
import type { StreetCut } from "./street-playback-types.ts";
import { crowdPlaces } from "./street-crowd-places.ts";
import { sceneryTraffic } from "./street-scenery-trains.ts";
import { createStreetWalkers } from "./street-walkers.ts";

// A vehicle body of the live frame: a car with its driver, or a bus, tram or train on its service.
interface LiveVehicle { id: string; mode: string; service?: string; offstage?: boolean; at?: number[]; stop?: string; nextStop?: string; [field: string]: unknown }
type ServiceBody = LiveVehicle & { service: string; at: number[] };
// The part of a live agent the platform crowd counts (it takes fields without undefined).
const waitingAgent = (agent: LiveAgent): WaitingAgent => ({ id: agent.id, ...(agent.stage !== undefined && { stage: agent.stage }),
  ...(agent.service !== undefined && { service: agent.service }), ...(agent.board !== undefined && { board: agent.board }),
  ...(agent.departedAt !== undefined && { departedAt: agent.departedAt }) });
const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object";
const isVehicle = (value: unknown): value is LiveVehicle => isRecord(value) && typeof value["id"] === "string" && typeof value["mode"] === "string";
const isCar = (value: LiveVehicle): value is FleetCar => typeof value["driver"] === "string";

// The building and floor an agent stands in, when it is indoors.
function insideOf(pose: PoseFields): { id?: string; floor?: number } {
  const inside = pose.inside;
  if (!isRecord(inside)) return {};
  const { id, floor } = inside;
  return { ...(typeof id === "string" && { id }), ...(typeof floor === "number" && { floor }) };
}

// What follows an agent or a vehicle: its pose, or an anchor when the live frame has not placed it.
export type TrackedPose = StreetPose | TrafficPose | Anchor;
export interface TrackEntry { type?: string | undefined; vehicleId?: string | undefined; id: string }
export type Atmosphere = (Partial<WeatherStreams> & { lamps?: LampStream | undefined }) | null;

export interface DrawnTraffic {
  readonly items: TrafficInstance[];
  readonly dots: DotDraw | null;
  readonly drawnWalkers: number;
  readonly drawnDots: number;
  readonly drawnRobots: number;
}

export interface StreetLive {
  set(frame: unknown): void;
  // Null once the floors people stay on are worked out, or where a first frame may work them out itself; until then on
  // a real map, a promise for them that also hurries their working out (the first frame waits for it rather than
  // planning and furnishing them in one long task).
  whenPrepared(): Promise<void> | null;
  agentPose(id: string): StreetPose | undefined;
  readonly vehicles: ReadonlyMap<string, TrafficPose>;
  trackingPose(entry: TrackEntry): TrackedPose | undefined;
  readonly warning: string;
  readonly bedtime: boolean;
  readonly housePhase: HousePhase;
  readonly lighting: CityLight;
  readonly motion: LiveLayer["motion"];
  readonly vitals: Readonly<Record<string, LiveAgentVitals>> | undefined;
  readonly sentiments: Readonly<Record<string, LiveAgentSentiment>> | undefined;
  readonly frame: NormalizedLiveFrame | null | undefined;
  readonly visibleWalkers: readonly StreetPose[];
  readonly vehicleTraffic: readonly TrafficPose[];
  atmosphere(camera: SceneCamera): Atmosphere;
  network(overlay: StreetCut | undefined, show: boolean | undefined): StreetCut | undefined;
  traffic(overlay: StreetCut | undefined, camera: SceneCamera, selectedId?: string | null): DrawnTraffic;
  prepare(overlay: StreetCut | undefined): void;
  paint(overlay: StreetCut | undefined): void;
  dispose(): void;
}

function streetSunContext(project: Society, mapCity?: string): SunContext {
  const city = (mapCity ? cityById(mapCity) : undefined) ?? cityOfProject(project);
  const rawDay = project.liveWeather?.day;
  const day = (typeof rawDay === "number" && Number.isFinite(rawDay) ? rawDay : DEFAULT_CLIMATE_DAY) + 1;
  if (city) {
    const [lat, lon] = city.definition.map.origin;
    const { timeZone } = city.definition;
    return { lat, lon, dayOfYear: day, ...(timeZone ? { timeZone } : {}) };
  }
  if (sceneLayout(project) === "roman-empire") return { lat: 41.9028, lon: 12.4964, dayOfYear: day, timeZone: "Europe/Rome" };
  return { lat: 52.3731, lon: 4.8929, dayOfYear: day, timeZone: "Europe/Amsterdam" };
}

// The street engine keeps its own camera and scene. This adapter says where its places are,
// which seated figures a live agent replaces, and where the weather has to stay outside.

export function streetLive(canvas: HTMLCanvasElement, city: StreetScene, project: Society, resolve: ResolveSite): StreetLive {
  const layer = liveLayer(canvas, project, streetSunContext(project, city.mapCity)), lookup = streetLocator(city, project, resolve);
  // The floors people stay on and the ground the weather falls on are worked out while the page is idle, so the first
  // frame finds them ready.
  let surface: ReturnType<typeof streetWeatherSurface> | undefined;
  const weatherSurface = (): ReturnType<typeof streetWeatherSurface> => surface ??= streetWeatherSurface(city);
  const preparing = (function* () {
    yield* lookup.prepare();
    if (!surface) surface = yield* streetWeatherSurfaceInSteps(city);
  })();
  // A page busy drawing still gets a step every 100 ms; each runs a few milliseconds (a room of a floor). A step that
  // waits (for floors a worker plans) resumes once they are in. Hurried (a first frame waits), a step runs in every
  // task the page leaves free.
  const waitIdle = { timeout: 100 }, SLICE = 10, idling = "requestIdleCallback" in globalThis;
  let idle: number | undefined, timer: ReturnType<typeof setTimeout> | undefined, stopped = false, prepared = false, hurry = false;
  const onPrepared: (() => void)[] = [];
  const schedule = (): void => {
    if (stopped) return;
    if (hurry) timer = setTimeout(() => { timer = undefined; prepare(); });
    else idle = requestIdleCallback(prepare, waitIdle);
  };
  // Each callback runs steps while the next, taken to last as long as the one before, still fits in the idle time
  // left and in SLICE ms.
  const prepare = (deadline?: IdleDeadline): void => {
    idle = undefined;
    const started = performance.now();
    let last = 0, now = started;
    do {
      const next = preparing.next(), before = now;
      if (stopped) return;
      if (next.done) {
        prepared = true;
        for (const done of onPrepared.splice(0)) done();
        return;
      }
      if (next.value) {
        void next.value.then(schedule);
        return;
      }
      now = performance.now();
      last = now - before;
    } while (now - started + last < Math.min(SLICE, deadline ? deadline.timeRemaining() : SLICE));
    schedule();
  };
  if (idling) schedule();
  const router = city.streetRouter || createStreetRouter(city), people = new Map(project.people.map(p => [p.id, p]));
  const locations = new Map<string, Map<string | undefined, Anchor>>(), stationary = new Map<string, { place: string | undefined; phase: HousePhase; pose: StreetPose }>();
  const byId = new Map<string, StreetPose>(), vehiclePoses = new Map<string, TrafficPose>(), seats = new WeakMap<CityMesh, Set<string>>();
  const walkGait = createWalkGaitTracker();
  const sentimentTracker = createSentimentTracker();
  let cachedSentimentFrame: unknown = null;
  let cachedSentiments: Readonly<Record<string, LiveAgentSentiment>> | undefined;
  const scale = city.residentScale ?? 1;
  const architecture = city.dressedAs ?? sceneArchitecture(project);
  const streetLamps = streetLampPools(city);
  const walkers = createStreetWalkers(city, project);
  const cohortDoor: CohortDoor = (placeId) => {
    if (!placeId) return undefined;
    const building = city.places.get(placeId)?.building ?? city.buildings.get(placeId);
    return building ? { siteId: building.id, at: building.entrance } : undefined;
  };
  let weather: ReturnType<typeof createCityWeather> | undefined;
  // The streams handed to the painter, rewritten in place each frame.
  const air: Partial<WeatherStreams> & { lamps?: LampStream | undefined } = {};
  const clear = (): void => { air.clouds = air.rain = air.ground = air.sky = undefined; };
  // The fleet asks only where a site is and whether the driver has left the stage.
  const fleet = streetFleet(router, (place, actor) => {
    const { siteId, offstage } = locate(place, actor);
    return { ...(siteId !== undefined && { siteId }), offstage: !!offstage };
  }, scale);
  const residents: Parameters<typeof fleet.poses>[1] = new Map();
  let trains: TrafficInstance[] = [];
  let poses: StreetPose[] = [], outside: StreetPose[] = [], visibleWalkers: StreetPose[] = [], vehicleTraffic: TrafficPose[] = [];
  let recordedCohortMoving = 0, missing = "", paths: CityMesh | null = null, bedtime = false, currentPhase: HousePhase = "day";
  let liftBodies = new Map<string, ServiceBody>();
  let recordedPlaces: RecordedPlaces | undefined;
  function locate(key: string | undefined, id: string): Anchor {
    const hub = key ? city.transit?.hubs?.get(key) : undefined;
    if (hub) return { at: hub.at, heading: 0 };
    let byPlace = locations.get(id);
    if (!byPlace) locations.set(id, byPlace = new Map());
    let anchor = byPlace.get(key);
    if (!anchor) byPlace.set(key, anchor = lookup(key, id));
    return anchor;
  }
  return {
    whenPrepared() {
      if (prepared || !idling || !city.mapSkip) return null;
      if (!hurry) {
        hurry = true;
        if (idle !== undefined) {
          cancelIdleCallback(idle);
          schedule();
        }
      }
      return new Promise<void>((done) => onPrepared.push(done));
    },
    set(frame) {
      layer.set(frame);
      const bodies = (layer.frame?.vehicles || []).filter(isVehicle);
      const cars = fleet.prepare(bodies.filter(isCar));
      const vehicles = new Map<string, ServiceBody>(), managed = city.transit?.managed || new Set<string>();
      liftBodies = new Map<string, ServiceBody>();
      for (const body of bodies) {
        const { service, at } = body;
        if (!service || body.offstage || at?.length !== 4) continue;
        if (body.mode === "lift" || parseLiftService(service)) {
          liftBodies.set(body.id, { ...body, service, at });
          continue;
        }
        if (!publicMode(body.mode)) continue;
        if (city.transit?.explicit && !city.transit.modes.has(body.mode)) continue;
        vehicles.set(body.id, { ...body, service, at });
      }
      const agents = layer.frame?.agents || [], queue = layer.frame?.physicalWalk ? new Map<string, number>() : waitingRiders(agents.map(waitingAgent), city.transit);
      if (queue.size) recordedPlaces ??= crowdPlaces(project, router);
      const minute = layer.motion?.minute;
      const tick = layer.motion?.tick;
      currentPhase = housePhase(minute);
      bedtime = currentPhase === "sleep";
      recordedCohortMoving = 0;
      poses = agents.map(agent => {
        const cohort = agent.id.includes(".");
        if (cohort && agent.moving) recordedCohortMoving++;
        const previous = cohort ? undefined : stationary.get(agent.id);
        if (!agent.moving && !agent.offstage && previous?.place === agent.place && previous?.phase === currentPhase && previous) {
          walkGait.sample(agent.id, previous.pose, tick);
          return previous.pose;
        }
        const legacy = typeof agent.vehicleId === "string" ? cars.get(agent.vehicleId) : undefined;
        const aboard = typeof agent.vehicleId === "string" ? (vehicles.get(agent.vehicleId) ?? liftBodies.get(agent.vehicleId)) : undefined;
        const queued = queue.get(agent.id);
        const rider = aboard ? { ...agent, vehicleAt: aboard.at, vehicleMode: aboard.mode } : queued !== undefined ? { ...agent, queueIndex: queued }
          : legacy?.origin ? { ...agent, fromParking: legacy.fromParking, toParking: legacy.toParking } : agent;
        const physical = agent.service ? city.transit?.physicalStops.get(agent.service) : undefined;
        const stopPoses = agent.service ? city.transit?.stopPoses?.get(agent.service) : undefined;
        let pose = streetPose(rider, locate, router, cohort ? undefined : people.get(agent.id), scale, physical, recordedPlaces, cohortDoor, stopPoses);
        if (pose.mode === "walk" && !pose.offstage) pose.footFlow = footFlowState(agent);
        if (!cohort && !agent.moving && !agent.offstage) {
          const household = pose["household"];
          const spot = typeof household === "string" ? lookup.houseSpot(household, agent.id, minute) : undefined;
          if (spot) pose = { ...pose, at: spot.at, heading: spot.heading, scale: spot.scale, inside: spot.inside, seated: false, posture: spot.posture };
          stationary.set(agent.id, { place: agent.place, phase: currentPhase, pose });
        }
        const step = walkGait.sample(agent.id, pose, tick);
        if (pose.mode === "walk" && !pose.offstage && pose.moving && pose["surface"] !== "lift") pose = { ...pose, step };
        return pose;
      });
      byId.clear();
      residents.clear();
      for (const pose of poses) {
        byId.set(pose.id, pose);
        if (!pose.id.includes(".") && pose.at && pose.heading !== undefined)
          residents.set(pose.id, { at: pose.at, heading: pose.heading, ...(typeof pose.parkingPlace === "string" && { parkingPlace: pose.parkingPlace }),
            ...(pose.mode !== undefined && { mode: pose.mode }) });
      }
      walkGait.prune(byId);
      outside = poses.filter(p => !p.offstage && !p.inside);
      const nativeRail = [...vehicles.values()].some(body => body.mode !== "bus");
      const visible = outside.filter(p => !p["onboard"] && !(typeof p.vehicleId === "string" && cars.has(p.vehicleId) && (p.mode === "drive" || p.mode === "cart" || p.mode === "cycle")) &&
        !(publicMode(p.mode) && (city.transit?.explicit || managed.has(p.mode) || (p.mode === "rail" && nativeRail))));
      visibleWalkers = visible.filter(p => !p.mode || p.mode === "walk");
      const visibleRides = visible.filter(p => p.mode && p.mode !== "walk");
      const serviceBodies = Array.from(vehicles.values(), (body): TrafficPose => {
        const stops = city.transit?.names.get(body.service);
        const meta = city.transit?.lines?.get(body.service);
        return { ...body, vehicleId: body.id, stopName: body.stop === undefined ? undefined : stops?.get(body.stop),
          nextStopName: body.nextStop === undefined ? undefined : stops?.get(body.nextStop),
          ...(meta?.vehicleModel ? { vehicleModel: meta.vehicleModel } : {}),
          ...(meta?.underground || (body.at[1] ?? GROUND_Y) < GROUND_Y - 0.5 ? { underground: true } : {}),
          at: body.at.slice(0, 3), heading: body.at[3], scale };
      });
      const ambient = !nativeRail && city.transit?.odometer !== false ? streetServices(router, layer.frame?.trafficDistance, scale) : [];
      // Scenery trains keep their tracks' timetables by the clock alone.
      const scenery = sceneryTraffic(city.scenery ?? [], layer.frame?.renderTick ?? 0, city.trainSets, scale);
      trains = scenery.cars;
      vehicleTraffic = [...visibleRides, ...fleet.poses(cars, residents), ...serviceBodies, ...ambient, ...scenery.poses];
      vehiclePoses.clear();
      for (const item of vehicleTraffic) if (typeof item.vehicleId === "string" && (item.driver || item.service) && !item.underground) vehiclePoses.set(item.vehicleId, item);
      const gap = poses.find(p => p["unrouted"]);
      missing = gap ? "No mapped " + gap.mode + " route from " + gap["from"] + " to " + gap["to"] : "";
    },
    agentPose(id) {
      const p = byId.get(id);
      if (!p) return undefined;
      const vehicleId = typeof p.vehicleId === "string" ? p.vehicleId : undefined;
      const vehicle = vehicleId ? vehiclePoses.get(vehicleId) : undefined;
      const riding = !!p["onboard"] || (!!vehicleId && !p.parkingPlace && (p.mode === "drive" || p.mode === "cart" || p.mode === "cycle"));
      if (riding && vehicle?.at) return { ...p, at: [...vehicle.at], heading: vehicle.heading, offstage: false };
      return p;
    },
    get vehicles() { return vehiclePoses; },
    trackingPose(entry) {
      if (entry.type === "vehicle") return entry.vehicleId === undefined ? undefined : vehiclePoses.get(entry.vehicleId);
      return layer.frame ? this.agentPose(entry.id) : locate(undefined, entry.id);
    },
    get warning() { return missing; },
    get bedtime() { return bedtime; },
    get housePhase() { return currentPhase; },
    get lighting() { return layer.lighting; },
    get motion() { return layer.motion; },
    get vitals() { return layer.frame?.vitals; },
    get frame() { return layer.frame; },
    get visibleWalkers() { return visibleWalkers; },
    get vehicleTraffic() { return vehicleTraffic; },
    get sentiments() {
      const f = layer.frame;
      if (f !== cachedSentimentFrame) {
        cachedSentimentFrame = f;
        cachedSentiments = deriveFrameSentiments(f, sentimentTracker);
      }
      return cachedSentiments;
    },
    atmosphere(camera) {
      const frame = layer.frame;
      // Before the first frame the lamps burn as the session will open.
      if (!frame) {
        const opening = streetLamps(layer.opening);
        if (!opening.count) return null;
        clear();
        air.lamps = opening;
        return air;
      }
      // A resident stands about 1.75 m tall, so the scene's resident scale gives metres per unit.
      if (frame.weather) weather ??= createCityWeather({ ...weatherSurface(), seed: project.id, unit: 1.75 / scale });
      const weathered = frame.weather && weather ? weather({ ...frame, sun: layer.lighting.sun }, camera) : null;
      const lamps = streetLamps(layer.lighting.sun ? { light: 1 - layer.lighting.glow } : frame.daylight);
      if (!weathered && !lamps.count) return null;
      air.clouds = weathered?.clouds; air.rain = weathered?.rain; air.ground = weathered?.ground; air.sky = weathered?.sky;
      air.lamps = lamps.count ? lamps : undefined;
      return air;
    },
    network(overlay, show) {
      let next = overlay;
      if (next && (next.amount ?? 0) > .5 && next.id) {
        const cabsHere = [...liftBodies.values()].filter(b => parseLiftService(b.service)?.building === next!.id && b.at.length >= 3);
        const riders = poses.filter(p => !p.offstage && p["surface"] === "lift" && insideOf(p).id === next!.id && p.at?.length === 3);
        if (cabsHere.length || riders.length) {
          const cabs = cityMesh();
          const building = city.buildings.get(next.id);
          const yaw = building?.frame?.yaw ?? 0;
          const seen: number[] = [];
          for (const cab of cabsHere) {
            seen.push(cab.at[1] ?? 0);
            liftCabSolids(cabs, [cab.at[0] ?? 0, cab.at[1] ?? 0, cab.at[2] ?? 0], scale, yaw);
          }
          for (const rider of riders) {
            const at = rider.at!;
            if (seen.some((y) => Math.abs(y - (at[1] ?? 0)) < 1.2)) continue;
            seen.push(at[1] ?? 0);
            liftCabSolids(cabs, [at[0] ?? 0, at[1] ?? 0, at[2] ?? 0], rider.scale ?? scale, yaw);
          }
          next = { ...next, layers: [...next.layers, { mesh: cabs, alpha: 1 }] };
        }
      }
      if (!show) return next;
      paths ??= walkwayMesh(router);
      const section: StreetCut = next || { id: "@walkways", first: 0, end: 0, layers: [] };
      return { ...section, layers: [...section.layers, { mesh: paths, alpha: 1 }] };
    },
    traffic(overlay, camera, selectedId) {
      const floor = overlay?.inside?.index;
      const interior = overlay && (overlay.amount ?? 0) > .5 ? poses.filter(p => !p.offstage && !atSeat(p) &&
        insideOf(p).id === overlay.id && (insideOf(p).floor === floor || p["surface"] === "lift")) : [];
      const prepared = walkers.prepare({
        camera,
        walkers: visibleWalkers,
        vehicles: vehicleTraffic,
        crowd: layer.frame?.crowd,
        recordedCohortMoving,
        renderTick: layer.frame?.renderTick ?? 0,
        overlay,
        selectedId,
      });
      const combined = prepared.robots.length || interior.length
        ? [...prepared.robots, ...vehicleTraffic, ...interior]
        : vehicleTraffic;
      return {
        items: trafficInstances(combined, architecture, city.vehicleModels).concat(trains),
        dots: prepared.dots,
        drawnWalkers: prepared.drawnWalkers + interior.length,
        drawnDots: prepared.drawnDots,
        drawnRobots: prepared.drawnRobots + interior.length,
      };
    },
    // An agent who left this floor must also disappear from its furnished seats.
    prepare(overlay) {
      if (!overlay) return;
      function absent(mesh: CityMesh, floor: number): Set<string> | undefined {
        if (!layer.frame || !mesh.figures.size) return;
        const previous = seats.get(mesh), hidden: string[] = [];
        for (const id of mesh.figures.keys()) {
          const pose = byId.get(id), inside = pose && insideOf(pose);
          if (pose && inside && (!atSeat(pose) || inside.id !== overlay?.id || inside.floor !== floor)) hidden.push(id);
        }
        if (previous && hidden.length === previous.size && hidden.every(id => previous.has(id))) return previous;
        const next = new Set(hidden);
        seats.set(mesh, next);
        return next;
      }
      for (const part of overlay.layers) if (part.floor !== undefined) {
        const hidden = absent(part.mesh, part.floor);
        if (hidden) part.hidden = hidden;
        else delete part.hidden;
        if (part.floor === overlay.inside?.index) {
          if (hidden) overlay.hidden = hidden;
          else delete overlay.hidden;
        }
      }
    },
    paint(overlay) {
      if (!layer.frame) return;
      const open = overlay ? smooth(0.35, 0.8, overlay.amount || 0) : 0;
      layer.paint({ worldAgents: outside.length +
          (open && overlay ? poses.filter(p => !atSeat(p) && insideOf(p).id === overlay.id && insideOf(p).floor === overlay.inside?.index).length : 0) }, []);
    },
    dispose() {
      stopped = true;
      if (idle !== undefined) cancelIdleCallback(idle);
      clearTimeout(timer);
      walkGait.reset();
      sentimentTracker.reset();
      cachedSentimentFrame = null;
      cachedSentiments = undefined;
      layer.dispose();
    },
  };
}
