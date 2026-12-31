// Only in the detailed look, the drivers involved in a collision wear their deformable models for the whole approach.
import { CITY_UNIT } from "@noopolis/model";
import { cityMesh, illuminated, type CityMesh } from "./city-mesh.ts";
import { DEFAULT_ROAD_VEHICLE_STYLE } from "./city-road-vehicles.ts";
import type { TrafficItem } from "./scene-input.ts";
import type { BodyInstance } from "./scene-frame.ts";
import type { StreetCarPlacement } from "./street-car-catalog.ts";
import { recoveryParts } from "./street-recovery.ts";
import { carRider } from "./car-riders.ts";
import { lookModel } from "./body-look-models.ts";
import type { FleetState } from "./traffic-models.ts";

const empty = new Float32Array();
const taxiSigns = new Map<string, CityMesh>();
function taxiLiveryMesh(signHex: string, stripeHex?: string): CityMesh {
  const key = `${signHex}|${stripeHex ?? ""}`;
  let mesh = taxiSigns.get(key);
  if (!mesh) {
    mesh = cityMesh();
    mesh.radius = 2.1;
    // Roof sign mounted cleanly on hatch-compact-b roof (1.44 m), plus mid-door stripe if city uses one.
    mesh.box(-.10, 1.43, 0, .28, .04, .46, "#282c32");
    mesh.box(-.10, 1.47, 0, .24, .12, .42, illuminated(signHex));
    if (stripeHex) for (const side of [-1, 1]) mesh.box(-.05, .70, side * .842, 1.38, .09, .016, stripeHex);
    taxiSigns.set(key, mesh);
  }
  return mesh;
}

type CrashTrafficItem = TrafficItem & { readonly id?: string; readonly mode?: string; readonly heading?: number; readonly fleet?: FleetState };

const CRASH_PAINTS = [0x931c12, 0x426184, 0xc3c6c7, 0xe7d9bb] as const;
const VAN_CRASH_PAINTS = [0xd7dace, 0x8a929a] as const;

export function detailedCrash(traffic: readonly CrashTrafficItem[], eye: readonly number[] | undefined, parallelRange = Infinity) {
  const cars: StreetCarPlacement[] = [], riders: BodyInstance[] = [];
  const extra: TrafficItem[] = [], usedByCrash = new Map<number, Set<string>>();
  const rest = traffic.filter(item => {
    if (item.tow) { extra.push(...recoveryParts(item)); return false; }
    const { damage, at, turn } = item;
    if (!damage) return true;
    const dist = eye ? Math.hypot(at[0]! - eye[0]!, at[1]! - eye[1]!, at[2]! - eye[2]!) : parallelRange;
    if (dist > 65) return true;
    const { pose, body, dents, right, debris } = damage;
    const id = body.nose > 2.4 ? "van-delivery-a" : "hatch-compact-b", scale = 1 / CITY_UNIT;
    const taxi = item.mode === "taxi" ? (item.fleet?.road ?? DEFAULT_ROAD_VEHICLE_STYLE).taxi : undefined;
    const pos = [at[0]!, at[1]!, at[2]!] as const, yaw = Math.atan2(turn[1]!, turn[0]!) - Math.PI / 2;
    const seen = damage.crashId !== undefined ? (usedByCrash.get(damage.crashId) ?? (usedByCrash.set(damage.crashId, new Set()), usedByCrash.get(damage.crashId)!)) : undefined;
    const palette = id === "van-delivery-a" ? VAN_CRASH_PAINTS : CRASH_PAINTS;
    let paintHex = taxi ? parseInt(taxi.body.slice(1), 16) : palette[(dents.seed >>> 0) % palette.length]!;
    let showTaxi = !!taxi;
    if (seen?.has(`${id}|${paintHex}`)) {
      paintHex = palette.find(c => !seen.has(`${id}|${c}`)) ?? paintHex;
      showTaxi = false;
    }
    seen?.add(`${id}|${paintHex}`);
    cars.push({ id, at: pos, yaw, paintHex, scale, right, moving: true, tilt: [pose.dip, pose.lean],
      wreck: { body, dents, share: pose.share, blink: pose.blink }, debris });
    if (showTaxi && taxi) extra.push({ mesh: taxiLiveryMesh(taxi.sign, taxi.stripe), at: pos, turn, scale, step: 0, ink: item.ink });
    const riderReach = id === "van-delivery-a" ? 9 : 6.25;
    if (dist < riderReach && !damage.driver) {
      const targets = carRider(id, "driver", right, 0, pose.jerk), driver = "driver/" + dents.seed;
      const look = targets && lookModel("person", driver, "standing"), skin = look && (look.close[0]?.skin ?? look.near[0]?.skin);
      if (targets && skin) riders.push({ shape: empty, at: pos, scale, turn, step: 0, ink: [0, 0, 0], deformation: null,
        character: { id: driver, character: dents.seed % 2 ? "custom/man" : "custom/woman", rest: skin.rest, measures: skin.measures,
          legs: .84, time: 1, blink: false, talk: 0, targets, grip: "wheel", held: [true, true] } });
    }
    return false;
  });
  return { cars, riders, rest: extra.length ? rest.concat(extra) : rest };
}
