// The same bodies beside the kerb and on the road. Traffic supplies the car's pose, passengers and light switches.
import { CITY_UNIT, type RoadVehicleStyle } from "@noopolis/model";
import type { SceneCamera } from "../layout/index.ts";
import type { BodyInstance } from "./scene-frame.ts";
import type { TrafficItem } from "./scene-input.ts";
import { drivingDistance, type Vehicle } from "./street-car-range.ts";
import { lookModel } from "./body-look-models.ts";
import { carRider, type CarSpot } from "./car-riders.ts";
import { paintOf, registeredPaint, type StreetCarId, type StreetCarPlacement } from "./street-car-catalog.ts";
import { fleetPart } from "./vehicle-assets.ts";
import { fleetNumbers } from "./city-road-vehicles.ts";
import { vehicleOccupants } from "./vehicle-occupants.ts";
import { phoneTier } from "./quality.ts";

// Moving cars must fit roadVehicleSize, including through a bend. Larger bodies need surveyed parking bays.
const mixes: Readonly<Record<string, readonly StreetCarId[]>> = {
  tokyo: ["box-city", "hatch-city", "hatch-compact-a", "box-city", "saloon-mid"],
  // Narrow mirrors leave space at the stop line beside a delivery van.
  "new-york": ["hatch-compact-a", "hatch-compact-a", "hatch-compact-b", "hatch-compact-a", "estate-compact"],
  "buenos-aires": ["hatch-classic", "saloon-mid", "hatch-compact-b", "hatch-compact-a", "hatch-compact-a"],
};
const local: readonly StreetCarId[] = ["hatch-compact-a", "saloon-mid", "hatch-compact-b", "estate-compact", "saloon-mid"];
const empty = new Float32Array();
const spots: readonly CarSpot[] = ["driver", "passenger", "rear-left", "rear-right"];

// Cars that follow each other on a line have numbers that differ by a Fibonacci number, as the line's slots do. Steps
// of this many thousandths put the paint draws of any two of them, up to 144 apart, at least 145 thousandths apart.
const PAINT_STEP = 829;

/** The body and the paint of a moving vehicle. Its number alone decides, so it never changes its look. */
export function drivingLook(city: string, model: string, id: string, road?: RoadVehicleStyle): { id: StreetCarId; paintHex: number } {
  const taxi = model === "taxi", livery = taxi ? road?.taxi.body : model === "van" ? road?.van.main : undefined;
  const [group, own] = fleetNumbers(id), spread = Math.imul(group, 2654435761) >>> 0, draw = (spread + own * PAINT_STEP) % 1000;
  const mix = mixes[city === "buenos-aires-almagro" ? "buenos-aires" : city] ?? local;
  return {
    id: taxi ? "saloon-mid" : model === "van" ? "van-delivery-a" : mix[(group + own) % mix.length]!,
    paintHex: livery ? parseInt(livery.slice(1), 16)
      : city === "berlin" || city === "berlin-zehlendorf" ? parseInt(paintOf(draw / 1000).slice(1), 16)
      : registeredPaint(draw, (spread >>> 16) + own),
  };
}

export class StreetDrivers {
  readonly contacts: { at: TrafficItem["at"]; yaw: number; width: number; length: number }[] = [];
  readonly vehicles = new Map<StreetCarPlacement, Vehicle>();
  readonly riders: BodyInstance[] = [];

  // The original vehicle stays on screen until its replacement has actually loaded.
  take(traffic: readonly TrafficItem[], city: string, view: SceneCamera, ready: (car: StreetCarPlacement, dist: number) => boolean): readonly TrafficItem[] {
    this.vehicles.clear();
    this.contacts.length = 0;
    const eye = view.perspective?.eye;
    if (!eye || phoneTier()) return traffic;
    for (const item of traffic as readonly Vehicle[]) {
      const service = item.fleet?.pose.response?.model ?? (!item.fleet && "riders" in item ? fleetPart(item.mesh)?.name : undefined);
      if (service === "berlin-police" || service === "new-york-ambulance" || service === "flatbed") {
        const { at, turn } = item;
        if (Math.hypot(at[0]! - eye[0]!, at[1]! - eye[1]!, at[2]! - eye[2]!) < 26) {
          this.contacts.push({ at, yaw: Math.atan2(turn[1]!, turn[0]!) - Math.PI / 2,
            width: service === "berlin-police" ? 1.91 : 2.28,
            length: service === "berlin-police" ? 4.65 : service === "flatbed" ? 9 : 6.05 });
        }
        continue;
      }
      const dist = drivingDistance(item, view);
      if (!Number.isFinite(dist)) continue;
      const { at, turn } = item, fleet = item.fleet!, model = item.model!, taxi = model === "taxi";
      const key = item.id ?? fleet.pose.id ?? "";
      const { id, paintHex } = drivingLook(city, model, key, fleet.road);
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
