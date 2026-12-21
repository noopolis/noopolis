import { liveNoise, mix } from "../../../core/index.ts";
import { agentPose, robotSeatHeight, tripIndoorFractions, busFootPose, observedFoot } from "../../../shared/layout/index.ts";
import type { LiveAgent } from "../../../core/index.ts";
import type { BedMotion, SitMotion, PlacePose, FootQueue, Location, Located } from "../../../shared/layout/index.ts";
import { cityMesh } from "../../../shared/three/index.ts";
import type { CityMesh } from "../../../shared/three/index.ts";
import { parseLiftService, parseLiftStopFloor } from "../layout/street-lift-service.ts";
import type { Point3 } from "../layout/street-path-types.ts";
import type { StreetRoute, TransitRequest, TransitSeat, TransitVisit } from "../layout/street-router-types.ts";
import { ageGroup, bodyScaleOf } from "@noopolis/model";
import { waitingStance } from "./street-waiting-stance.ts";

// A live agent on a trip, with the fields the street frame adds to it.
export type StreetAgent = LiveAgent & { vehicleMode?: string | undefined; vehicleAt?: number[] | undefined; queueIndex?: number | undefined };
// Where a place puts an agent: its point, the door and indoor router of its building, and the street site.
export type StreetPlace = PlacePose & Location & { interiorScale?: number | undefined };
export type StreetLocate = Located;
// A locator answers with an anchor; a street scene's anchors all carry the fields the walk reads.
const spot = (locate: StreetLocate, key: string | undefined, id: string): StreetPlace => locate(key, id) as StreetPlace;
// The reserved standing place of a rider at a stop, when the world file records one.
export type RecordedPlaces = (mode: string, stop: TransitVisit, actor: string) => TransitSeat | null | undefined;
// Fast outdoor site lookup for cohort members so coarse crowd posing never plans building interiors.
export type CohortDoor = (placeId: string | undefined) => { siteId: string; at: Point3 } | undefined;

// One agent's pose for a frame. The fields a renderer reads are named; a pose may carry more.
// The pose before an agent's id and trip flags are added.
export type Step = Partial<PoseFields>;
export interface PoseFields {
  bed?: BedMotion | undefined;
  sit?: SitMotion | undefined;
  id?: string;
  at?: number[] | undefined;
  mode?: string | undefined;
  heading?: number | undefined;
  stride?: number | undefined;
  scale?: number | undefined;
  moving?: boolean | undefined;
  offstage?: boolean | undefined;
  child?: boolean | undefined;
  group?: string | undefined;
  guide?: boolean | undefined;
  groupSize?: number | undefined;
  rideId?: string | undefined;
  vehicleId?: unknown;
  parkingPlace?: unknown;
  inside?: unknown;
}
export interface StreetPose extends PoseFields {
  id: string;
  [detail: string]: unknown;
}

// observedFoot keeps its step's other fields only when it is handed the whole step; this keeps them for any step.
function observe<T extends object>(step: T, at: number[], spread = 0) {
  const [x = 0, y = 0, z = 0, heading = 0] = at;
  const foot = observedFoot({ at: [0, 0, 0], heading: 0, stride: 0 }, [x, y, z, heading], spread);
  return { ...step, mode: foot.mode, at: foot.at, heading: foot.heading };
}

