import { CITY_UNIT, type CityPlates } from "@noopolis/model";
import { renderLook } from "../../core/index.ts";
import { MODEL_PER_METRE, robotHardware, robotEnamel, robotSeatHeight, trafficVisible, type SceneCamera } from "../layout/index.ts";
import { lookModel, lookWhole, restingSize } from "./body-look-models.ts";
import { materialRgb, type CityMesh } from "./city-mesh.ts";
import { fitTransitStandIn, riderSpan } from "./cabin-riders.ts";
import { DEFAULT_ROAD_VEHICLE_STYLE } from "./city-road-vehicles.ts";
import { LIT_CABINS } from "./cabin-light.ts";
import type { RoadGlow, SceneLighting } from "./scene-frame.ts";
import { CLOSE_REACH } from "./street-car-catalog.ts";
import { qualityProfile } from "./quality.ts";
import type { BodyTraffic, SeatedRider } from "./robot-body-render.ts";
import type { FleetState, TrafficPose } from "./traffic-models.ts";
import { seatedRobotMesh } from "./robot-stand-in.ts";
import { detailedRobotParts } from "./robot-body.ts";
import { personalSaddles } from "./personal-vehicle-models.ts";
import { fleetPart, vehicleAsset, type FleetPart, type VehicleAsset } from "./vehicle-assets.ts";
import { vehicleSeatWorld, vehicleSpot } from "./vehicle-interiors.ts";
import { vehicleOccupants } from "./vehicle-occupants.ts";

const aliases: Record<string, string> = {
  "yellow-tram": "bvg-flexity", tram: "gvb-15g", train: "ns-sng", "metro-small": "bvg-hk", "metro-large": "bvg-ik",
  boat: "sloep",
};
const coaches = new Set(["bus", "colectivo", "at-bus", "at-minibus", "double-decker-bus", "ratp-bus", "sirio-tram", "sbahn-br481",
  "ratp-metro", "jr-e235", "jr-e233", "jr-e233-kt", "jr-e231-sobu", "gvb-15g", "bvg-flexity", "ns-sng", "bvg-hk", "bvg-ik"]);
const small = new Set(["ferry", "sailboat", "sloep", "bicycle", ...Object.keys(personalSaddles)]);
const SURFACE_TRAINS = new Set(["sbahn-br481", "ns-sng", "ns-icng", "ns-virm", "jr-e235", "jr-e233", "jr-e233-kt", "jr-e231-sobu", "ice-3", "eurostar-e320"]);
// Trains whose saloon lamps burn after dusk, on whoever rides in them (body-draws.ts itemRoom: 4 is a body indoors).
const LIT_ROOMS = new Set(["ratp-line6"]), INDOORS = 4;
const isSurfaceTrain = (part: FleetPart): boolean => SURFACE_TRAINS.has(part.name);

export interface FleetPassengerSeat {
  readonly id: string;
  readonly along: number;
  readonly level: number;
  readonly floor: number;
  readonly cross: number;
  readonly heading: number;
}

type AssetSeat = VehicleAsset["seats"][number];

