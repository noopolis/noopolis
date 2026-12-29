// Only in the detailed look, the drivers involved in a collision wear their deformable models for the whole approach.
import { CITY_UNIT } from "@noopolis/model";
import type { TrafficItem } from "./scene-input.ts";
import type { BodyInstance } from "./scene-frame.ts";
import type { StreetCarPlacement } from "./street-car-catalog.ts";
import { hazards, recoveryParts } from "./street-recovery.ts";
import { carRider } from "./car-riders.ts";
import { lookModel } from "./body-look-models.ts";

const empty = new Float32Array();
export function detailedCrash(traffic: readonly TrafficItem[], eye: readonly number[] | undefined) {
  const cars: StreetCarPlacement[] = [], riders: BodyInstance[] = [];
  const extra: TrafficItem[] = [];
  const rest = traffic.filter(item => {
    if (item.tow) { extra.push(...recoveryParts(item)); return false; }
    const { damage, at, turn } = item;
    if (!damage) return true;
    if (damage.pose.blink) extra.push(hazards(item, damage.body));
    if (!eye) return true;
    const dist = Math.hypot(at[0]! - eye[0]!, at[1]! - eye[1]!, at[2]! - eye[2]!);
    if (dist > 65) return true;
    const { pose, body, dents, right, debris } = damage;
    const id = body.nose > 2.4 ? "van-delivery-a" : "hatch-compact-b", scale = 1 / CITY_UNIT;
    const pos = [at[0]!, at[1]!, at[2]!] as const, yaw = Math.atan2(turn[1]!, turn[0]!) - Math.PI / 2;
    const paintHex = id === "van-delivery-a" ? 0xd7dace : [0x931c12, 0x426184, 0xc3c6c7, 0xe7d9bb][dents.seed & 3]!;
    cars.push({ id, at: pos, yaw, paintHex, scale, right, moving: true, tilt: [pose.dip, pose.lean],
      wreck: { body, dents, share: pose.share, blink: pose.blink }, debris });
    if (dist < 6.25) {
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
