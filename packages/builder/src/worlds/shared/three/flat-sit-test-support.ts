// The two at home on their sofa at eight in the evening, as the flat draws them: she with her phone, he with his game.
// Everything is in metres of the room from the middle of her place: +x to their left, y from the floor, +z to the front.
import { Quaternion, Vector3 } from "three";
import type { LiveLooks } from "../../core/index.ts";
import { restLegLength, robotHardware, seatSurfaces, type OpenFlat, type SceneCamera } from "../layout/index.ts";
import { lookModel, restingSize } from "./body-look-models.ts";
import type { BodyTraffic } from "./body-parts.ts";
import { cityMesh } from "./city-mesh.ts";
import { matesOf, restingPose, restPlaceOf } from "./body-rest-acting.ts";
import { roomMetre } from "./flat-furniture.ts";
import { poseResident, type ResidentDraw } from "./flat-rig.ts";
import { FlatTasks } from "./flat-tasks.ts";
import type { DressedBody } from "./flat-grip-test-support.ts";
import { cuffWrist } from "./flat-hand.ts";
import { robotBodyFrame } from "./robot-body-render.ts";
import type { TrafficItem } from "./scene-input.ts";

/** World units a metre of this flat, and its floor. */
const UNIT = .4166666666666667, FLOOR = 4.762907103825137, turn = [Math.cos(8.967709204221592), Math.sin(8.967709204221592)] as const;
const rest = { kind: "sofa", back: .14098360655737704, backTop: .2878415300546448, front: .13510928961748633, arm: .2481898907103825, armTop: .07636612021857923 } as const;
const evening = [
  { id: "mara", tall: false, at: [-273.18484169201963, 4.782879781420766, 316.985056625737], rest: { ...rest, act: "scroll", armrest: 1 } },
  { id: "julian", tall: true, at: [-272.96577953790114, 4.782879781420766, 317.4304830057779], rest: { ...rest, act: "game", armrest: -1 } },
] as const;
/** The sofa in the same metres: its seat, its front edge, the face of its back and the inner faces of its arms. */
export const SOFA = { seat: .42, front: rest.front / UNIT, back: -rest.back / UNIT, arms: [-rest.arm / UNIT, 3 * rest.arm / UNIT] } as const;

const acts = [["scroll", "game"], ["meme", "laugh"]] as const;

export interface Sitter {
  readonly id: string; readonly tall: boolean; readonly draw: ResidentDraw; readonly data: Int16Array;
  /** Metres of the room in one metre of the body, and how far to the left the place is. */
  readonly scale: number; readonly left: number;
  /** A point of the body at rest, held by one bone, where it is now. */
  point(bone: number, p: Vector3): Vector3;
}

/** Who is drawn this way, `left` and `up` metres from the middle of the room. */
const seated = (item: TrafficItem, tall: boolean, unit: number, left = 0, up = 0): Sitter => {
  const draw = { ...item.character as ResidentDraw, fittedHands: true }, data = new Int16Array(67 * 8), scale = poseResident(data, draw, tall) * item.scale / unit, q = new Quaternion(), t = new Vector3();
  return { id: draw.id, tall, draw, data, scale, left, point: (bone, v) => v.applyQuaternion(q.fromArray(data, bone * 8).normalize())
    .add(t.fromArray(data, bone * 8 + 4).multiplyScalar(4 / 32767)).multiplyScalar(scale).add(t.set(left, up, 0)) };
};

/** Whoever of the two sits, in the frames of a street: what the flat draws of them, from the bodies of the frame alone. */
export function watching(looks: LiveLooks) {
  const tasks = new FlatTasks(), mesh = cityMesh();
  mesh.looks = looks; // as street-drawing.ts gives them to the scene
  return {
    see(open: OpenFlat, items: readonly BodyTraffic[], camera: SceneCamera, motion: { idle: number } | null): (Sitter & { act: string | undefined })[] {
      const { traffic = [] } = robotBodyFrame(camera, mesh, null, items, 64, null, motion), drawn = tasks.update(open, items, traffic, motion?.idle ?? 0);
      return evening.flatMap(({ id, tall }) => {
        const item = drawn.find((t) => t.character?.id === id), body = items.find((t) => t.body?.id === id)?.body;
        return item && body?.posture === "seated" ? [{ ...seated(item, tall, roomMetre(open)), act: body.rest?.act }] : [];
      });
    },
    dispose(): void { tasks.dispose(); },
  };
}