// Spread surface train passengers across both sides, both door halves and alternating bays, keeping door vestibules clear.
function orderedSeats(seats: readonly AssetSeat[], surfaceTrain: boolean, asset?: VehicleAsset): readonly AssetSeat[] {
  if (!surfaceTrain || seats.length < 4) return seats;
  const doors = asset?.doors ?? [], halfDoor = (asset?.doorWidth ?? 0) / 2 + .08;
  const clear = doors.length && halfDoor > .1
    ? seats.filter(([along]) => doors.every((door) => along + .56 <= door - halfDoor || along - .15 >= door + halfDoor))
    : seats;
  const hasLegroom = (s: AssetSeat): boolean => !seats.some((o) => Math.abs(o[2] - s[2]) < .2 && o[0] > s[0] + .05 && o[0] - s[0] < .78);
  const left = clear.filter((s) => s[2] < 0).sort((a, b) => a[0] - b[0]);
  const right = clear.filter((s) => s[2] >= 0).sort((a, b) => a[0] - b[0]);
  const spread = (side: readonly AssetSeat[], reverse: boolean): AssetSeat[] => {
    const pick: AssetSeat[] = [], open = side.filter(hasLegroom), tight = side.filter((s) => !hasLegroom(s));
    const groups = tight.length ? [open, tight] : [side.filter((_, i) => i % 2 === 0), side.filter((_, i) => i % 2 === 1)];
    for (const bay of groups) {
      for (let lo = 0, hi = bay.length - 1; lo <= hi; lo++, hi--) {
        pick.push(bay[reverse ? hi : lo]!);
        if (hi > lo) pick.push(bay[reverse ? lo : hi]!);
      }
    }
    return pick;
  };
  const ls = spread(left, false), rs = spread(right, true), out: AssetSeat[] = [];
  for (let i = 0; i < Math.max(ls.length, rs.length); i++) {
    if (i < ls.length) out.push(ls[i]!);
    if (i < rs.length) out.push(rs[i]!);
  }
  return out;
}

function assignedSeats(pose: TrafficPose, carIndex: number, carCount: number, asset: VehicleAsset, part: FleetPart): { id: string; seat: AssetSeat }[] {
  const seats = orderedSeats(asset.seats, isSurfaceTrain(part), asset);
  const driven = ["drive", "taxi", "van", "car"].includes(String(pose.mode));
  const railSeats = pose.railSeats;
  const occupants = railSeats ?? vehicleOccupants(driven ? "car" : "bus", pose, seats.length * carCount);
  const out: { id: string; seat: AssetSeat }[] = [];
  for (let slot = 0; slot < seats.length; slot++) {
    const id = occupants[slot * carCount + carIndex];
    if (!id) {
      if (railSeats) continue;
      break;
    }
    out.push({ id, seat: seats[slot]! });
  }
  return out;
}

/** Deterministic seat reservations for one carriage in carriage metres, ignoring `pose.walkingPassengers`. */
export function fleetPassengerSeats(pose: TrafficPose, carIndex: number, carCount: number, mesh: CityMesh): readonly FleetPassengerSeat[] {
  const part = fleetPart(mesh);
  if (!part || carCount < 1) return [];
  const asset = vehicleAsset(part, true);
  if (!asset?.seats.length) return [];
  return assignedSeats(pose, carIndex, carCount, asset, part).map(({ id, seat: [along, level, cross, , seatFloor = 0] }) => ({
    id, along, level, floor: asset.floor ?? seatFloor, cross, heading: 0,
  }));
}

function roadPart(model: string, state: FleetState): FleetPart | undefined {
  const { road, pose } = state;
  if (pose.response) return { name: pose.response.model, section: "body", unit: MODEL_PER_METRE };
  if (model === "cart" || model === "carriage" || model === "ox-wagon") {
    const long = model === "ox-wagon" && (pose.mode === "rail" || pose.mode === "train");
    return { name: long ? "ox-long" : model, section: "body", unit: MODEL_PER_METRE };
  }
  if (pose.streetVariant) return { name: pose.streetVariant, section: "body", unit: MODEL_PER_METRE };
  const name = model === "car" ? road?.carForm ?? "sedan" : model === "van" ? road?.van.cabOver ? "cab-over" : "van"
    : model === "taxi" ? road?.taxi.tall ? "tall-taxi" : "taxi" : model === "bus" && road?.bus?.form === "colectivo"
      ? "colectivo" : aliases[model] ?? model;
  const cab = coaches.has(name);
  if (!cab && !small.has(name) && model !== "car" && model !== "van" && model !== "taxi") return undefined;
  return { name, section: cab ? "cab" : "body", unit: model === "ferry" ? 1/CITY_UNIT : MODEL_PER_METRE,
    open: !!pose.waiting && !!pose.stop };
}

