import { nightStreetLife, venueStands } from "./night-street-life.ts";
import { emergencyTraffic, type SirenMix } from "./emergency-traffic.ts";
import { createSceneQueues } from "./street-scene-queues.ts";
import { HomeWalks, homeRequest, officeSeatSpot, officeTripRequest } from "./street-home-walk.ts";
import { linenView } from "./street-linen-view.ts";
import { streetPhones } from "./street-phones.ts";
import { streetLocator, housePhase, mindEntrance, mindVenueSpot, postSpot, behindStaffDoor, type HousePhase, type HomeActivity, createWalkGaitTracker, atSeat, visibleGroundBounds, applyFrontage, terraceCrowd, createCityWeather, type WeatherStreams, type Anchor, type ResolveSite, type UndergroundCutSpec, type SceneCamera, type CityLight } from "../../../shared/layout/index.ts";
import { footFlowState, liveLayer, type LiveLayer } from "../../../shared/view/index.ts";
import { CITY_UNIT, sceneArchitecture, type Society } from "@noopolis/model";
import { finishSteps, type WorkSteps, chosenLook, liveBodyLooks, smooth, createSentimentTracker, deriveFrameSentiments, type LiveAgentSentiment, type LiveAgentVitals, type NormalizedLiveFrame } from "../../../core/index.ts";
import { cityById } from "../layout/city-registry.ts";
import { cityDriveSide } from "../layout/city-traffic-config.ts";
import { cityMapFor } from "../layout/city-map-crop.ts";
import { hallBoards, hallOpen, heldBoards, lightHalls } from "./station-hall-light.ts";
import { onSurveyedStreet, prepareTransitCars, stationHallTrains, transitConsists } from "./street-transit-consists.ts";
import { cityMapLoaded } from "../layout/city-map-data.ts";
import { groundStreetPoses } from "./street-ground-poses.ts";
import { GROUND_Y, ROAD_Y } from "../layout/city-map-levels.ts";
import { roadTrafficSteps, buildSessionRoadTraffic, roadClock, type SessionTrafficInput, type ViewRoadTraffic } from "../layout/street-traffic-placement.ts";
import { ancientStreetTraffic } from "../three/ancient-street-traffic.ts";
import { parseLiftService } from "../layout/street-lift-service.ts";
import { crowdClock } from "../layout/street-walk-pace.ts";
import { createStreetRouter } from "../layout/street-paths.ts";
import { crowdWindowPoses, redWindowFigures, staffAtWindows } from "../layout/red-window-figures.ts";
import { streetPose, streetServices, walkwayMesh, type CohortDoor, type RecordedPlaces, type StreetPose } from "../three/street-movement.ts";
import { streetFleet } from "../layout/street-vehicles.ts";
import { streetLampPools, type LampStream } from "../layout/street-lights.ts";
import { waitingRiders } from "../layout/street-platform-crowd.ts";
import { stationWindow } from "./street-station-window.ts";
import { createPlatformSteps } from "./street-platform-flows.ts";
import { mergeStationPlatformWalkers } from "./street-platform-waiters.ts";
import { hauptbahnhofCrowdPoses } from "./berlin-hbf-crowd.ts";
import { clearOfOpenHall, hbfLampLit, hbfOpenAir, hbfUnderStreet } from "../three/berlin-hbf-platforms.ts";
import { libraryPeople, outfitFor, trafficInstances, trafficInstanceSteps, unitOfBodies, wearsLibrary, wearsRomans, zoomDetail, type TrafficInstance, type TrafficPose, streetWeatherSurface, streetWeatherSurfaceInSteps, type CityMesh } from "../../../shared/three/index.ts";
import { publicMode } from "../layout/street-transit-world.ts";
import { drawScale, type StreetScene } from "../layout/street-scene.ts";
import type { StreetCut } from "./street-playback-types.ts";
import { crowdPlaces } from "./street-crowd-places.ts";
import { sceneryStation, sceneryTraffic } from "./street-scenery-trains.ts";
import { boatsAndBirds } from "./street-birds.ts";
import { createStationDepartureBoards } from "../three/station-departure-board.ts";
import { createCityStationScreens } from "../three/station-screens-cities.ts";
import { appendLiftCabs, appendRollingChairs, countRecordedCohortWalkers, insideOf, isCar, isVehicle, streetSunContext, syncAbsentSeats, unroutedWarning, waitingAgent, withCarLook, type ServiceBody } from "./street-live-helpers.ts";
import type { DrawnTraffic, StreetWalkers } from "./street-walkers.ts";
import { catchUpPreparer, createIdlePreparer, deferred } from "./street-idle-prepare.ts";
import { createCafeServices } from "./street-cafe-service.ts";
import { isVisibleUndergroundVehicle, undergroundStationRiders } from "./street-underground-riders.ts";
import { streetApplause, type ApplauseNow } from "./street-applause.ts";
// What follows an agent or a vehicle: its pose, or an anchor when the live frame has not placed it.
export type TrackedPose = StreetPose | TrafficPose | Anchor;
export interface TrackEntry { type?: string | undefined; vehicleId?: string | undefined; id: string }
export type Atmosphere = (Partial<WeatherStreams> & { lamps?: LampStream | undefined }) | null;
export type { DrawnTraffic } from "./street-walkers.ts";
export interface StreetLive extends Pick<StreetWalkers, "prepareSquares"> {
  set(frame: unknown): Promise<void> | null;
  // Hasten floor preparation on real maps. Return null if ready or safe to prepare on the first frame.
  whenPrepared(): Promise<void> | null;
  agentPose(id: string): StreetPose | undefined;
  readonly vehicles: ReadonlyMap<string, TrafficPose>;
  trackingPose(entry: TrackEntry): TrackedPose | undefined;
  readonly warning: string; readonly bedtime: boolean;
  // The neighbourhood applause this frame, for an audio layer, and the scene figures it leaves out (street-applause.ts).
  readonly applause: ApplauseNow | undefined; readonly shut: ReadonlySet<string>;
  readonly housePhase: HousePhase; readonly lighting: CityLight; readonly motion: LiveLayer["motion"];
  readonly vitals: Readonly<Record<string, LiveAgentVitals>> | undefined;
  readonly sentiments: Readonly<Record<string, LiveAgentSentiment>> | undefined;
  readonly frame: NormalizedLiveFrame | null | undefined;
  readonly visibleWalkers: readonly StreetPose[]; readonly vehicleTraffic: readonly TrafficPose[];
  /** The vehicles the last frame drew, parked and road traffic included: a street camera keeps its eye out of them. */
  readonly drawnVehicles: readonly TrafficPose[];
  /** The sky's streams for this frame; `clearSky` leaves the clouds and the rain out (the city tour's shots). */
  atmosphere(camera: SceneCamera, clearSky?: boolean): Atmosphere;
  network(overlay: StreetCut | undefined, show: boolean | undefined): StreetCut | undefined;
  stationOccupancy(underground: UndergroundCutSpec, maxDepthMetres?: number): number;
  traffic(overlay: StreetCut | undefined, camera: SceneCamera, selectedId?: string | null, stationStands?: boolean, again?: () => void): DrawnTraffic; // stationStands: the station model is drawn, with floors for its people
  trafficSteps(pavementMs: number, ...args: Parameters<StreetLive["traffic"]>): WorkSteps<DrawnTraffic>;
  prepare(overlay: StreetCut | undefined, viewer?: string): void;
  paint(overlay: StreetCut | undefined): void; dispose(): void;
}
export { countRecordedCohortWalkers };
export function streetLive(canvas: HTMLCanvasElement, city: StreetScene, project: Society, resolve: ResolveSite, walkers: StreetWalkers, sirens?: SirenMix): StreetLive {
  const layer = liveLayer(canvas, project, streetSunContext(project, city.mapCity), !!city.mapCity), lookup = streetLocator(city, project, resolve, deferred);
  const guests = catchUpPreparer(() => lookup.catchUp()), phones = streetPhones(project), linen = linenView(project, lookup);
  let pendingGuests: Promise<void> | null = null, surface: ReturnType<typeof streetWeatherSurface> | undefined;
  const weatherSurface = (): ReturnType<typeof streetWeatherSurface> => surface ??= streetWeatherSurface(city);
  const architecture = city.dressedAs ?? sceneArchitecture(project);
  const canHaveRoadTraffic = Boolean(city.mapCity && architecture !== "roman" && project.behavior !== "behavior/historical-rome");
  const definition = city.mapCity ? cityById(city.mapCity).definition : undefined;
  const roadVehicles = withCarLook(definition?.traffic?.vehicles, project), looks = liveBodyLooks(project, undefined, city.mapCity);
  let lastSessionTraffic: unknown, roadView: ViewRoadTraffic | null = null;
  const syncRoadView = (traffic: unknown): void => {
    if (!canHaveRoadTraffic || !traffic || traffic === lastSessionTraffic) return;
    lastSessionTraffic = traffic;
    const input = traffic as SessionTrafficInput;
    roadView = buildSessionRoadTraffic(input);
    if (city.mapCity && cityMapLoaded(city.mapCity)) responses.prepare(cityMapFor(city.mapCity, city.mapArea), input);
  };
  const z = [0, 0, 0];
  const preparer = createIdlePreparer((function* () {
    yield* lookup.prepare();
    yield* walkers.prepareCrowd();
    if (city.transit?.lines) yield* prepareTransitCars(city.mapCity, city.transit.lines.values());
    if (!surface) surface = yield* streetWeatherSurfaceInSteps(city);
    if (canHaveRoadTraffic) {
      yield; trafficInstances([{ id: "w/c", mode: "drive", at: z }, { id: "w/cb", mode: "drive", waiting: true, at: z }], architecture, city.vehicleModels, roadVehicles);
      yield; trafficInstances([{ id: "w/v", mode: "van", at: z }, { id: "w/vb", mode: "van", waiting: true, at: z }], architecture, city.vehicleModels, roadVehicles);
      yield; trafficInstances([{ id: "w/t", mode: "taxi", at: z }, { id: "w/tb", mode: "taxi", waiting: true, at: z }], architecture, city.vehicleModels, roadVehicles);
      yield; trafficInstances([{ id: "w/sg", mode: "signal", vehicleModel: "signal-green", at: z }, { id: "w/sa", mode: "signal", vehicleModel: "signal-amber", at: z }, { id: "w/sr", mode: "signal", vehicleModel: "signal-red", at: z }], architecture, city.vehicleModels, roadVehicles);
    }
  })());
  const router = city.streetRouter || createStreetRouter(city), people = new Map(project.people.map(p => [p.id, p]));
  const locations = new Map<string, Map<string | undefined, Anchor>>(), stationary = new HomeWalks((id) => looks(id) === "robot" && !looks.character?.(id));
  const byId = new Map<string, StreetPose>(), vehiclePoses = new Map<string, TrafficPose>(), seats = new WeakMap<CityMesh, Set<string>>();
  // A home walk easing to or from a seat carries its own step and passing (walk-settle.ts); others take the tracker's.
  const walkGait = createWalkGaitTracker(), sentimentTracker = createSentimentTracker(), gaitOf = (id: string, pose: StreetPose, step: number) =>
    ({ step: pose.step ?? step, groundDistance: walkGait.distanceOf(id), passing: pose.passing ?? walkGait.passingOf(id) });
  let cachedSentimentFrame: unknown = null, cachedSentiments: Readonly<Record<string, LiveAgentSentiment>> | undefined;
  const scale = drawScale(city), street = city.residentScale ?? 1, roadMoment = roadClock();
  const responses = emergencyTraffic(project.id, scale, sirens);
  const driveSide = cityDriveSide(city.mapCity), streetLamps = streetLampPools(city), platformFlows = createPlatformSteps(city);
  const cohortDoor: CohortDoor = (placeId) => {
    if (!placeId) return undefined;
    const building = city.places.get(placeId)?.building ?? city.buildings.get(placeId);
    return building ? { siteId: building.id, at: building.entrance } : undefined;
  };
  let weather: ReturnType<typeof createCityWeather> | undefined;
  const air: Partial<WeatherStreams> & { lamps?: LampStream | undefined } = {};
  const clear = (): void => { air.clouds = air.rain = air.ground = air.sky = undefined; };
  const fleet = streetFleet(router, (place, actor) => {
    const { siteId, offstage } = locate(place, actor);
    return { ...(siteId !== undefined && { siteId }), offstage: !!offstage };
  }, scale);
  const residents: Parameters<typeof fleet.poses>[1] = new Map();
  let trains: TrafficInstance[] = [];
  let poses: StreetPose[] = [], outside: StreetPose[] = [], visibleWalkers: StreetPose[] = [], vehicleTraffic: TrafficPose[] = [];
  let drawnVehicles: readonly TrafficPose[] = [];
  const departureBoards = createStationDepartureBoards(city.mapCity, project), cityStationScreens = createCityStationScreens(city.mapCity, project), boards = heldBoards();
  let terraceTables: TrafficPose[] = [], cafeProps: StreetPose[] = [];
  const cafes = createCafeServices(project), applause = streetApplause(city, project, scale);
  let recordedCohortMoving = 0, missing = "", paths: CityMesh | null = null, bedtime = false, currentPhase: HousePhase = "day";
  let liftBodies = new Map<string, ServiceBody>();
  let recordedPlaces: RecordedPlaces | undefined;
  function locate(key: string | undefined, id: string): Anchor {
    const hub = key ? city.transit?.hubs?.get(key) : undefined;
    if (hub) return { at: hub.at, heading: 0 };
    let byPlace = locations.get(id);
    if (!byPlace) locations.set(id, byPlace = new Map());
    let anchor = byPlace.get(key);
    if (!anchor) {
      anchor = lookup(key, id);
      if (anchor.offstage && anchor.pending) pendingGuests = guests.ask();
      else byPlace.set(key, anchor);
    }
    return mindEntrance(id, key, anchor);
  }
  const visitors = project.dynamics && createSceneQueues(project.dynamics, locate, scale, canvas);
  return {
    prepareSquares: walkers.prepareSquares,
    whenPrepared() { return preparer.whenPrepared(Boolean(city.mapSkip)); },
    set(frame) {
      pendingGuests = null;
      layer.set(frame);
      if (!layer.frame) { lastSessionTraffic = undefined; roadView = null; responses.prepare(undefined, undefined); }
      else if (layer.frame.traffic) syncRoadView(layer.frame.traffic);
      const bodies = (layer.frame?.vehicles || []).filter(isVehicle);
      const cars = fleet.prepare(bodies.filter(isCar));
      const vehicles = new Map<string, ServiceBody>(), managed = city.transit?.managed || new Set<string>();
      liftBodies = new Map<string, ServiceBody>();
      for (const body of bodies) {
        const { service, at } = body;
        if (!service || body.offstage || at?.length !== 4) continue;
        if (body.mode === "lift" || parseLiftService(service)) { liftBodies.set(body.id, { ...body, service, at }); continue; }
        if (!publicMode(body.mode) || (city.transit?.explicit && !city.transit.modes.has(body.mode))) continue;
        vehicles.set(body.id, { ...body, service, at });
      }
      departureBoards.update(vehicles.values()); cityStationScreens.update(vehicles.values());
      const agents = layer.frame?.agents || [], queue = waitingRiders(agents.map(waitingAgent), city.transit);
      if (queue.size) recordedPlaces ??= crowdPlaces(project, router);
      const minute = layer.motion?.minute, tick = layer.motion?.tick;
      stationary.frame(tick, layer.frame?.playbackSecondsPerTick ?? layer.frame?.tickSeconds ?? 1, minute, layer.frame?.tickSeconds, !!layer.frame?.seeking);
      currentPhase = housePhase(minute); bedtime = currentPhase === "sleep";
      recordedCohortMoving = countRecordedCohortWalkers(agents);
      poses = agents.map(record => {
        const cohort = record.id.includes(".");
        const agent = cohort ? record : stationary.residentFrame(record, locate);
        const still = !cohort && !agent.moving && !agent.offstage;
        const anchor = still ? locate(agent.place, agent.id) : undefined;
        const home = anchor && !anchor.offstage ? anchor.household : undefined;
        const venueSpot = !home && still && agent.place ? mindVenueSpot(agent.id, agent.place) : undefined;
        const phase = home ? phones.note(agent.id, linen.routine.housePhase(home, minute, agent.id)) : (venueSpot ?? "day") as HomeActivity;
        const pending = anchor?.offstage && anchor.pending;
        const previous = still && !pending && stationary.cached(agent.id, agent.place, phase);
        if (previous) {
          const step = walkGait.sample(agent.id, previous, tick);
          return previous.moving ? { ...previous, ...gaitOf(agent.id, previous, step) } : previous;
        }
        const legacy = typeof agent.vehicleId === "string" ? cars.get(agent.vehicleId) : undefined;
        const aboard = typeof agent.vehicleId === "string" ? (vehicles.get(agent.vehicleId) ?? liftBodies.get(agent.vehicleId)) : undefined;
        const queued = queue.get(agent.id);
        const rider = aboard ? { ...agent, vehicleAt: aboard.at, vehicleMode: aboard.mode } : queued !== undefined ? { ...agent, queueIndex: queued }
          : legacy?.origin ? { ...agent, fromParking: legacy.fromParking, toParking: legacy.toParking } : agent;
        const physical = agent.service ? city.transit?.physicalStops.get(agent.service) : undefined;
        const stopPoses = agent.service ? city.transit?.stopPoses?.get(agent.service) : undefined;
        let pose = streetPose(rider, locate, router, cohort ? undefined : people.get(agent.id), scale, physical, recordedPlaces, cohortDoor, stopPoses, driveSide, roadView?.laneOffsetAt);
        if (pose.mode === "walk" && !pose.offstage) pose.footFlow = footFlowState(agent);
        if (anchor && !pending) {
          const spot = home && !agent.place?.includes("/") ? linen.routine.houseSpot(home, agent.id, minute)
            : venueSpot && agent.place ? postSpot(lookup.venueSpot(agent.place, agent.id, venueSpot) ?? officeSeatSpot(anchor, pose.scale ?? scale), agent.id, agent.place, anchor.door)
              : officeSeatSpot(anchor, pose.scale ?? scale);
          pose = stationary.arrive(agent.place, phase, pose, anchor, spot, home && minute !== undefined && tick !== undefined
            ? homeRequest(linen.routine, home, agent.id, agent.place, minute, tick, layer.frame?.tickSeconds ?? 60, layer.frame?.playbackSecondsPerTick ?? layer.frame?.tickSeconds ?? 1)
            : officeTripRequest(agent, locate, scale));
        }
        const step = walkGait.sample(agent.id, pose, tick);
        if (pose.mode === "walk" && !pose.offstage && pose.moving && pose["surface"] !== "lift") pose = { ...pose, ...gaitOf(agent.id, pose, step) };
        return pose;
      });
      for (const [i, pose] of poses.entries()) if (agents[i]?.place && behindStaffDoor(mindVenueSpot(pose.id, agents[i].place))) poses[i] = { ...pose, offstage: true };
      const clock = typeof minute === "number" ? minute : layer.frame?.daylight?.minute, now = typeof clock === "number" ? ((clock % 1440) + 1440) % 1440 : -1;
      const terrainMap = city.mapCity && cityMapLoaded(city.mapCity) ? cityMapFor(city.mapCity, city.mapArea) : undefined;
      const figures = terrainMap && (now >= 660 || (now >= 0 && now < 180)) ? redWindowFigures(terrainMap) : [];
      const claimed = new Set<string>();
      poses = staffAtWindows(applyFrontage(poses, agents, city.places, clock, layer.frame?.weather, false, figures, claimed), figures);
      poses.push(...crowdWindowPoses(figures, claimed, clock), ...applause.poses(clock, (layer.frame?.renderTick ?? 0) * (layer.frame?.tickSeconds ?? 60) / 60, poses));
      const terrace = terraceCrowd(city.places, clock, layer.frame?.weather, false);
      if (!layer.frame?.crowd?.detail) for (const person of terrace.people) poses.push({ id: person.id, at: [...person.at], heading: person.heading, mode: "walk", posture: person.posture ?? "standing", moving: false, offstage: false });
      terraceTables = terrace.tables.map((table) => ({ id: table.id, mode: "cart", vehicleModel: "table", parked: true, at: [...table.at], heading: table.heading, scale: 1 }));
      nightStreetLife(terrainMap, now, p => poses.push(p), terraceTables, city.buildings);
      cafeProps = cafes.frame(agents, poses, (layer.frame?.renderTick ?? tick ?? 0) * (layer.frame?.tickSeconds ?? 1), locate);
      byId.clear(); residents.clear();
      for (const pose of poses) {
        byId.set(pose.id, pose);
        if (!pose.id.includes(".") && pose.at && pose.heading !== undefined) residents.set(pose.id, { at: pose.at, heading: pose.heading, ...(typeof pose.parkingPlace === "string" && { parkingPlace: pose.parkingPlace }), ...(pose.mode !== undefined && { mode: pose.mode }) });
      }
      walkGait.prune(byId);
      if (terrainMap) groundStreetPoses(poses, terrainMap);
      outside = poses.filter(p => !p.offstage && !p.inside);
      const nativeRail = [...vehicles.values()].some(body => body.mode !== "bus");
      const visible = outside.filter(p => !p["onboard"] && !(typeof p.vehicleId === "string" && cars.has(p.vehicleId) && (p.mode === "drive" || p.mode === "cart" || p.mode === "cycle")) &&
        !(publicMode(p.mode) && (city.transit?.explicit || managed.has(p.mode) || (p.mode === "rail" && nativeRail))));
      visibleWalkers = visible.filter(p => !p.mode || p.mode === "walk");
      const visibleRides = visible.filter(p => p.mode && p.mode !== "walk");
      const serviceBodies = Array.from(vehicles.values())
        .filter((body) => !(body.stop !== undefined && city.transit?.edgeStops?.get(body.service)?.has(body.stop)))
        .map((body): TrafficPose => {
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
      const scenery = sceneryTraffic(city.scenery ?? [], layer.frame?.renderTick ?? 0, city.trainSets, scale, sceneryStation(city));
      trains = scenery.cars;
      vehicleTraffic = [...visibleRides, ...fleet.poses(cars, residents), ...serviceBodies, ...ambient, ...scenery.poses];
      vehiclePoses.clear();
      for (const item of vehicleTraffic) if (typeof item.vehicleId === "string" && (item.driver || item.service) && !item.underground) vehiclePoses.set(item.vehicleId, onSurveyedStreet(item, city.mapCity));
      const gap = poses.find(p => p["unrouted"]);
      missing = gap ? unroutedWarning(city, gap) : "";
      return pendingGuests;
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
    get drawnVehicles() { return drawnVehicles; },
    trackingPose(entry) {
      if (entry.type === "vehicle") return entry.vehicleId === undefined ? undefined : vehiclePoses.get(entry.vehicleId);
      return layer.frame ? this.agentPose(entry.id) : locate(undefined, entry.id);
    },
    get warning() { return missing; },
    get bedtime() { return bedtime; },
    get applause() { return applause.now; }, get shut() { return applause.shut; },
    get housePhase() { return currentPhase; },
    get lighting() { return layer.lighting; }, get motion() { return phones.motion(layer.motion); },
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
    atmosphere(camera, clearSky = false) {
      const frame = layer.frame;
      // Before the first frame the lamps burn as the session will open.
      if (!frame) {
        const opening = streetLamps(layer.opening);
        if (!opening.count) return null;
        clear();
        air.lamps = opening;
        return air;
      }
      // A street metre is the scene's resident scale over the 1.75 m a robot unit spans. An empty project
      // holds its clouds until its first group, so its first step reads clearly over the city.
      if (frame.weather && (definition?.riverHaze || project.teams.some(team => team.id !== project.rootGroupId)))
        weather ??= createCityWeather({ ...weatherSurface(), seed: project.id, keep: project.id, unit: 1.75 / street, riverHaze: !!definition?.riverHaze });
      const weathered = frame.weather && weather ? weather({ ...frame, sun: layer.lighting.sun }, camera) : null;
      const lamps = streetLamps(layer.lighting.sun ? { light: 1 - layer.lighting.glow } : frame.daylight);
      if (!weathered && !lamps.count) return null;
      air.clouds = weathered?.clouds; air.rain = weathered?.rain; air.ground = weathered?.ground; air.sky = weathered?.sky;
      if (clearSky) clear();
      air.lamps = lamps.count ? lamps : undefined;
      return air;
    },
    network(overlay, show) {
      const next = appendRollingChairs(appendLiftCabs(overlay, liftBodies, poses, city, scale), layer.frame, byId);
      if (!show) return next;
      paths ??= walkwayMesh(router);
      const section: StreetCut = next || { id: "@walkways", first: 0, end: 0, layers: [] };
      return { ...section, layers: [...section.layers, { mesh: paths, alpha: 1 }] };
    },
    stationOccupancy(underground, maxDepthMetres) {
      return undergroundStationRiders(underground, poses, vehicleTraffic, scale, layer.frame?.renderTick ?? 0, maxDepthMetres).length;
    },
    traffic(...args) { return finishSteps(this.trafficSteps(Infinity, ...args)); },
    *trafficSteps(pavementMs, overlay, camera, selectedId, stationStands = true, again = () => {}) {
      const frame = layer.frame, walkersNow = visibleWalkers;
      const floor = overlay?.inside?.index, openUnderground = overlay && (overlay.amount ?? 0) > .35 ? overlay.underground : undefined;
      const maxDepthMetres = openUnderground && overlay?.inside?.base !== undefined
        ? (openUnderground.surfaceY - overlay.inside.base) * CITY_UNIT + 0.8 : undefined;
      const interior = overlay && (overlay.amount ?? 0) > .5 ? poses.filter(p => !p.offstage && !atSeat(p) &&
        insideOf(p).id === overlay.id && (insideOf(p).floor === floor || p["surface"] === "lift")) : [];
      linen.open(overlay, camera, frame, interior);
      visitors?.(interior, frame, (overlay?.amount ?? 0) > .5 ? overlay?.id : undefined, floor);
      const props = interior.length ? cafeProps.filter(p => insideOf(p).id === overlay?.id && insideOf(p).floor === floor) : [];
      const renderTick = frame?.renderTick ?? 0, tickSec = frame?.tickSeconds ?? 5, road = frame && roadMoment(frame);
      if (frame?.traffic) syncRoadView(frame.traffic);
      const people = wearsLibrary(city.mapCity, canvas, camera) ? { unit: unitOfBodies(scale), romans: wearsRomans(city.mapCity) } : undefined, held = people && libraryPeople(canvas, people.romans);
      const library = held && { ...people, of: held, wears: (id: string) => looks(id) === "person" && !looks.character?.(id), dress: held.dress && ((id: string, child?: boolean) => held.dress!(id, outfitFor(looks, id), looks.profile?.(id)?.presents, child)) };
      const roadBodies = roadView && road && frame
        ? yield* roadTrafficSteps(roadView, vehicleTraffic, {
          crowdAt: frame.crowd?.at,
          parkedAt: frame.parkedAt,
          flowsByProfile: frame.flows?.byProfile ?? frame.crowd?.byProfile,
          seed: project.id, cycleClock: crowdClock(renderTick, frame.tickSeconds), residentScale: street, library: !!library, ...road,
        }, visibleGroundBounds(camera, ROAD_Y, 16), road.tick, scale, architecture)
        : vehicleTraffic;
      const map = city.mapCity && cityMapLoaded(city.mapCity) ? cityMapFor(city.mapCity, city.mapArea) : undefined;
      yield;
      const baseVehicles = stationHallTrains(responses(roadBodies, canHaveRoadTraffic ? map : undefined, frame), map);
      const stationRiders = openUnderground ? undergroundStationRiders(openUnderground, poses, vehicleTraffic, scale, renderTick, maxDepthMetres) : [];
      const frameVehicles = openUnderground
        ? baseVehicles.map(v => isVisibleUndergroundVehicle(v, openUnderground, maxDepthMetres) ? { ...v, underground: false } : v)
        : baseVehicles;
      const near = overlay ? undefined : stationWindow(camera), exchange = yield* platformFlows(walkersNow, frameVehicles, renderTick, Math.min(5, tickSec), near);
      drawnVehicles = exchange.vehicles;
      yield;
      const waiting = mergeStationPlatformWalkers(city.mapCity, map, frame?.crowd?.at, departureBoards.circuits(tickSec), departureBoards.vehicles(), exchange.walkers, renderTick, tickSec, scale, hallOpen(map, camera), near)
        .concat(hauptbahnhofCrowdPoses(city.mapCity, map, overlay?.id, floor, renderTick, tickSec, scale, undefined, stationStands, near));
      const hidden = stationStands ? hbfUnderStreet(map, overlay?.id, floor) : undefined, minute = layer.motion?.minute ?? frame?.daylight?.minute, stands = venueStands(map, minute, camera, overlay, city.buildings, again, canvas);
      yield;
      const prepared = yield* walkers.prepareSteps({
        camera, hidden, minute, walkers: stands.poses.length ? [...waiting, ...stands.poses] : waiting,
        vehicles: terraceTables.length ? [...exchange.vehicles, ...terraceTables] : exchange.vehicles,
        crowd: frame?.crowd, walkLinks: frame?.walkLinks, cycleLinks: frame?.cycleLinks,
        recordedCohortMoving, progress: 1 + renderTick - (frame?.tick ?? renderTick), tickSeconds: frame?.tickSeconds,
        renderTick: crowdClock(renderTick, frame?.tickSeconds), overlay, selectedId, library, looks,
      }, pavementMs);
      yield;
      const combined = prepared.robots.length || interior.length || stationRiders.length
        ? [...prepared.robots, ...clearOfOpenHall(prepared.vehicles, hidden), ...interior, ...props, ...stationRiders]
        : clearOfOpenHall(prepared.vehicles, hidden);
      const transit = transitConsists(ancientStreetTraffic(combined, map), city.mapCity, map, renderTick, looks);
      yield;
      const extraCount = interior.length + stationRiders.length, lampLit = (cars: readonly TrafficInstance[]) => hbfLampLit(map, clearOfOpenHall(cars, hidden), layer.lighting.glow);
      return {
        items: lightHalls((yield* trafficInstanceSteps(pavementMs, transit.rest, architecture, city.vehicleModels, roadVehicles, looks)).concat(lampLit(transit.cars)), map, layer.lighting.glow).concat(lampLit(trains),
          boards(!chosenLook() && !overlay && zoomDetail(canvas, camera) === 0, renderTick, `${overlay?.id}/${floor}`, () => lightHalls(departureBoards.instances(map, renderTick, tickSec), map, layer.lighting.glow).concat(hallBoards(cityStationScreens.instances(map, city.scenery ?? [], renderTick, layer, overlay?.id === "hauptbahnhof" ? floor : undefined), map, camera))),
          boatsAndBirds(hbfOpenAir(map, overlay?.id, floor), renderTick * (frame?.tickSeconds ?? 1), camera, prepared.robots), applause.instances((props) => trafficInstances(props, architecture, city.vehicleModels, roadVehicles, looks), overlay, camera)),
        crowd: stands.items, dots: prepared.dots, ...(people && { people: { ...people, far: prepared.far ?? [] } }), drawnWalkers: prepared.drawnWalkers + extraCount, coming: prepared.coming, drawnDots: prepared.drawnDots, drawnRobots: prepared.drawnRobots + extraCount,
      };
    },
    // An agent who left this floor must also disappear from its furnished seats.
    prepare(overlay, viewer) { syncAbsentSeats(overlay, layer.frame, byId, seats, viewer); },
    paint(overlay) {
      if (!layer.frame) return;
      const open = overlay ? smooth(0.35, 0.8, overlay.amount || 0) : 0;
      layer.paint({ worldAgents: outside.length +
          (open && overlay ? poses.filter(p => !atSeat(p) && insideOf(p).id === overlay.id && insideOf(p).floor === overlay.inside?.index).length : 0) }, []);
    },
    dispose() {
      sirens?.(0, []); preparer.dispose(); guests.dispose(); walkGait.reset(); sentimentTracker.reset();
      cachedSentimentFrame = null; cachedSentiments = undefined; layer.dispose();
    },
  };
}
