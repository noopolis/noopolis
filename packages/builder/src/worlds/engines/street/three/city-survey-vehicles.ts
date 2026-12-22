// The cars and bicycles standing on surveyed streets: the fleet's own finished models (vehicle-assets.ts) with their
// wheels on and each in its paint, as models every tile shares.
import { loadVehicleFile, materialRgb, vehicleAsset, vehicleParts } from "../../../shared/three/index.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { ROAD_Y, WALK_Y } from "../layout/city-map-levels.ts";
import { PARKED_CARS, type SurveyObject } from "../layout/city-map-survey.ts";
import type { BackdropSink, Rgb } from "./city-backdrop-sink.ts";

const BIKES = ["omafiets", "racer-bike", "e-bike"] as const;
// Berlin's parked cars are mostly grey, black and white (KBA registrations), a few in colour.
const PAINTS = ["#17191b", "#7d8387", "#cfd0cc", "#3a4046", "#9da2a5", "#1a2433", "#17191b", "#5b6064", "#5e1f20", "#cfd0cc", "#2c3a49", "#22262a"];
const VAN_PAINTS = ["#e6e6e2", "#e6e6e2", "#9ba1a5", "#e6e6e2", "#2c4b74"];
const FRAMES = ["#22282b", "#3b5a4a", "#7e2c2a", "#2c4668", "#9aa0a2", "#1c1f21"];
const LAMP: Rgb = [.86, .87, .84], TAIL: Rgb = [.42, .05, .05], AMBER: Rgb = [.62, .30, .06], GLASS: Rgb = [.075, .09, .10];

/** Fetches the models, so that a tile never draws without them. */
export const loadParkedVehicles = (): Promise<unknown> =>
  Promise.all([...PARKED_CARS.map(({ model }) => model), ...BIKES].flatMap((name) => [loadVehicleFile(name + "-near"), loadVehicleFile(name + "-far")]));

const built = new Map<string, Float32Array | null>();
// A standing vehicle as plain triangles in metres: its lamps are off and its paint is in the vertices.
function shape(name: string, paint: string, near: boolean): Float32Array | null {
  const key = [name, paint, near].join("/"), known = built.get(key);
  if (known !== undefined) return known;
  const asset = vehicleAsset({ name, section: "body", unit: 1 }, near);
  if (!asset) return null;
  const out: number[] = [], [r, g, b] = materialRgb(paint);
  const colour = (cr: number, cg: number, cb: number): readonly number[] =>
    cr < 0 ? [r, g, b] : cr >= 1 ? cr >= 4 ? [r, g, b] : cr > 1 && cg < 0 ? cr < 1.5 ? TAIL : AMBER : cb < -2 ? TAIL : LAMP : cb < 0 ? LAMP : [cr, cg, cb];
  const add = ({ vertices, triangleIndices }: { vertices: ArrayLike<number>; triangleIndices?: ArrayLike<number> | undefined }, x: number, y: number, z: number): void => {
    const count = triangleIndices?.length ?? vertices.length / 6;
    for (let k = 0; k < count; k++) {
      const at = (triangleIndices ? triangleIndices[k]! : k) * 6;
      out.push(vertices[at]! + x, vertices[at + 1]! + y, vertices[at + 2]! + z, ...colour(vertices[at + 3]!, vertices[at + 4]!, vertices[at + 5]!));
    }
  };
  add(asset.body, 0, 0, 0);
  // Seen from the street a parked car's windows are dark.
  if (asset.glass) add({ ...asset.glass, vertices: Float32Array.from(asset.glass.vertices, (v, i) => i % 6 < 3 ? v : GLASS[i % 6 - 3]!) }, 0, 0, 0);
  for (const { mesh, spec } of vehicleParts(asset.body)?.wheels ?? []) add(mesh, spec.x, spec.y, spec.z);
  const made = Float32Array.from(out);
  built.set(key, made);
  return made;
}

function stand(sink: BackdropSink, name: string, paint: string, x: number, y: number, z: number, yaw: number): void {
  const near = shape(name, paint, true), far = shape(name, paint, false);
  if (near && far) sink.props.push({ near, far, at: [x, y, z], scale: 1 / CITY_UNIT, yaw });
}

export function drawParkedCar(sink: BackdropSink, { at: [x, z], yaw, detail }: SurveyObject): void {
  const { model } = PARKED_CARS[detail % 8] ?? PARKED_CARS[0], paints = model === "van" ? VAN_PAINTS : PAINTS;
  stand(sink, model, paints[Math.floor(detail / 8) % paints.length]!, x, ROAD_Y, z, yaw);
}

/** The bicycles leaning on either side of a rack. */
export function drawRackBikes(sink: BackdropSink, { at: [x, z], yaw, detail }: SurveyObject): void {
  const look = Math.floor(detail / 4);
  for (const side of [1, 2]) {
    if (!(detail & side)) continue;
    const s = side === 1 ? 1 : -1, off = .24 * s / CITY_UNIT, along = ((look >> 1) % 5 - 2) * .06 / CITY_UNIT, turned = (look + side) % 2 ? Math.PI : 0;
    stand(sink, BIKES[(look + side) % BIKES.length]!, FRAMES[(look * 3 + side) % FRAMES.length]!,
      x - Math.sin(yaw) * off + Math.cos(yaw) * along, WALK_Y, z + Math.cos(yaw) * off + Math.sin(yaw) * along, yaw + turned);
  }
}