const colour = (hex: string): number => parseInt(hex.slice(1),16);

// All-round lenses. Rear-only blue lamps in New York are outside this model.
// See the emergency fleet table in the Blender guide for the local rules.
const blue = { on: 0x419aff, off: 0x163872, spill: [.09,.39,1] };
const red = { on: 0xff3828, off: 0x731a24, spill: [1,.075,.035] };
const patrolSpill = [...blue.spill, 1], medicalSpill = [...red.spill, 1];
const green = { on: 0x32ff85, off: 0x12633b, spill: [.045,1,.22] };

function lens(model: string) {
  switch (model) {
    case "buenos-aires-ambulance": return green;
    case "new-york-police": case "new-york-ambulance":
    case "tokyo-police": case "tokyo-ambulance":
    case "doral-ambulance": return red;
    default: return blue;
  }
}

function finish(item: BodyTraffic, part: FleetPart, state?: FleetState): Pick<BodyTraffic, "ink" | "palette"> {
  if (part.amber !== undefined) {
    const beacon = part.amber ? 0xffae19 : 0x8c5621;
    return { ink: item.ink, palette: [0x932321, 0x8c5621, 0x8c5621, 0, 0, beacon, beacon, 0] };
  }
  if (!state || state.index !== undefined) return { ink: item.ink };
  const road = state?.road ?? DEFAULT_ROAD_VEHICLE_STYLE, van = part.name === "van" || part.name === "cab-over";
  const response = state.pose.response, bar = response && lens(response.model);
  const taxi = part.name === "taxi" || part.name === "tall-taxi";
  return {
    ink: taxi ? materialRgb(road.taxi.body) : van ? materialRgb(road.van.main) : item.ink,
    palette: [state?.braking ? 0xff3218 : 0x932321, state?.signal === -1 ? 0xffae19 : 0x8c5621,
      state?.signal === 1 ? 0xffae19 : 0x8c5621, colour(van ? road.van.stripe : road.taxi.stripe ?? road.taxi.body),
      colour(road.taxi.sign), bar ? response?.flash === "port" ? bar.on : bar.off : 0,
      bar ? response?.flash === "starboard" ? bar.on : bar.off : 0, 0],
  };
}

// Measure a shared rider once. Fit around the seat contact, so changing size
// keeps the thighs on the cushion and clears the ceiling, even in a hat.
function fitRider(mesh: CityMesh, scale: number, above: number, below: number): number {
  const extent = riderSpan(mesh);
  return Math.min(1 / MODEL_PER_METRE, above / Math.max(.01,extent[1]*scale-robotSeatHeight),
    below / Math.max(.01,robotSeatHeight-extent[0]*scale));
}

function crewMember(item: BodyTraffic, id: string, seat: AssetSeat, scale: number, mesh: CityMesh): SeatedRider {
  const [along, up, cross] = seat;
  return { id, hardware: robotHardware(id), posture: "seated", idle: true, fitted: true,
    at: vehicleSpot(item.at, item.turn, scale, along, up, cross), scale, ink: item.ink, fallbackMesh: mesh };
}

function recoveryCrew(item: BodyTraffic, part: FleetPart, asset: VehicleAsset) {
  const { riders } = item, { crew, seats } = asset;
  if (!riders?.length || !crew?.length) return riders;
  return riders.map((rider, i) => {
    const place = part.sweeping ? 1 : i;
    return crew[place] && seats[place] ? crewMember(item, rider.id, seats[place], item.scale * part.unit, crew[place]) : rider;
  });
}

