// The cars and bicycles standing on surveyed streets: the fleet's own finished models (vehicle-assets.ts) with their
// wheels on, as models every tile and every paint shares.
import { loadVehicleFile, materialRgb, vehicleAsset, vehicleParts, type StreetCarId, type StreetCarPlacement } from "../../../shared/three/index.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { ROAD_Y, WALK_Y } from "../layout/city-map-levels.ts";
import { PARKED_CARS, type SurveyObject } from "../layout/city-map-survey.ts";
import type { BackdropSink, Rgb } from "./city-backdrop-sink.ts";

const BIKES = ["omafiets", "racer-bike", "e-bike"] as const;
// Berlin's registered cars by paint, in percent (KBA): black 27, grey and silver 28, white 19, blue 11, red 6, others 9.
const SHARES: readonly (readonly [paint: string, percent: number])[] = [
  ["#1b1d1f", 14], ["#212325", 13], ["#3b3f43", 9], ["#5f6467", 9], ["#84898b", 10], ["#bcbdb9", 19], ["#16233a", 7], ["#24446a", 4], ["#561417", 4], ["#6f1a17", 2],
  ["#26352b", 3], ["#5d4f3f", 3], ["#8a6a1f", 2], ["#6b3315", 1],
];
/** The paint a number of 0 up to 1 draws, each as often as its share. */
export function paintOf(chance: number): string {
  let left = chance * 100;
  return SHARES.find(([, percent]) => (left -= percent) < 0)?.[0] ?? SHARES[0]![0];
}
const VAN_PAINTS = ["#e6e6e2", "#e6e6e2", "#9ba1a5", "#e6e6e2", "#15233a"];
// The finished cars that take a plain one's place near the eye (street-car-layer.ts): none longer than the plain one, so
// that a row stays as clear as the bake left it.
export const FINISHED: Readonly<Record<string, readonly StreetCarId[]>> = {
  hatchback: ["hatch-compact-a", "hatch-compact-b"], sedan: ["saloon-mid", "estate-compact", "suv-compact-a", "suv-compact-b"], "compact-hatchback": ["hatch-compact-b", "hatch-compact-a", "hatch-city"], van: ["van-delivery-a"],
};
// Keep each substitution in its surveyed bay. Only a van bay has room for a long wheelbase.
const SMALL_JP = ["box-city", "hatch-city", "hatch-compact-a", "box-city", "hatch-compact-b"] as const;
const SMALL_AR = ["hatch-classic", "hatch-compact-b", "hatch-classic", "hatch-compact-a"] as const;
const LARGE_US = ["suv-large", "van-delivery-a", "pickup-crew", "suv-large", "van-delivery-a"] as const;
const SEDAN_US = ["saloon-mid", "suv-compact-a", "saloon-mid", "suv-compact-b"] as const;

export function parkedType(city: string, model: string, seed: number): StreetCarId {
  const small = model === "hatchback" || model === "compact-hatchback";
  const fleet = city === "tokyo" && small ? SMALL_JP
    : (city === "buenos-aires" || city === "buenos-aires-almagro") && small ? SMALL_AR
    : city === "new-york" && model === "van" ? LARGE_US
    : city === "new-york" && model === "sedan" ? SEDAN_US : FINISHED[model]!;
  return fleet[seed % fleet.length]!;
}

const FRAMES = ["#22282b", "#3b5a4a", "#7e2c2a", "#2c4668", "#9aa0a2", "#1c1f21"];
const LAMP: Rgb = [.62, .65, .66], TAIL: Rgb = [.42, .05, .05], AMBER: Rgb = [.62, .30, .06], TYRE: Rgb = [.085, .085, .085], PLATE: Rgb = [.80, .80, .77], TRIM: Rgb = [.15, .155, .16];
const SILL = .85, ROOF = 1.42;
// A parked car's windows are dark, paler toward the roof where they mirror the sky.
const windowAt = (y: number): Rgb => {
  const t = Math.min(1, Math.max(0, (y - SILL) / (ROOF - SILL)));
  return [.055 + .22 * t * t, .065 + .245 * t * t, .07 + .26 * t * t];
};
// A model's own colour once parked: lamps off, and on cars German plates, black tyres and lamps only at the corners.
// A red below 0 stays: it asks for the paint.
function parked(r: number, g: number, b: number, y: number, across: number, bike: boolean): Rgb {
  if (r < 0) return [r, g, b];
  if (r >= 4) return [-1, 0, 0];
  if (r > 1 && g < 0) return r < 1.5 ? TAIL : AMBER;
  if (r === 1 || b < 0) return Math.abs(across) < .3 && !bike ? TRIM : b < -2 ? TAIL : LAMP;
  if (bike) return [r, g, b];
  if (r > .9) return PLATE;
  if (r > .8 && y > .6 && y < .95) return TRIM;
  if (r < .1 && y > SILL) return windowAt(y);
  return r > .12 && r < .14 ? TYRE : [r, g, b];
}