const flat: OpenFlat = { lockdown: true, near: true, fixtures: [{ name: "sink-60", at: [0, 0, 0], heading: 0, scale: [UNIT, UNIT, UNIT] }],
  beds: [{ stage: "made", straight: 1, gather: 0, basket: 0, progress: 1, plan: { berths: [], habit: "make", start: 0, replace: 0,
    keeper: { id: "", at: [0, FLOOR + 1, 0], heading: 0, scale: 1, cover: { id: "", edge: 0, height: 1, width: 1, length: 1, offset: 0 } } } }] };

/** `settled`: how far they have sat down, 0 to 1. `joke`: twenty-five past ten, when she shows him something on her phone.
 *  `done`: how much of the way there from the evening is done, or back again without the joke. */
export function sitters(seconds = 0, { settled = 1, joke = false, done = 1 } = {}): readonly [Sitter, Sitter] {
  const places = evening.map((p, i) => ({ ...p, rest: { ...p.rest, act: acts[joke ? 1 : 0][i]!, ...(done < 1 && { shift: { from: acts[joke ? 0 : 1][i]!, done } }) } }));
  const looks = places.map((p) => lookModel("person", p.id, "seated", false)!), sizes = looks.map((look) => restingSize(look, .587431693989071));
  const mates = matesOf(places.map((p, i) => ({ id: p.id, at: p.at, scale: sizes[i]!, turn, posture: "seated" as const, rest: p.rest })));
  const nothing = { mesh: cityMesh(), step: 0, ink: [] };
  const posed = places.map((p, i): TrafficItem => {
    const skin = looks[i]!.close[0]!.skin!, { rest: bones, measures } = skin, scale = sizes[i]!, place = restPlaceOf("seated", p.rest, scale)!;
    const { pose } = restingPose(skin, p.id, place, seconds, mates.get(p.id), () => false, false)!;
    return { ...nothing, at: p.at, turn, scale, roomLight: 4, character: { id: p.id, character: "", measures, rest: bones, legs: restLegLength(bones), pose, time: seconds, blink: false, talk: 0,
      surfaces: { ...seatSurfaces(bones, place), ...(settled < 1 && { settled, stand: [.5, 0, 0], facing: [1, 0, 0] }) } } };
  });
  const traffic = places.map((p, i): BodyTraffic => ({ ...nothing, at: p.at, turn, scale: sizes[i]!, body: { id: p.id, hardware: robotHardware(p.id), posture: "seated", rest: p.rest } }));
  const [her, him] = new FlatTasks().update(flat, traffic, posed, seconds).map((item, i): Sitter => {
    const { at, tall } = places[i]!;
    return seated(item, tall, UNIT, ((at[0] - evening[0].at[0]) * turn[1] - (at[2] - evening[0].at[2]) * turn[0]) / UNIT, (at[1] - FLOOR) / UNIT);
  });
  return [her!, him!];
}

/** The joints of the two bodies at rest, left side, metres. */
export const JOINTS = {
  small: { hip: [.10, .85, -.008], shoulder: [.159, 1.317, -.005], elbow: [.324, 1.138, -.001], wrist: [.438, 1.013, .139], knee: [.125, .463, .027], heel: [.168, .07, .005] },
  tall: { hip: [.109, .92, -.033], shoulder: [.187, 1.38, -.008], elbow: [.351, 1.191, -.01], wrist: [.483, 1.065, .177], knee: [.151, .501, .001], heel: [.195, .071, -.01] },
} as const;
const vec = ([x, y, z]: readonly [number, number, number], side: number): Vector3 => new Vector3(side * x, y, z);
/** Where the joints of one side are: 1 the left, -1 the right. */
export const jointsOf = (who: Sitter, side: 1 | -1) => {
  const at = JOINTS[who.tall ? "tall" : "small"], arm = side > 0 ? 6 : 30, leg = side > 0 ? 59 : 62;
  return { hip: who.point(leg, vec(at.hip, side)), shoulder: who.point(arm + 1, vec(at.shoulder, side)), elbow: who.point(arm + 2, vec(at.elbow, side)), wrist: who.point(arm + 4, who.draw.fittedHands ? cuffWrist(who.tall, side) : vec(at.wrist, side)),
    knee: who.point(leg + 1, vec(at.knee, side)), heel: who.point(leg + 2, vec(at.heel, side)) };
};
/** Every joint by its name, and the head. */
export const everyJoint = (who: Sitter): Map<string, Vector3> => new Map([["head", who.point(54, new Vector3(0, who.tall ? 1.65 : 1.55, .05))],
  ...([1, -1] as const).flatMap((side) => Object.entries(jointsOf(who, side)).map(([name, p]): [string, Vector3] => [`${side > 0 ? "left" : "right"} ${name}`, p]))]);
