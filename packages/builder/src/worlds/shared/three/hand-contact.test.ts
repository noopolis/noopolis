// What a person sips from or hands over lies in the drawn hand: on the palm and between the fingers, not beside or through it.
import { afterEach, beforeAll, expect, it } from "vitest";
import { Group, SkinnedMesh } from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { bone, MODEL_PER_METRE, noteDrawnHands, noteDrawnMouth, rigTargets, skinPoint, type Gesture } from "../layout/index.ts";
import type { BodyPart } from "./body-parts.ts";
import { cityMesh } from "./city-mesh.ts";
import { drawnPositions, standingSkin, untexturedCharacter } from "./custom-layer-fit-test-support.ts";
import type { PersonCharacter } from "./person-glb.ts";
import { mouthOf, noteHands, noteMouth } from "./person-glb-mouth.ts";
import { personRig, poseRig } from "./person-glb-rig.ts";
import { robotBodyFrame } from "./robot-body-render.ts";
import { trafficInstances } from "./traffic-models.ts";

type Vec = [number, number, number];
// A table top over its seat, in the look's units.
const TOP = .2;
const bodies = new Map<string, PersonCharacter>(), people = ["mara", "julian", "diego", "vale", "martin"];
beforeAll(async () => { for (const id of people) { bodies.set(id, await untexturedCharacter(`almagro-${id}.glb`)); await standingSkin(id); } }, 60000);

const placed = ({ at, turn: [c = 1, s = 0], scale }: BodyPart, [x = 0, y = 0, z = 0]: readonly number[]): Vec =>
  [at[0]! + scale * (c * x - s * z), at[1]! + scale * y, at[2]! + scale * (s * x + c * z)];
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function frame(id: string, place: "seated" | "table" | "sofa" | "standing", gesture?: Gesture, tick = 2, act?: string, other?: number): BodyPart[] {
  const camera = { w: 800, h: 800, scale: 215, down: [0, -1, 0] as const, project: () => ({ x: 400, y: 400, depth: 0 }) };
  const looks = Object.assign(() => "person" as const, { character: (who: string) => who });
  const posture = place === "standing" ? place : "seated" as const, rest = place === "standing" ? {} : { rest: place === "sofa" ? { kind: place } : { kind: "table", top: TOP, ...(act && { act }) } };
  const people = trafficInstances([{ id, z: 0 }, ...(other ? [{ id: "ben", z: other }] : [])].map(({ id, z }) => ({ id, mode: "walk", at: [0, 0, z], posture, ...rest })) as never, "modern", {}, undefined, () => "person");
  return robotBodyFrame(camera, Object.assign(cityMesh(), { looks }), null, people, Infinity, null, { tick, gesture: (who: string) => who === id ? gesture : undefined } as never).traffic!.filter((p) => p.id === id) as BodyPart[];
}

afterEach(() => { for (const id of people) { noteDrawnMouth(id, undefined); noteDrawnHands(id, undefined); } });

/** The skin of a hand as it is drawn, by finger bone, and the front teeth. */
function drawn(part: BodyPart, side: "L" | "R" = "R"): { hand: { at: Vec; bone: string }[]; teeth: Vec } {
  const draw = part.character!, body = clone(bodies.get(draw.character)!.scene), rig = personRig(body), size = draw.legs / rig.legLength;
  const wrist = rig.bones.get(`wrist.${side}`)!, names = new Set<string>(), out: { at: Vec; bone: string }[] = [];
  wrist.traverse((node) => names.add(node.name));
  poseRig(rig, { ...rigTargets(draw.rest, draw.pose, draw.surfaces), ...(draw.held && { held: draw.held }), ...(draw.grip && { grip: draw.grip }) }, 1 / size);
  const holder = new Group().add(body), mouth = mouthOf(body)!;
  holder.updateMatrixWorld(true);
  noteMouth(part.id!, mouth, holder, draw.rest, draw.pose, size);
  noteHands(part.id!, ["L", "R"].map((s, i) => draw.held?.[i] ? rig.bones.get("wrist." + s) : undefined), holder, draw.rest, draw.pose, size);
  const teeth = mouth.at.clone().applyMatrix4(mouth.node.matrixWorld);
  body.traverse((node) => {
    if (!(node instanceof SkinnedMesh)) return;
    const points = drawnPositions(node), joints = node.geometry.getAttribute("skinIndex"), weights = node.geometry.getAttribute("skinWeight");
    for (let i = 0; i < points.length / 3; i++) {
      const most = [0, 1, 2, 3].reduce((a, b) => weights.getComponent(i, b) > weights.getComponent(i, a) ? b : a), name = node.skeleton.bones[joints.getComponent(i, most)]!.name;
      if (names.has(name)) out.push({ bone: name, at: placed(part, [points[i * 3 + 2]! * size, points[i * 3 + 1]! * size, -points[i * 3]! * size]) });
    }
  });
  return { hand: out, teeth: placed(part, [teeth.z * size, teeth.y * size, -teeth.x * size]) };
}
const boneOf = (part: BodyPart): number | undefined => (part.mesh.skin as { bone?: number } | undefined)?.bone;
const thingOf = (parts: readonly BodyPart[]): BodyPart => parts.find((p) => !p.character && bone.hand.includes(boneOf(p)!))!;
const pointsOf = (thing: BodyPart): Vec[][] => thing.mesh.faces.map((f) => f.points.map((p) => placed(thing, skinPoint(p, boneOf(thing)!, boneOf(thing)!, thing.pose!))));

