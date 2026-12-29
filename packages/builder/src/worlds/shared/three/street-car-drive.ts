// The same bodies beside the kerb and on the road. Traffic supplies the car's pose, passengers and light switches.
import { CITY_UNIT } from "@noopolis/model";
import { trafficVisible, type SceneCamera } from "../layout/index.ts";
import type { BodyInstance } from "./scene-frame.ts";
import type { TrafficItem } from "./scene-input.ts";
import type { FleetState } from "./traffic-models.ts";
import { lookModel } from "./body-look-models.ts";
import { carRider, type CarSpot } from "./car-riders.ts";
import { registeredPaint, type StreetCarId, type StreetCarPlacement } from "./street-car-catalog.ts";
import { vehicleOccupants } from "./vehicle-occupants.ts";
import { phoneTier } from "./quality.ts";

type Vehicle = TrafficItem & { fleet?: FleetState; id?: string; model?: string };
const mixes: Readonly<Record<string, readonly StreetCarId[]>> = {
  tokyo: ["box-city", "hatch-city", "hatch-compact-a", "box-city", "saloon-mid"],
  "new-york": ["saloon-mid", "suv-compact-b", "suv-large", "saloon-mid", "suv-compact-a"],
  "buenos-aires": ["hatch-classic", "saloon-mid", "hatch-compact-b", "hatch-classic", "hatch-compact-a"],
};
const local: readonly StreetCarId[] = ["hatch-compact-a", "estate-mid", "saloon-mid", "suv-compact-a", "hatch-compact-b", "estate-compact", "suv-compact-b"];
const empty = new Float32Array();
const spots: readonly CarSpot[] = ["driver", "passenger", "rear-left", "rear-right"];

function kind(city: string, model: string, id: string): StreetCarId {
  if (model === "taxi") return "saloon-mid";
  const hash = fleetNumber(id);
  if (model === "van") return city === "new-york" && hash % 3 === 0 ? "pickup-crew" : "van-delivery-a";
  const mix = mixes[city === "buenos-aires-almagro" ? "buenos-aires" : city] ?? local;
  return mix[hash % mix.length]!;
}

function fleetNumber(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (Math.imul(hash, 31) + id.charCodeAt(i)) >>> 0;
  return hash;
}

export class StreetDrivers {
  readonly vehicles = new Map<StreetCarPlacement, Vehicle>();
  readonly riders: BodyInstance[] = [];

  // The original vehicle stays on screen until its replacement has actually loaded.
  take(traffic: readonly TrafficItem[], city: string, view: SceneCamera, ready: (car: StreetCarPlacement, dist: number) => boolean): readonly TrafficItem[] {
    this.vehicles.clear();
    const eye = view.perspective?.eye;
    if (!eye || phoneTier()) return traffic;
    const candidates: { item: Vehicle; dist: number }[] = [];
    for (let i = 0; i < traffic.length; i++) {
      const item = traffic[i]! as Vehicle;
      const { fleet, model, at } = item;
      if (!fleet || (model !== "car" && model !== "taxi" && model !== "van") || fleet.pose.response || fleet.pose.streetVariant || fleet.pose.underground || fleet.pose.parked || (item.alpha ?? 1) < 1) continue;
      const dist = Math.hypot(at[0]! - eye[0]!, at[1]! - eye[1]!, at[2]! - eye[2]!);
      if (dist < 20 && trafficVisible(item, view)) candidates.push({ item, dist });
    }
    candidates.sort((a, b) => a.dist - b.dist);
    for (const { item, dist } of candidates.slice(0, 16)) {
      const { at, turn, ink } = item, fleet = item.fleet!, model = item.model!;
      const id = kind(city, model, item.id ?? fleet.pose.id ?? ""), taxi = model === "taxi";
      const colour = taxi ? fleet.road?.taxi.body : model === "van" ? fleet.road?.van.main : undefined;
      const byte = (i: number) => Math.round((ink[i] ?? 0) * 255);
      const draw = Math.imul(fleetNumber(item.id ?? fleet.pose.id ?? ""), 2654435761) >>> 0;
      const paintHex = colour ? parseInt(colour.slice(1), 16) : city === "amsterdam" && model === "car" ? registeredPaint(draw % 1000, draw >>> 16)
        : byte(0) * 65536 + byte(1) * 256 + byte(2);
      const car = { id, at: [at[0]!, at[1]!, at[2]!] as const, yaw: Math.atan2(turn[1]!, turn[0]!) - Math.PI / 2,
        scale: 1 / CITY_UNIT, paintHex, moving: true, right: city === "tokyo", braking: !!fleet.braking, signal: fleet.signal ?? 0, taxi };
      if (!ready(car, dist)) continue;
      this.vehicles.set(car, item);
    }
    if (!this.vehicles.size) return traffic;
    const replaced = new Set(this.vehicles.values());
    return traffic.filter((item) => !replaced.has(item));
  }

  seat(car: StreetCarPlacement): void {
    const item = this.vehicles.get(car);
    if (!item?.fleet) return;
    const { pose, looks } = item.fleet;
    const names = vehicleOccupants("car", { ...pose, driver: pose.driver ?? "driver/" + item.id }, 4);
    for (const [i, id] of names.entries()) {
      const targets = carRider(car.id, spots[i]!, car.right);
      if (!targets) continue;
      const person = lookModel("person", id, "standing", false, undefined, looks?.profile?.(id));
      const skin = person?.close[0]?.skin ?? person?.near[0]?.skin;
      if (!skin) continue;
      this.riders.push({ shape: empty, at: car.at, scale: car.scale, turn: item.turn, step: 0, ink: [0, 0, 0], deformation: null,
        character: { id, character: looks?.character?.(id) ?? "custom/man", rest: skin.rest, measures: skin.measures,
          legs: .84, time: 1, blink: false, talk: 0, targets, grip: targets.grip, held: targets.held } });
    }
  }
}