function liftPassenger(agent: StreetAgent, a: StreetPlace, b: StreetPlace, child: boolean, scale: number): StreetPose {
  const base = { id: agent.id, moving: true, child, scale, stage: agent.stage };
  const lift = parseLiftService(agent.service);
  const boardFloor = parseLiftStopFloor(agent.board) ?? 0;
  const alightFloor = parseLiftStopFloor(agent.alight) ?? boardFloor;
  if (agent.stage === "riding") {
    const at = agent.vehicleAt;
    if (!at) return { ...base, offstage: true };
    return {
      ...base, mode: "walk", surface: "lift", at: at.slice(0, 3), heading: at[3] ?? 0, stride: 0,
      ...(lift && { inside: { id: lift.building, floor: Math.max(boardFloor, alightFloor) } }),
      vehicleId: agent.vehicleId,
    };
  }
  if (agent.stage === "waiting" && agent.at) {
    return {
      ...base, mode: "walk", surface: "lift-lobby", at: agent.at.slice(0, 3), heading: agent.at[3] ?? 0,
      stride: 0, moving: false, ...(lift && { inside: { id: lift.building, floor: boardFloor } }),
    };
  }
  if (agent.at) {
    const sameBuilding = a.inside && a.inside.id === b.inside?.id;
    const inside = sameBuilding
      ? a.indoor?.(a, b).observed?.(agent.at, scale, true)
      : a.indoor?.(a).observed?.(agent.at, scale, false) || b.indoor?.(undefined, b).observed?.(agent.at, scale, false);
    if (inside) return { ...base, ...inside };
    return observe({ ...base, stride: (agent.stageProgress ?? 0) * 10 }, agent.at);
  }
  return { ...base, offstage: true };
}

function transitPassenger(agent: StreetAgent, a: StreetPlace, b: StreetPlace, router: StreetRoute, child: boolean, scale: number,
  stops?: Map<string, string>, recordedPlaces?: RecordedPlaces, stopPoses?: Map<string, Point3>): StreetPose {
  const base = { id: agent.id, moving: true, child, scale, stage: agent.stage };
  const mode = agent.vehicleMode || String(agent.mode || "bus").toLowerCase();
  if (mode === "lift" || parseLiftService(agent.service)) return liftPassenger(agent, a, b, child, scale);
  if (agent.stage === "riding") {
    const at = agent.vehicleAt;
    return { ...base, mode, onboard: true, vehicleId: agent.vehicleId, rideId: typeof agent.vehicleId === "string" ? agent.vehicleId : undefined,
      ...(at ? { at: at.slice(0, 3), heading: at[3] } : { offstage: true }) };
  }
  const requested: TransitRequest = { line: agent.service, board: agent.board, alight: agent.alight };
  const board = agent.board !== undefined ? stops?.get(agent.board) : undefined;
  const alight = agent.alight !== undefined ? stops?.get(agent.alight) : undefined;
  const trip = router.transitJourney(mode, a.siteId, b.siteId, requested) ||
    (board !== undefined && alight !== undefined &&
      router.transitJourney(mode, a.siteId, b.siteId, { ...requested, board, alight }));
  if (!trip) {
    if (agent.stage === "waiting") {
      const stopAt = (agent.board !== undefined ? stopPoses?.get(agent.board) : undefined) ?? agent.at?.slice(0, 3) ?? a.at;
      if (stopAt) {
        return { ...base, mode: "walk", at: stopAt, heading: agent.at?.[3] ?? 0,
          surface: mode === "bus" ? "bus-stop" : "platform", stride: 0 };
      }
    }
    return agent.at ? observe(base, agent.at) : { ...base, offstage: true, unrouted: true, from: agent.from, to: agent.to, mode };
  }
  const slot = agent.stage === "egress" || agent.physicalWalk ? null :
    recordedPlaces?.(mode, trip.board, agent.id) || router.transitQueue(mode, trip.board, agent.queueIndex);
  if (agent.stage === "waiting") {
    const { walk, ride } = trip.board;
    const platformAt = agent.board !== undefined ? stopPoses?.get(agent.board) : undefined;
    const at = (agent.physicalWalk && agent.at?.slice(0, 3)) || slot?.at || platformAt || walk;
    const heading = Math.atan2(ride[2] - walk[2], ride[0] - walk[0]);
    // A rider the frame placed stands where it says, the queue's first by the stop's sign; the rest stand in their own way.
    const stance = agent.physicalWalk || !slot?.distance ? { at, heading } : waitingStance(agent.id, at, heading, scale);
    return { ...base, mode: "walk", ...stance, surface: mode === "bus" ? "bus-stop" : "platform", stride: 0 };
  }
  const leaving = agent.stage === "access";
  const place = leaving ? a : b;
  const progress = agent.stageProgress ?? 0;
  if (agent.physicalWalk && agent.at) {
    const inside = place.indoor?.(leaving ? place : undefined, leaving ? undefined : place).observed?.(agent.at, scale, false);
    if (inside) return { ...base, ...inside };
    return observe({ ...base, stride: progress * (leaving ? trip.access.length : trip.egress.length) }, agent.at);
  }
  const queue: FootQueue | null = slot?.path ? { distance: slot.distance, path: slot.path } : null;
  const pose = busFootPose(leaving ? a : b, leaving ? trip.access : trip.egress, leaving, progress, scale, queue, observedPose(agent.at));
  return { ...base, ...pose };
}