const boneTurn = (who: Sitter, bone: number): Quaternion => new Quaternion().fromArray(who.data, bone * 8).normalize();
/** How far one bone has turned about the line of a limb, against another, degrees. */
const twist = (who: Sitter, from: number, to: number, axis: Vector3): number => {
  const q = boneTurn(who, from).invert().multiply(boneTurn(who, to)), a = 2 * Math.atan2(new Vector3(q.x, q.y, q.z).dot(axis.clone().normalize()), q.w);
  return Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) * 180 / Math.PI;
};
/** Degrees: how far an arm is wrung at the shoulder and at the wrist, how far the wrist is bent, and the elbow (0 straight). */
export const armTurns = (who: Sitter, side: 1 | -1): { shoulder: number; wrist: number; bent: number; elbow: number } => {
  const at = JOINTS[who.tall ? "tall" : "small"], base = side > 0 ? 6 : 30, upper = vec(at.elbow, side).sub(vec(at.shoulder, side)), lower = (who.draw.fittedHands ? cuffWrist(who.tall, side) : vec(at.wrist, side)).sub(vec(at.elbow, side));
  const q = boneTurn(who, base + 2).invert().multiply(boneTurn(who, base + 4)), now = jointsOf(who, side), degrees = 180 / Math.PI;
  return { shoulder: twist(who, base, base + 1, upper), wrist: twist(who, base + 2, base + 4, lower), bent: lower.clone().normalize().applyQuaternion(q).angleTo(lower) * degrees,
    elbow: now.elbow.clone().sub(now.shoulder).angleTo(now.wrist.clone().sub(now.elbow)) * degrees };
};

export { clothesOf } from "./flat-grip-test-support.ts";

/** Every corner of a body, where the four bones that hold it put it now (as the drawing does), and the bone that holds it most. */
export function skinned(body: DressedBody, sitter: Pick<Sitter, "point"> & Partial<Pick<Sitter, "data">>): { places: Float32Array; bones: Uint8Array } {
  const correct = sitter.data && body.dress?.(sitter.data);
  const n = body.places.length / 4, places = new Float32Array(n * 3), bones = new Uint8Array(n), [low, reach] = body.span, p = new Vector3(), sum = new Vector3();
  for (let i = 0; i < n; i++) {
    let most = -1;
    sum.setScalar(0);
    for (let k = 0; k < 4; k++) {
      const weight = body.weights[i * 4 + k]! / 255, bone = body.joints[i * 4 + k]! & 127;
      if (!weight) continue;
      if (weight > most) { most = weight; bones[i] = bone; }
      p.fromArray(body.places, i * 4).multiplyScalar(reach / 65535).addScalar(low);
      correct?.(p, i, bone);
      sum.addScaledVector(sitter.point(bone, p), weight);
    }
    sum.toArray(places, i * 3);
  }
  return { places, bones };
}

