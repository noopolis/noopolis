import { CITY_UNIT } from "@noopolis/model";
import { MODEL_PER_METRE, robotHardware, robotEnamel, robotSeatHeight, trafficVisible, type SceneCamera } from "../layout/index.ts";
import { lookModel, lookWhole, restingSize } from "./body-look-models.ts";
import { materialRgb, type CityMesh } from "./city-mesh.ts";
import { riderSpan } from "./cabin-riders.ts";
import { DEFAULT_ROAD_VEHICLE_STYLE } from "./city-road-vehicles.ts";
import { qualityProfile } from "./quality.ts";
import type { BodyTraffic, SeatedRider } from "./robot-body-render.ts";
import type { FleetState } from "./traffic-models.ts";
import { seatedRobotMesh } from "./robot-stand-in.ts";
import { personalSaddles } from "./personal-vehicle-models.ts";
import { fleetPart, vehicleAsset, type FleetPart, type VehicleAsset } from "./vehicle-assets.ts";
import { vehicleSeatWorld } from "./vehicle-interiors.ts";
import { vehicleOccupants } from "./vehicle-occupants.ts";

const aliases: Record<string, string> = {
  "yellow-tram": "bvg-flexity", tram: "gvb-15g", train: "ns-sng", "metro-small": "bvg-hk", "metro-large": "bvg-ik",
  boat: "sloep",
};
const coaches = new Set(["bus", "colectivo", "at-bus", "at-minibus", "double-decker-bus", "ratp-bus", "sirio-tram", "sbahn-br481",
  "ratp-metro", "jr-e235", "jr-e233", "jr-e233-kt", "jr-e231-sobu", "gvb-15g", "bvg-flexity", "ns-sng", "bvg-hk", "bvg-ik"]);
const small = new Set(["ferry", "sailboat", "sloep", "bicycle", ...Object.keys(personalSaddles)]);

function roadPart(model: string, state: FleetState): FleetPart | undefined {
  const { road, pose } = state;
  if (pose.response) return { name: pose.response.model, section: "body", unit: MODEL_PER_METRE };
  if (model === "cart" || model === "carriage" || model === "ox-wagon") {
    const long = model === "ox-wagon" && (pose.mode === "rail" || pose.mode === "train");
    return { name: long ? "ox-long" : model, section: "body", unit: MODEL_PER_METRE };
  }
  const name = model === "car" ? road?.carForm ?? "sedan" : model === "van" ? road?.van.cabOver ? "cab-over" : "van"
    : model === "taxi" ? road?.taxi.tall ? "tall-taxi" : "taxi" : model === "bus" && road?.bus?.form === "colectivo"
      ? "colectivo" : aliases[model] ?? model;
  const cab = coaches.has(name);
  if (!cab && !small.has(name) && model !== "car" && model !== "van" && model !== "taxi") return undefined;
  return { name, section: cab ? "cab" : "body", unit: model === "ferry" ? 1/CITY_UNIT : MODEL_PER_METRE,
    open: !!pose.waiting && !!pose.stop };
}

const colour = (hex: string): number => parseInt(hex.slice(1),16);

function finish(item: BodyTraffic, part: FleetPart, state?: FleetState): Pick<BodyTraffic, "ink" | "palette"> {
  if (!state || state.index !== undefined) return { ink: item.ink };
  const road = state?.road ?? DEFAULT_ROAD_VEHICLE_STYLE, van = part.name === "van" || part.name === "cab-over";
  const flash = state.pose.response?.flash;
  const taxi = part.name === "taxi" || part.name === "tall-taxi";
  return {
    ink: taxi ? materialRgb(road.taxi.body) : van ? materialRgb(road.van.main) : item.ink,
    palette: [state?.braking ? 0xff3218 : 0x932321, state?.signal === -1 ? 0xffae19 : 0x8c5621,
      state?.signal === 1 ? 0xffae19 : 0x8c5621, colour(van ? road.van.stripe : road.taxi.stripe ?? road.taxi.body),
      colour(road.taxi.sign), flash === "blue" ? 0x419aff : 0x163872, flash === "red" ? 0xff3828 : 0x731a24, 0],
  };
}

// Measure a shared rider once. Fit around the seat contact, so changing size
// keeps the thighs on the cushion and clears the ceiling, even in a hat.
function fitRider(mesh: CityMesh, scale: number, above: number, below: number): number {
  const extent = riderSpan(mesh);
  return Math.min(1 / MODEL_PER_METRE, above / Math.max(.01,extent[1]*scale-robotSeatHeight),
    below / Math.max(.01,robotSeatHeight-extent[0]*scale));
}