// A four-number pose [x, y, z, heading], when the frame observed the body.
function observedPose(at: number[] | undefined): [number, number, number, number] | undefined {
  if (!at) return undefined;
  const [x = 0, y = 0, z = 0, heading = 0] = at;
  return [x, y, z, heading];
}

const ROAD_MODES = new Set(["car", "drive", "van", "taxi"]);
export type LaneOffsetLookup = (x: number, z: number, heading: number, fallbackScale: number) => number;

function roadVehiclePose(agent: StreetAgent, scale: number, driveSide: "left" | "right", laneOffsetAt?: LaneOffsetLookup): StreetPose | null {
  const mode = agent.mode;
  if (!mode || !ROAD_MODES.has(mode) || !agent.at || agent.at.length < 3 || agent.service || agent.vehicleId) return null;
  const [x = 0, y = 0, z = 0, heading = 0] = agent.at;
  const side = driveSide === "left" ? -1 : 1;
  const unsignedOff = laneOffsetAt ? laneOffsetAt(x, z, heading, scale) : 0.56 * scale;
  const offset = unsignedOff * side;
  const waiting = agent.navigation === "waiting" || agent.navigation === "crowded" || agent.navigation === "full";
  return {
    id: agent.id,
    vehicleId: agent.id,
    driver: agent.id,
    mode,
    at: [x - Math.sin(heading) * offset, y, z + Math.cos(heading) * offset],
    heading,
    scale,
    moving: agent.navigation !== "waiting",
    waiting,
    ...(agent.navigation !== undefined && { navigation: agent.navigation }),
    ...(agent.from !== undefined && { from: agent.from }),
    ...(agent.to !== undefined && { to: agent.to }),
  };
}