/** The part of a body that some of its bones hold: how far a point lies outside it (below 0: inside), by the nearest corner and the way its skin looks. */
export class Surface {
  private readonly cells = new Map<number, number[]>();
  private readonly normals: Float32Array;
  private readonly places: Float32Array;
  constructor(places: Float32Array, index: Uint16Array | Uint32Array, takes: (corner: number) => boolean) {
    this.places = places;
    const n = this.normals = new Float32Array(places.length), same = new Map<string, number>(), first = new Int32Array(places.length / 3), a = new Vector3(), b = new Vector3(), c = new Vector3();
    for (let i = 0; i < first.length; i++) {
      const key = [0, 1, 2].map((k) => Math.round(places[i * 3 + k]! * 1e4)).join(), at = same.get(key);
      if (at === undefined) same.set(key, i);
      first[i] = at ?? i;
    }
    for (let t = 0; t < index.length; t += 3) {
      a.fromArray(places, index[t]! * 3); b.fromArray(places, index[t + 1]! * 3).sub(a); c.fromArray(places, index[t + 2]! * 3).sub(a); b.cross(c);
      for (let k = 0; k < 3; k++) { const o = first[index[t + k]!]! * 3; n[o] = n[o]! + b.x; n[o + 1] = n[o + 1]! + b.y; n[o + 2] = n[o + 2]! + b.z; }
    }
    for (let i = 0; i < first.length; i++) if (first[i] === i && takes(i)) {
      a.fromArray(n, i * 3).normalize().toArray(n, i * 3);
      const key = this.key(...this.cell(places[i * 3]!, places[i * 3 + 1]!, places[i * 3 + 2]!));
      const list = this.cells.get(key);
      if (list) list.push(i); else this.cells.set(key, [i]);
    }
  }
  private cell(x: number, y: number, z: number): [number, number, number] { return [Math.floor(x / .03), Math.floor(y / .03), Math.floor(z / .03)]; }
  private key(x: number, y: number, z: number): number { return ((x + 512) * 1024 + y + 512) * 1024 + z + 512; }
  /** Metres, up to about 3 cm on either side; nothing nearer than that gives infinity. */
  gap(x: number, y: number, z: number): number {
    const [i, j, k] = this.cell(x, y, z);
    let best = .03 ** 2, gap = Infinity;
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (let c = k - 1; c <= k + 1; c++) for (const v of this.cells.get(this.key(a, b, c)) ?? []) {
      const dx = x - this.places[v * 3]!, dy = y - this.places[v * 3 + 1]!, dz = z - this.places[v * 3 + 2]!, d = dx * dx + dy * dy + dz * dz;
      if (d < best) { best = d; gap = dx * this.normals[v * 3]! + dy * this.normals[v * 3 + 1]! + dz * this.normals[v * 3 + 2]!; }
    }
    return gap;
  }
}

const armBone = (bone: number): boolean => bone > 6 && bone < 54 && bone !== 30, handBone = (bone: number): boolean => armBone(bone) && (bone > 30 ? bone - 24 : bone) > 9;
/** Where an arm or a hand is deeper in a thigh, the body, the sofa or the other one than cloth and cushion give way. */
export function pressed(bodies: readonly [DressedBody, DressedBody], two: readonly [Sitter, Sitter]): string[] {
  const shapes = two.map((who, i) => skinned(bodies[i]!, who)), found = new Set<string>();
  for (const [i, { places, bones }] of shapes.entries()) {
    const { index } = bodies[i]!, legs = new Surface(places, index, (k) => bones[k]! > 58), body = new Surface(places, index, (k) => bones[k]! < 6);
    const partner = new Surface(shapes[1 - i]!.places, bodies[1 - i]!.index, () => true);
    bones.forEach((bone, k) => {
      if (!armBone(bone)) return;
      const x = places[k * 3]!, y = places[k * 3 + 1]!, z = places[k * 3 + 2]!, skin = handBone(bone), name = `${two[i]!.id}, bone ${bone}`;
      const leg = legs.gap(x, y, z), own = bone === 7 || bone === 31 ? 0 : body.gap(x, y, z);
      if (leg < (skin ? -.004 : -.012)) found.add(`${name}: ${(-leg * 1000).toFixed(0)} mm in the thigh`);
      if (own < (skin ? -.004 : -.015)) found.add(`${name}: ${(-own * 1000).toFixed(0)} mm in the body`);
      if (partner.gap(x, y, z) < 0) found.add(`${name}: in the other one`);
      if (y < SOFA.seat - .002 || z < SOFA.back - .02 || x < SOFA.arms[0] || x > SOFA.arms[1]) found.add(`${name}: in the sofa`);
    });
  }
  return [...found];
}