function passengers(item: BodyTraffic, state: FleetState, part: FleetPart, asset: VehicleAsset): SeatedRider[] {
  const { index = 0, count = 1, pose, looks } = state;
  const seats = asset.seats, driven = ["drive","taxi","van","car"].includes(String(pose.mode));
  const occupants = vehicleOccupants(driven ? "car" : "bus", pose, seats.length * count);
  const scale = item.scale * part.unit, heading = item.heading ?? 0;
  const riders: SeatedRider[] = [];
  for (let slot = 0; slot < seats.length; slot++) {
    const id = occupants[slot*count+index];
    if (!id) break;
    const [along, level, cross, ceiling = Infinity, floor = -Infinity] = seats[slot]!;
    const hardware = robotHardware(id), look = lookModel(looks?.(id) ?? "person", id, "seated", false, undefined, looks?.profile?.(id));
    const fallbackMesh = look ? lookWhole(look) : seatedRobotMesh(hardware);
    const size = fitRider(fallbackMesh, look ? restingSize(look,1) : 1, ceiling-level-.02, level-floor);
    const at = vehicleSeatWorld(item.at, [item.turn[0] ?? 1,item.turn[1] ?? 0], scale,
      { x: along, y: level, z: cross, scale: size, posture: "seated" });
    riders.push({ id, hardware, at, heading, posture: "seated", idle: true,
      scale: look ? restingSize(look, scale*size) : scale*size,
      ink: look?.ink ?? materialRgb(robotEnamel(hardware)), fallbackMesh,
      ...(look && { look }) });
  }
  return riders;
}

interface Draw extends BodyTraffic { fleet?: FleetState; model?: string }

function replace(item: Draw, part: FleetPart, near: boolean): BodyTraffic {
  const asset = vehicleAsset(part, near);
  if (!asset) return item;
  const state = item.fleet;
  const drawn: BodyTraffic = { ...item, ...finish(item, part, state), mesh: asset.body,
    canopy: asset.glass ? { mesh: asset.glass, alpha: .39 } : undefined,
    riders: state && asset.seats.length ? passengers(item, state, part, asset) : undefined };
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
  return drawn;
}

export function vehicleFrame(traffic: readonly Draw[] | undefined, camera: SceneCamera): readonly BodyTraffic[] | undefined {
  if (!traffic?.length) return traffic;
  const tier = qualityProfile().tier, threshold = tier === "high" ? 18 : 32;
  let changed: BodyTraffic[] | undefined;
  for (let index = 0; index < traffic.length; index++) {
    const item = traffic[index]!;
    const part = fleetPart(item.mesh) ?? (item.fleet && item.model ? roadPart(item.model, item.fleet) : undefined);
    if (!part || item.alpha === 0 || !trafficVisible(item, camera)) continue;
    const eye = camera.perspective;
    const pixels = (eye ? eye.focal / Math.max(eye.near, -camera.project(item.at).depth) : camera.scale) * part.unit * item.scale;
    const drawn = replace(item, part, tier !== "low" && pixels >= threshold);
    if (drawn === item) continue;
    changed ??= traffic.slice();
    changed[index] = drawn;
  }
  return changed ?? traffic;
}

// One uniform update for the two nearest visible bars. Positive radius means blue, negative red.
// No lights in the scene graph, extra geometry, shadow maps or shader variants.
export function vehicleBeacons(traffic: readonly Draw[] | undefined, camera: SceneCamera): Float32Array | undefined {
  if (!traffic?.length) return undefined;
  let first = Infinity, second = Infinity, lights: Float32Array | undefined;
  for (const body of traffic) {
    const response = body.fleet?.pose.response;
    if (!response?.flash || body.alpha === 0 || !trafficVisible(body, camera)) continue;
    const screen = camera.project(body.at);
    const rank = camera.perspective ? -screen.depth : Math.hypot(screen.x-camera.w/2,screen.y-camera.h/2);
    if (rank >= second) continue;
    lights ??= new Float32Array(8);
    const slot = rank < first ? 0 : 4;
    if (slot === 0) {
      lights.copyWithin(4,0,4);
      second = first;
      first = rank;
    } else second = rank;
    const metre = MODEL_PER_METRE * body.scale;
    const medical = response.model.endsWith("-ambulance");
    const along = (medical ? 1.22 : .04) * metre;
    lights[slot] = body.at[0]! + along * body.turn[0]!;
    lights[slot+1] = body.at[1]! + (medical ? 2.6 : 1.69) * metre;
    lights[slot+2] = body.at[2]! + along * body.turn[1]!;
    lights[slot+3] = (response.flash === "blue" ? 1 : -1) / (11*metre)**2;
  }
  return lights;
}