function cohortPose(agent: StreetAgent, router: StreetRoute, scale: number, door: CohortDoor | undefined,
  stops?: Map<string, string>, recordedPlaces?: RecordedPlaces, stopPoses?: Map<string, Point3>,
  driveSide: "left" | "right" = "right", laneOffsetAt?: LaneOffsetLookup): StreetPose | null {
  if (!agent.moving) return { id: agent.id, offstage: true };
  if (agent.awaitingEntry && !agent.at && agent.stage !== "riding") {
    if (agent.stage === "egress" || agent.footStage === "egress") {
      const doorAt = agent.alight !== undefined ? stopPoses?.get(agent.alight) : undefined;
      if (doorAt) {
        return { id: agent.id, mode: "walk", at: doorAt, surface: "platform", stride: 0, moving: false, scale, child: false,
          ...(agent.vehicleAt ? { vehicleId: agent.vehicleId, onboard: true } : {}) };
      }
      if (agent.vehicleAt) {
        return observe({ id: agent.id, moving: false, scale, child: false, stride: 0, onboard: true, vehicleId: agent.vehicleId }, agent.vehicleAt);
      }
      return { id: agent.id, offstage: true, onboard: true, vehicleId: agent.vehicleId };
    }
    const start = door?.(agent.from);
    return start ? { id: agent.id, mode: "walk", at: start.at, heading: 0, scale, child: false, moving: false } : { id: agent.id, offstage: true };
  }
  const roadPose = roadVehiclePose(agent, scale, driveSide, laneOffsetAt);
  if (roadPose) return roadPose;
  if (agent.service && agent.stage) {
    if (agent.stage === "riding") {
      const mode = agent.vehicleMode || String(agent.mode || "bus").toLowerCase();
      return { id: agent.id, moving: true, child: false, scale, stage: agent.stage, mode, onboard: true, vehicleId: agent.vehicleId,
        rideId: typeof agent.vehicleId === "string" ? agent.vehicleId : undefined,
        ...(agent.vehicleAt ? { at: agent.vehicleAt.slice(0, 3), heading: agent.vehicleAt[3] } : { offstage: true }) };
    }
    if (agent.at) return observe({ id: agent.id, moving: agent.stage !== "waiting", scale, child: false, stage: agent.stage, stride: 0 }, agent.at);
    const a = door?.(agent.from), b = door?.(agent.to);
    if (!a || !b) return null;
    return transitPassenger(agent, { at: a.at, door: a.at, siteId: a.siteId }, { at: b.at, door: b.at, siteId: b.siteId },
      router, false, scale, stops, recordedPlaces, stopPoses);
  }
  if (agent.physicalWalk && agent.at && !agent.vehicleId) {
    return observe({ id: agent.id, moving: true, scale, child: false, stride: 0 }, agent.at);
  }
  const a = door?.(agent.from), b = door?.(agent.to);
  if (!a || !b) return agent.at ? observe({ id: agent.id, moving: true, scale, child: false, stride: 0 }, agent.at) : null;
  const path = router(a.siteId, b.siteId, agent.mode || "walk");
  const progress = Math.max(0, Math.min(1, agent.progress ?? 0));
  if (!path) {
    const heading = Math.atan2(b.at[2] - a.at[2], b.at[0] - a.at[0]);
    const dist = Math.hypot(b.at[0] - a.at[0], b.at[2] - a.at[2]);
    return { id: agent.id, moving: true, mode: "walk", scale, child: false, at: mix(a.at, b.at, progress), heading, stride: dist * progress };
  }
  const step = path.at(progress);
  const spread = step.surface === "pavement" ? 0.9 : step.surface === "shared-street" ? 0.44 : step.surface === "bridge" ? 0.14 : step.surface === "sidewalk" ? 0.30 : 0.24;
  const lateral = (liveNoise(agent.id, "lane") - 0.5) * spread * scale;
  const heading = step.heading ?? 0;
  const at = [step.at[0] - Math.sin(heading) * lateral, step.at[1], step.at[2] + Math.cos(heading) * lateral];
  return { ...step, at, id: agent.id, moving: true, mode: "walk", scale, child: false, stride: progress * path.length };
}

type AgedPerson = { householdRole?: string | undefined; age?: number | undefined };

/** Where a person stands this frame (see `placedPose`), drawn at its body's size: a teen a little smaller. */
export function streetPose(agent: StreetAgent, locate: StreetLocate, router: StreetRoute, person?: AgedPerson | null,
  ...rest: PoseOptions): StreetPose {
  const pose = placedPose(agent, locate, router, person, ...rest);
  if (!person || ageGroup(person) !== "teen" || pose.offstage) return pose;
  return { ...pose, scale: (typeof pose.scale === "number" ? pose.scale : 1) * bodyScaleOf(person) };
}

type PoseOptions = [scale?: number, stops?: Map<string, string>, recordedPlaces?: RecordedPlaces, cohortDoor?: CohortDoor,
  stopPoses?: Map<string, Point3>, driveSide?: "left" | "right", laneOffsetAt?: LaneOffsetLookup];