/** How high the plate before a person stands. */
const plateOf = (parts: readonly BodyPart[]): number => {
  const plate = parts.find((p) => !p.character && (p.mesh.skin as { bone?: number } | undefined)?.bone === bone.prop)!;
  return Math.min(...plate.mesh.faces.flatMap((f) => f.points.map((p) => placed(plate, skinPoint(p, bone.prop, bone.prop, plate.pose!))[1])));
};

/** How far each bone's skin is from the held thing, in centimetres; below 0 inside it. */
function gaps(parts: readonly BodyPart[]): Map<string, number> {
  const part = parts.find((p) => p.character)!;
  const faces = pointsOf(thingOf(parts)), all = faces.flat();
  const planes = faces.flatMap((points) => {
    const [a, b, c] = points as [Vec, Vec, Vec], u = sub(b, a), v = sub(c, a);
    const n: Vec = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], length = Math.hypot(...n);
    return [1, -1].map((s) => ({ a, n: n.map((x) => s * x / length) as Vec })).filter((p) => all.every((q) => dot(sub(q, p.a), p.n) < .0005));
  });
  const out = new Map<string, number>();
  for (const { at, bone: name } of drawn(part, boneOf(thingOf(parts)) === bone.hand[0] ? "L" : "R").hand) {
    const gap = Math.max(...planes.map((p) => dot(sub(at, p.a), p.n))) * 100 / MODEL_PER_METRE;
    out.set(name, Math.min(gap, out.get(name) ?? Infinity));
  }
  return out;
}

it.each(people.flatMap((id) => (["seated", "standing"] as const).flatMap((posture) => (["drink", "give", "take"] as const).map((act) => ({ id, posture, act })))))(
  "$id, $posture, holds what they $act", ({ id, posture, act }) => {
    for (const t of act === "drink" ? [.8, 1.8, 2.7, 4] : act === "give" ? [.5, 1.1] : [1.5]) {
      const near = gaps(frame(id, posture, { act, t })), all = [...near.values()];
      expect(all.filter((gap) => gap < 1).length, "parts of the hand that touch it").toBeGreaterThan(4);
      // The last bones of the four fingers and the thumb: some of them close round it.
      expect(Math.min(...["55", "58", "61"].map((n) => near.get("finger" + n)!)), "the nearest fingertip").toBeLessThan(1);
      expect(Math.min(...all), "the deepest part of the hand in it").toBeGreaterThan(-3.3);
      expect(near.get("wristR"), "the wrist beside it").toBeGreaterThan(.5);
    }
  });

it.each(people.flatMap((id) => (["sofa", "table", "standing"] as const).map((place) => ({ id, place }))))("$id, $place, keeps hold of a thing at the end of the arm", ({ id, place }) => {
  for (const side of [-1, 1]) for (const apart of [1, 1.4, 1.8]) for (const act of ["give", "take"] as const) {
    const parts = () => frame(id, place, { act, t: act === "give" ? 3 : .8, other: "ben" }, 2, undefined, side * apart * MODEL_PER_METRE);
    // The first picture tells where the hands of the drawn character are.
    drawn(parts().find((p) => p.character)!);
    const near = gaps(parts());
    expect([...near.values()].filter((gap) => gap < 1).length, `${act} ${side * apart} m`).toBeGreaterThan(4);
  }
});

