import { Quaternion, Vector3 } from "three";
import { bedMotion, restLegLength, restSkeleton, sleeperMatrices, type PlacedBed } from "../layout/index.ts";
import { poseResident, tuckedIn } from "./flat-rig.ts";
import { loadPeopleFile } from "./library/files-node.ts";
import { readNear, type NearBody } from "./library/pack.ts";
import { sleepPoses, type Contact, type Hold, type Position, type SleeperMotion } from "./sleep-poses.ts";

const measures = { armZ: .118, legZ: .051, legR: .049, tune: .095 };
const rest = restSkeleton("standing", measures), skin = { rest, measures };

// The same four weighted transforms as the resident vertex shader, in the
// linen frame. The head lies above the hem and is checked separately.
export function residentVertices(body: NearBody, data: Int16Array, scale: number, metre: number) {
  const [low, reach] = body.span;
  const rotations = Array.from({ length: 67 }, (_, i) => new Quaternion().fromArray(data, i * 8).normalize());
  const shifts = rotations.map((_, i) => new Vector3().fromArray(data, 8 * i + 4).multiplyScalar(4 / 32767));
  const p = new Vector3(), v = new Vector3(), w = new Vector3();
  return (check: (x: number, y: number, z: number) => void, includeHead = false) => {
    for (let i = 0; i < body.places.length; i += 4) {
      const bone = body.joints[i]! & 127;
      if (!includeHead && bone >= 54 && bone <= 58) continue;
      p.fromArray(body.places, i).multiplyScalar(reach / 65535).addScalar(low);
      v.setScalar(0);
      for (let k = 0; k < 4; k++) {
        const joint = body.joints[i + k]! & 127, weight = body.weights[i + k]! / 255;
        if (weight) v.addScaledVector(w.copy(p).applyQuaternion(rotations[joint]!).add(shifts[joint]!), weight);
      }
      v.multiplyScalar(scale * metre);
      check(-v.x, v.y, .064 - v.z);
    }
  };
}

export async function residentContacts() {
  const shapes = await Promise.all(["jumper-white", "jumper-beige"].map(async name => readNear((await loadPeopleFile(name))!)));
  return (berths: readonly PlacedBed[], metre: number, hold: Position | Exclude<Contact, "apart">, phase: number, delta: number, behind = 1) => {
    const people = new Map<string, SleeperMotion>();
    const readers = berths.map((b, i) => {
      const side = Math.sign(b.cover.offset), solo = hold in sleepPoses;
      const to: Hold = { contact: solo ? "apart" : hold as Contact, direction: hold === "spoon" ? -behind : hold === "backs" ? side : -side,
        behind: side === behind, pose: solo ? hold as Position : hold === "spoon" ? "curled" : hold === "facing" ? "reaching" :
          hold === "shoulder" && side === behind ? "back" : "side" };
      const size = 1 + delta * side;
      const motion: SleeperMotion = { ...bedMotion(b.cover, b.id, 180), night: { side, size, other: 2 - size, strength: 1,
        lane: b.cover.offset / metre, phase, to, from: { ...to, pose: "back", contact: "apart", direction: side } } };
      people.set(b.id, motion);
      const data = new Int16Array(67 * 8);
      const draw = tuckedIn({ id: b.id, character: "", measures, rest, legs: restLegLength(rest), blink: true,
        talk: 0, time: 0, pose: sleeperMatrices(skin, motion, 1, 0) }, motion);
      draw.pillow = [0, 0, 0];
      draw.metre = 1;
      const scale = poseResident(data, draw, i === 1, undefined, size);
      return residentVertices(shapes[i]!, data, scale, metre);
    });
    return { people, readers, shapes };
  };
}