function passengers(item: BodyTraffic, state: FleetState, part: FleetPart, asset: VehicleAsset): SeatedRider[] {
  const { index = 0, count = 1, pose, looks } = state;
  const surfaceTrain = isSurfaceTrain(part);
  const walking = pose.walkingPassengers?.length ? new Set(pose.walkingPassengers) : undefined;
  const scale = item.scale * part.unit, heading = item.heading ?? 0;
  const riders: SeatedRider[] = [];
  for (const { id, seat } of assignedSeats(pose, index, count, asset, part)) {
    if (walking?.has(id)) continue;
    const crew = asset.crew?.[asset.seats.indexOf(seat)];
    if (crew) {
      riders.push(crewMember(item, id, seat, scale, crew));
      continue;
    }
    const [along, level, cross, ceiling = Infinity, seatFloor = -Infinity] = seat;
    const floor = surfaceTrain && asset.floor !== undefined ? asset.floor : seatFloor;
    const hardware = robotHardware(id);
    const lookName = looks?.(id) ?? "person";
    const look = lookModel(lookName, id, "seated", false, undefined, looks?.profile?.(id));
    const fallbackMesh = look ? lookWhole(look) : seatedRobotMesh(hardware);
    const meshScale = look ? restingSize(look, 1) : 1;
    let size = fitRider(fallbackMesh, meshScale, ceiling - level - .02, level - floor);
    let seatAlong = along, seatLevel = level, seatCross = cross;
    if (surfaceTrain && !looks?.character?.(id)) {
      const boundMeshes = look ? [...look.close, ...look.near, fallbackMesh] : [fallbackMesh, ...detailedRobotParts(hardware, "seated")];
      const baseScale = 1 / MODEL_PER_METRE, wallSign = cross < 0 ? -1 : 1;
      const fitted = fitTransitStandIn(boundMeshes, baseScale, Math.max(.35, level - floor), .15, wallSign,
        [along, level - robotSeatHeight * baseScale, cross], [1, 0], look ? meshScale : undefined, undefined, undefined, ceiling - level - .02);
      size = fitted.scale / meshScale;
      seatAlong = fitted.at[0];
      seatLevel = fitted.at[1] + robotSeatHeight * size;
      seatCross = fitted.at[2];
    }
    const at = vehicleSeatWorld(item.at, [item.turn[0] ?? 1, item.turn[1] ?? 0], scale,
      { x: seatAlong, y: seatLevel, z: seatCross, scale: size, posture: "seated" });
    const rest = surfaceTrain && look?.look === "person" && Number.isFinite(floor)
      ? { kind: "transit" as const, floor: Math.max(.35, level - floor) * scale, back: .15 * scale, front: .21 * scale, armrest: (cross < 0 ? -1 : 1) as -1 | 1 }
      : undefined;
    riders.push({ id, hardware, at, heading, posture: "seated", idle: true,
      scale: look ? restingSize(look, scale * size) : scale * size,
      ink: look?.ink ?? materialRgb(robotEnamel(hardware)), fallbackMesh,
      ...(look && { look }), ...(rest && { rest }) });
  }
  return riders;
}

interface Draw extends BodyTraffic { fleet?: FleetState; model?: string }