/** Fetches the models, so that a tile never draws before them. A model that does not come leaves only its own cars out. */
export const loadParkedVehicles = (): Promise<unknown> =>
  Promise.allSettled([...PARKED_CARS.map(({ model }) => model), ...BIKES].flatMap((name) => [loadVehicleFile(name + "-near"), loadVehicleFile(name + "-far")]));

const built = new Map<string, Float32Array | null>();
// A standing vehicle as plain triangles in metres as it is parked.
function shape(name: string, near: boolean): Float32Array | null {
  const key = name + "/" + String(near), known = built.get(key);
  if (known !== undefined) return known;
  const asset = vehicleAsset({ name, section: "body", unit: 1 }, near);
  if (!asset) return null;
  const out: number[] = [], bike = BIKES.some((known) => known === name);
  const add = ({ vertices, triangleIndices }: { vertices: ArrayLike<number>; triangleIndices?: ArrayLike<number> | undefined }, x: number, y: number, z: number): void => {
    const count = triangleIndices?.length ?? vertices.length / 6;
    const start = (k: number): number => (triangleIndices ? triangleIndices[k]! : k) * 6;
    for (let k = 0; k < count; k++) {
      const at = start(k), first = k - k % 3, across = (vertices[start(first) + 2]! + vertices[start(first + 1) + 2]! + vertices[start(first + 2) + 2]!) / 3, high = vertices[at + 1]! + y;
      out.push(vertices[at]! + x, high, vertices[at + 2]! + z, ...parked(vertices[at + 3]!, vertices[at + 4]!, vertices[at + 5]!, high, across, bike));
    }
  };
  add(asset.body, 0, 0, 0);
  if (asset.glass) add({ ...asset.glass, vertices: Float32Array.from(asset.glass.vertices, (v, i) => i % 6 < 3 ? v : 0) }, 0, 0, 0);
  for (const { mesh, spec } of vehicleParts(asset.body)?.wheels ?? []) add(mesh, spec.x, spec.y, spec.z);
  const made = Float32Array.from(out);
  built.set(key, made);
  return made;
}

function stand(sink: BackdropSink, name: string, paint: string, x: number, y: number, z: number, yaw: number, car?: StreetCarPlacement): void {
  const near = shape(name, true), far = shape(name, false);
  if (near && far) sink.props.push({ near, far, at: [x, y, z], scale: 1 / CITY_UNIT, yaw, ink: materialRgb(paint), ...(car && { car }) });
}

export function drawParkedCar(sink: BackdropSink, { at: [x, z], yaw, detail }: SurveyObject): void {
  const { model } = PARKED_CARS[detail % 8] ?? PARKED_CARS[0], look = Math.floor(detail / 8);
  const paint = model === "van" ? VAN_PAINTS[look % VAN_PAINTS.length]! : paintOf((look % 64 + .5) / 64);
  // The finished models look along z, the plain ones along x.
  const id = parkedType(sink.city, model, look * 5 + detail);
  const car: StreetCarPlacement = { id, right: sink.city === "tokyo", at: [x, ROAD_Y, z], yaw: yaw - Math.PI / 2, paintHex: parseInt(paint.slice(1), 16), scale: 1 / CITY_UNIT, plain: true };
  sink.cars.push(car);
  stand(sink, model, paint, x, ROAD_Y, z, yaw, car);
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