function placedPose(agent: StreetAgent, locate: StreetLocate, router: StreetRoute, person?: AgedPerson | null,
  scale = 1, stops?: Map<string, string>, recordedPlaces?: RecordedPlaces, cohortDoor?: CohortDoor, stopPoses?: Map<string, Point3>,
  driveSide: "left" | "right" = "right", laneOffsetAt?: LaneOffsetLookup): StreetPose {
  if (agent.offstage) return { id: agent.id, offstage: true };
  if (agent.id.includes(".")) {
    const fast = cohortPose(agent, router, scale, cohortDoor, stops, recordedPlaces, stopPoses, driveSide, laneOffsetAt);
    if (fast) return { ...fast, ...(agent.group ? { group: agent.group } : {}), ...(agent.guide ? { guide: true } : {}) };
  }
  if (!agent.moving) {
    const place = spot(locate, agent.place, agent.id);
    const size = Math.min(scale, place.interiorScale ?? scale);
    // Venue seats use an adult anchor in furniture metres. Keep the pelvis on the same
    // surface when the street or the person's age changes the drawn body size.
    const lift = place.posture === "seated" ? robotSeatHeight * ((place.interiorScale ?? size) - size * (person ? bodyScaleOf(person) : 1)) : 0;
    return { ...place, ...(lift && { at: [place.at[0], place.at[1] + lift, place.at[2]] }),
      id: agent.id, mode: "walk", child: (!!person && ageGroup(person) === "child"), scale: size };
  }
  const roadPose = roadVehiclePose(agent, scale, driveSide, laneOffsetAt);
  if (roadPose) return roadPose;
  const a = spot(locate, agent.from, agent.id), b = spot(locate, agent.to, agent.id);
  const child = (!!person && ageGroup(person) === "child");
  if (agent.awaitingEntry && !agent.at && agent.stage !== "riding") {
    if (agent.stage === "egress" || agent.footStage === "egress") {
      const doorAt = agent.alight !== undefined ? stopPoses?.get(agent.alight) : undefined;
      if (doorAt) {
        return { ...b, ...a, id: agent.id, child, mode: "walk", at: doorAt, surface: "platform", stride: 0, moving: false,
          scale: Math.min(scale, b.interiorScale ?? scale), ...(agent.vehicleId ? { vehicleId: agent.vehicleId, onboard: true } : {}) };
      }
      if (agent.vehicleAt) {
        return observe({ id: agent.id, moving: false, child, scale: Math.min(scale, b.interiorScale ?? scale), stride: 0,
          onboard: true, vehicleId: agent.vehicleId }, agent.vehicleAt);
      }
      return { id: agent.id, offstage: true, onboard: true, vehicleId: agent.vehicleId };
    }
    return { ...a, id: agent.id, child, mode: "walk", scale: Math.min(scale, a.interiorScale ?? scale), moving: false };
  }
  if (agent.service && agent.stage) {
    const ride = transitPassenger(agent, a, b, router, child, scale, stops, recordedPlaces, stopPoses);
    return { ...ride, ...(agent.group ? { group: agent.group } : {}), ...(agent.guide ? { guide: true } : {}) };
  }
  // Cohort members walk outdoors along Simfile's observed street pose without indoor desk routing.
  if (agent.physicalWalk && agent.at && !agent.vehicleId && (agent.id.includes(".") || !a.siteId || !b.siteId)) {
    return observe({ id: agent.id, moving: true, scale, child, stride: 0, ...(agent.group ? { group: agent.group } : {}), ...(agent.guide ? { guide: true } : {}) }, agent.at);
  }
  if (a.inside && a.inside.id === b.inside?.id) {
    const course = a.indoor?.(a, b);
    const observed = agent.physicalWalk && agent.at && course?.observed?.(agent.at, scale, true);
    const here = observed || (course ? course(agent.progress ?? 0) : agentPose(agent, (key, id) => spot(locate, key, id)));
    return { ...here, id: agent.id, moving: true, mode: "walk", scale: typeof here.scale === "number" ? here.scale : scale, child: (!!person && ageGroup(person) === "child") };
  }
  const path = router(a.siteId ?? "", b.siteId ?? "", agent.mode, agent.vehicleId ? agent : undefined);
  if (!path) return agent.at ? observe({ id: agent.id, moving: true, scale, child }, agent.at)
    : { id: agent.id, offstage: true, unrouted: true, moving: true, from: agent.from, to: agent.to, mode: agent.mode,
      ...(agent.vehicleId ? { vehicleId: agent.vehicleId } : {}) };
  const t = agent.progress ?? 0;
  const { lead, tail } = tripIndoorFractions(path.length, agent.mode, scale, a, b);
  let step: Step;
  if (agent.physicalWalk && agent.at) {
    const interior = a.indoor?.(a).observed?.(agent.at, scale, false) || b.indoor?.(undefined, b).observed?.(agent.at, scale, false);
    step = interior || observe({ id: agent.id, stride: path.length * t }, agent.at);
  } else if (t < lead || t > 1 - tail) {
    const leaving = t < lead, end = leaving ? a : b;
    const door = end.door ?? end.at;
    const from = leaving ? end.at : door, to = leaving ? door : end.at;
    const part = leaving ? t / lead : (t - 1 + tail) / tail;
    step = end.indoor ? end.indoor(leaving ? end : undefined, leaving ? undefined : end)(part) :
      { at: mix(from, to, part), inside: end.inside, mode: "walk",
      heading: Math.atan2(to[2] - from[2], to[0] - from[0]), stride: part * Math.hypot(to[0] - from[0], to[2] - from[2]) };
    if (agent.at && !end.inside) step = observe(step, agent.at);
  } else {
    const progress = (t - lead) / (1 - lead - tail);
    const offset = (child ? .64 : liveNoise(agent.id, "spacing") * .16) * scale;
    const fraction = agent.mode === "walk" ? progress - Math.sin(Math.PI * progress) * Math.min(.05, offset / path.length) : progress;
    step = path.at(fraction);
    step.stride = fraction * path.length;
    if (agent.at && (step.mode === "walk" || agent.footStage)) {
      // Leave room for a child beside their escort on the same physical sidewalk.
      const spread = child ? .24 * scale * Math.sin(Math.PI * progress) : 0;
      step = observe(step, agent.at, spread);
    }
    if (step.mode !== "walk" && agent.route) step.rideId = agent.route + "/" + (agent.departedAt ?? "") + "/" + String(step.rideId || step.mode);
  }
  const distance = (t - lead) / (1 - lead - tail) * path.length;
  const bay = agent.footStage ? (agent.footStage === "access" ? agent.from : agent.to) : path.driveRange && (distance < path.driveRange.start ? agent.from :
    distance > path.driveRange.end ? agent.to : undefined);
  return { ...step, id: agent.id, moving: true, child, scale: step.scale ?? scale,
    ...(agent.group ? { group: agent.group } : {}),
    ...(agent.guide ? { guide: true } : {}),
    ...(agent.vehicleId ? { vehicleId: agent.vehicleId, parkingPlace: bay } : {}) };
}

export function streetServices(router: Pick<StreetRoute, "services">, distance: number | undefined, scale: number): StreetPose[] {
  if (distance === undefined || !Number.isFinite(distance)) return [];
  return router.services.map(({ id, mode, path }) => {
    const phase = distance / path.length + liveNoise(id);
    return { ...path.at(phase - Math.floor(phase)), id, mode, scale };
  });
}

// The optional overlay draws the same edges the path finder traverses, with scene depth.
export function walkwayMesh(router: Pick<StreetRoute, "walkways">): CityMesh {
  const mesh = cityMesh();
  for (const { from, to, surface } of router.walkways) {
    const dx = to[0] - from[0], dz = to[2] - from[2], length = Math.hypot(dx, dz);
    if (!length) continue;
    const x = -.10 * dz / length, z = .10 * dx / length;
    const corner = (at: Point3, k: number): Point3 => [at[0] + k * x, at[1] + .045, at[2] + k * z];
    mesh.face([corner(from, 1), corner(to, 1), corner(to, -1), corner(from, -1)], surface === "crossing" ? "#e5aa60" : "#78c9a5");
  }
  return mesh;
}