// One body from end to end: a tram has its rear lamps on its last car.
const LAMPS_BEHIND: ReadonlySet<string> = new Set([...LIT_CABINS].filter((name) => /bus|colectivo/.test(name)));
/** The light a vehicle throws on the road: a lit room, and the lamps of what drives. Its length is known by its room or its reach. */
function throwLight(glows: RoadGlow[], item: Draw, { name, section, unit, tail, level }: FleetPart, { room, body }: VehicleAsset): void {
  const metre = unit * item.scale, { at, turn } = item;
  if (room) glows.push({ at, turn, kind: "cabin", from: room.from * metre, to: room.to * metre, side: room.side * metre });
  // The bounding sphere reaches above the roof. Put the beams at the bumpers.
  if (level) {
    const nose = (name === "flatbed" ? 4.5 : name === "berlin-police" ? 2.325 : 3.025) * metre;
    const side = (name === "berlin-police" ? .68 : .81) * metre;
    glows.push({ at, turn, kind: "head", from: -nose, to: nose, side },
      { at, turn, kind: "tail", from: -nose, to: nose, side, power: item.fleet?.braking ? 2 : 1 });
    return;
  }
  const nose = room ? room.nose * metre : (body.radius ?? 0) * item.scale, side = room ? .85 * metre : .75 * metre;
  if (!nose || section === "middle" || !room && !["car", "taxi", "van"].includes(item.model ?? "")) return;
  if (!tail) glows.push({ at, turn, kind: "head", from: -nose, to: nose, side });
  if (room) {
    // The lamps themselves, two before and two behind, at the same height in all these models (metres).
    const back = turn.map((n) => -n), lamp = (kind: "front" | "rear", way: readonly number[], along: number, up: number, cross: number): void => {
      for (const hand of [-1, 1]) glows.push({ at: vehicleSpot(at, turn, metre, along, up, hand * cross * room.side), turn: way, from: 0, to: 0, side: 0, kind, power: kind === "rear" && item.fleet?.braking ? 1.8 : 1 });
    };
    lamp(tail ? "rear" : "front", turn, room.nose, .62, .5);
    if (LAMPS_BEHIND.has(name)) lamp("rear", back, -room.nose, .88, .9);
  }
  if (tail || !room || LAMPS_BEHIND.has(name)) glows.push({ at, turn: tail ? turn.map((n) => -n) : turn, kind: "tail", from: -nose, to: nose, side, power: item.fleet?.braking ? 2 : 1 });
}

function replace(item: Draw, part: FleetPart, near: boolean, plates?: CityPlates, lighting?: SceneLighting): BodyTraffic {
  const asset = vehicleAsset(part, near, item.fleet, plates, !!lighting);
  if (!asset) return item;
  if (lighting) throwLight(lighting.glows ??= [], item, part, asset);
  const state = item.fleet;
  const drawn: BodyTraffic = { ...item, ...finish(item, part, state), mesh: asset.body,
    canopy: asset.glass ? { mesh: asset.glass, alpha: asset.room ? .39 - .07 * lighting!.glow : .39 } : undefined,
    riders: state && asset.seats.length ? passengers(item, state, part, asset) : part.amber !== undefined && near ? recoveryCrew(item, part, asset) : undefined };
  if (asset.wheels) {
    drawn.travel ??= 0;
    drawn.rig ??= [0,0,0,0,0];
  }
  if (item.body?.carrierMesh && item.body.at) {
    const { look, hardware, at } = item.body;
    drawn.body = undefined;
    drawn.riders = [{ ...item.body, at, id: item.body.id ?? item.id ?? "", scale: item.scale*(look?.scale ?? 1),
      ink: look?.ink ?? item.ink, fallbackMesh: look ? lookWhole(look) : seatedRobotMesh(hardware) }];
  }
  if (part.name === "bakfiets-family" && drawn.riders && item.body?.carrierMesh) {
    // Two seated children are visual passengers, never extra simulation agents.
    const children = [-1, 1].map((side): SeatedRider => {
      const id = item.id + "/child/" + side, hardware = robotHardware(id);
      const look = lookModel("person", id, "seated", true);
      const size = .96;
      const at = vehicleSeatWorld(item.at, [item.turn[0] ?? 1,item.turn[1] ?? 0], item.scale * part.unit,
        { x: .414, y: .664, z: side * .14, scale: size, posture: "seated" });
      return { id, hardware, at, heading: item.heading ?? 0, posture: "seated", idle: true,
        scale: item.scale * part.unit * size * (look?.scale ?? 1),
        ink: look?.ink ?? materialRgb(robotEnamel(hardware)), fallbackMesh: look ? lookWhole(look) : seatedRobotMesh(hardware),
        ...(look && { look }) };
    });
    drawn.riders = [...drawn.riders, ...children];
  }
  return drawn;
}