it.each(people.flatMap((id) => (["seated", "standing"] as const).map((posture) => ({ id, posture }))))("$id, $posture, sips at their own lips", ({ id, posture }) => {
  // The first picture tells where the lips of the drawn character are.
  drawn(frame(id, posture, { act: "drink", t: 2.1 }).find((p) => p.character)!);
  for (const t of [2.1, 2.7, 3]) {
    const parts = frame(id, posture, { act: "drink", t }), { teeth } = drawn(parts.find((p) => p.character)!), walls = pointsOf(thingOf(parts)).slice(0, 12);
    const middle = (k: 0 | 1): Vec => [0, 1, 2].map((i) => walls.reduce((s, f) => s + f[k]![i]!, 0) / walls.length) as Vec;
    const up = sub(middle(1), middle(0)), cm = 100 / MODEL_PER_METRE;
    expect(Math.min(...walls.map((f) => Math.hypot(...sub(f[1]!, teeth)))) * cm, "the rim at the teeth").toBeLessThan(3.2);
    expect(up[1] / Math.hypot(...up), "the cup tipped, not poured out").toBeGreaterThan(.75);
  }
});

it.each(people)("%s keeps the cup over the table after a sip", (id) => {
  for (const t of [3.9, 4.3, 4.6, 4.9, 5.2, 5.5]) {
    const parts = frame(id, "seated", { act: "drink", t }, 2, "eat");
    expect(Math.min(...pointsOf(thingOf(parts)).flat().map((p) => p[1])), "the foot of the cup").toBeGreaterThan(plateOf(parts));
  }
});

it.each(people)("%s lifts the fork from the plate to their own lips, and never past them", (id) => {
  const cm = 100 / MODEL_PER_METRE;
  const ways = Array.from({ length: 60 }, (_, i) => {
    const parts = frame(id, "seated", undefined, i * .4, "eat"), { teeth } = drawn(parts.find((p) => p.character)!), prongs = pointsOf(thingOf(parts)).slice(-5).flat();
    return { gap: Math.min(...prongs.map((p) => Math.hypot(...sub(p, teeth)))) * cm, over: Math.max(...prongs.map((p) => p[1] - teeth[1])) * cm, plate: Math.min(...prongs.map((p) => p[1] - plateOf(parts))) * cm };
  });
  expect(Math.min(...ways.map((w) => w.gap)), "at the lips").toBeLessThan(2.5);
  expect(Math.max(...ways.map((w) => w.over)), "above the lips").toBeLessThan(3);
  const plate = ways.map((w) => w.plate).sort((a, b) => a - b)[30]!;
  expect(plate, "most of the time on the food").toBeGreaterThan(0);
  expect(plate).toBeLessThan(5);
});

it.each(people)("%s keeps the other hand beside the plate while eating", (id) => {
  for (const tick of [2, 31, 62]) {
    const parts = frame(id, "seated", undefined, tick, "eat"), { hand } = drawn(parts.find((p) => p.character)!, "L");
    const plate = parts.find((p) => !p.character && (p.mesh.skin as { bone?: number } | undefined)?.bone === bone.prop)!;
    const rim = plate.mesh.faces.flatMap((f) => f.points.map((p) => placed(plate, skinPoint(p, bone.prop, bone.prop, plate.pose!)))), side = (k: 0 | 2) => rim.map((p) => p[k]);
    const middle = [Math.min(...side(0)) + Math.max(...side(0)), Math.min(...side(2)) + Math.max(...side(2))].map((v) => v / 2), radius = (Math.max(...side(0)) - Math.min(...side(0))) / 2;
    expect(Math.min(...hand.map(({ at }) => Math.hypot(at[0] - middle[0]!, at[2] - middle[1]!))) / radius, `at ${tick}`).toBeGreaterThan(.97);
  }
});

it.each(people)("%s keeps the elbow low to eat and to sip", (id) => {
  const under = (gesture: Gesture | undefined, tick: number): number => {
    const { rest, pose } = frame(id, "seated", gesture, tick, "eat").find((p) => p.character)!.character!;
    const [shoulder, elbow] = [bone.upperArm[1]!, bone.forearm[1]!].map((b) => skinPoint(rest.joints[b]!, b, b, pose!)) as [Vec, Vec];
    return (shoulder[1] - elbow[1]) / Math.hypot(...sub(shoulder, elbow));
  };
  for (let tick = 0; tick < 24; tick += .4) expect(under(undefined, tick), "eats at " + tick).toBeGreaterThan(.5);
  for (const t of [1, 1.8, 2.4, 3, 4]) expect(under({ act: "drink", t }, 2), "sips at " + t).toBeGreaterThan(.6);
});