export function vehicleFrame(traffic: readonly Draw[] | undefined, camera: SceneCamera, lighting?: SceneLighting, plates?: CityPlates): readonly BodyTraffic[] | undefined {
  if (!traffic?.length) return traffic;
  const tier = qualityProfile().tier, threshold = tier === "high" ? 18 : 32;
  const dusk = lighting && lighting.glow > 0 ? lighting : undefined, detailed = dusk && renderLook() === "detailed" ? dusk : undefined;
  let first = Infinity, second = Infinity;
  let changed: BodyTraffic[] | undefined;
  for (let index = 0; index < traffic.length; index++) {
    const item = traffic[index]!;
    const part = fleetPart(item.mesh) ?? (item.fleet && item.model ? roadPart(item.model, item.fleet) : undefined);
    if (!part || item.alpha === 0 || !trafficVisible(item, camera)) continue;
    const eye = camera.perspective;
    // Beside a long lit car its middle can lie behind the eye, where no depth is given: the plain distance counts.
    const ahead = eye ? -camera.project(item.at).depth : 0, beside = eye && ahead === Infinity && LIT_ROOMS.has(part.name);
    const depth = eye ? Math.max(eye.near, beside ? Math.hypot(...eye.eye.map((c, i) => c - item.at[i]!)) : ahead) : 0;
    const pixels = (eye ? eye.focal / depth : camera.scale) * part.unit * item.scale;
    // Reuse visibility and projection. Normally a single unit responds, but in
    // lockdown two may be on calls at once. No extra pass over the street.
    if (lighting && lighting.glow > 0 && item.fleet?.pose.response?.flash) {
      const point = !eye && camera.project(item.at);
      const rank = point ? Math.hypot(point.x-camera.w/2,point.y-camera.h/2) : depth;
      if (rank < second) {
        const lights = lighting.beacons ??= new Float32Array(16);
        const slot = rank < first ? 0 : 8;
        if (!slot) {
          lights.copyWithin(8,0,8);
          second = first;
          first = rank;
        } else second = rank;
        const medical = part.name.endsWith("-ambulance"), metre = part.unit * item.scale;
        const along = (medical ? 1.22 : .04) * metre;
        lights[slot] = item.at[0]! + along * item.turn[0]!;
        lights[slot+1] = item.at[1]! + (medical ? 2.6 : 1.69) * metre;
        lights[slot+2] = item.at[2]! + along * item.turn[1]!;
        lights[slot+3] = 1 / (11*metre)**2;
        lights.set(detailed && part.name === "berlin-police" ? patrolSpill
          : detailed && part.name === "new-york-ambulance" ? medicalSpill : lens(part.name).spill,slot+4);
      }
    }
    let selected = part, near = tier !== "low" && pixels >= threshold;
    if ((part.name === "berlin-police" || part.name === "new-york-ambulance" || part.name === "flatbed") && renderLook() === "detailed") {
      // As for the parked cars, depth along the view axis would open distant cabins at the edge of the screen.
      const distance = eye ? Math.hypot(eye.eye[0]! - item.at[0]!, eye.eye[1]! - item.at[1]!, eye.eye[2]! - item.at[2]!) : Infinity;
      const level = tier !== "low" && distance < CLOSE_REACH ? "close" : (eye ? distance < (tier === "low" ? 3.5 : 9) : near) ? "near"
        : (eye ? distance < (tier === "low" ? 12 : 26) : pixels >= 10) ? "mid" : "far";
      selected = { ...part, level };
      near = level === "close" || level === "near";
    } else if (part.amber !== undefined) continue;
    const drawn = replace(item, selected, near, plates, detailed);
    if (drawn === item) continue;
    if (dusk && (LIT_ROOMS.has(part.name) || detailed && LIT_CABINS.has(part.name))) drawn.riders = drawn.riders?.map((rider) => ({ ...rider, roomLight: INDOORS }));
    changed ??= traffic.slice();
    changed[index] = drawn;
  }
  return changed ?? traffic;
}
