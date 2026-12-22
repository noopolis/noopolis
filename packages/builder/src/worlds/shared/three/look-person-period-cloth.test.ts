// What a Roman wears over the tunic lies on the cloth and bends with its wearer, seated or standing, at every distance,
// and someone who sits touches the seat without going into it.
import assert from "node:assert/strict";
import { beforeAll, test } from "vitest";
import { romanPeriodOutfits, type OutfitId } from "@noopolis/model";
import { bone, robotSeatHeight } from "../layout/index.ts";
import { preloadBodyModels } from "./body-models.ts";
import type { CityMesh } from "./city-mesh.ts";
import { restingPose, restPlaceOf } from "./body-rest-acting.ts";
import { dressPeriodPerson, hasPersonPeriodHead } from "./look-person-period.ts";
import { personModel } from "./look-people.ts";
import { personOf } from "./look-person-traits.ts";

type V = readonly number[];
const levels = ["mid", "near", "close"] as const, poses = ["seated", "standing"] as const;
/** Map metres a model unit of a person of scale 1 spans in Pompeii's streets. */
const METRES = .5875 * 2.4;
/** The furthest a fold may stand off the cloth, in model units: the few faces of the far body bridge its waist. */
const off = (level: (typeof levels)[number]): number => level === "mid" ? .075 : .045;

beforeAll(async () => { await preloadBodyModels(["people-near", "people-mid"]); });

const dressed = (outfit: OutfitId, pose: (typeof poses)[number], id = "walker.1"): ReturnType<typeof personModel> => personModel(id, false, pose, { period: outfit });
const corners = (mesh: CityMesh): V[] => mesh.faces.flatMap((face) => face.points as V[]);

/** How far a point is from a triangle. */
function gap(p: V, a: V, b: V, c: V): number {
  const less = (u: V, v: V): number[] => u.map((n, i) => n - v[i]!), dot = (u: V, v: V): number => u.reduce((sum, n, i) => sum + n * v[i]!, 0);
  const line = (u: V, v: V): number => {
    const uv = less(v, u), t = Math.max(0, Math.min(1, dot(less(p, u), uv) / (dot(uv, uv) || 1)));
    return Math.hypot(...less(p, u.map((n, i) => n + uv[i]! * t)));
  };
  const ab = less(b, a), ac = less(c, a), ap = less(p, a), d = [dot(ab, ab), dot(ab, ac), dot(ac, ac), dot(ap, ab), dot(ap, ac)] as const;
  const area = d[0] * d[2] - d[1] * d[1], v = (d[2] * d[3] - d[1] * d[4]) / area, w = (d[0] * d[4] - d[1] * d[3]) / area;
  if (area > 1e-14 && v >= 0 && w >= 0 && v + w <= 1) return Math.hypot(...ap.map((n, i) => n - v * ab[i]! - w * ac[i]!));
  return Math.min(line(a, b), line(b, c), line(c, a));
}

test("stripes, belts, togas, cloaks and aprons lie on the cloth, seated and standing, near and far", () => {
  for (const outfit of romanPeriodOutfits) for (const pose of poses) for (const level of levels) {
    const under = dressed(outfit, pose)[level], OFF = off(level), worn = [under.at(hasPersonPeriodHead(outfit) ? -2 : -1)!];
    const body = under.filter((mesh) => !worn.includes(mesh)).flatMap((mesh) => mesh.faces.map(({ points }) => ({
      points: points as V[], low: [0, 1, 2].map((k) => Math.min(...points.map((q) => q[k]!)) - OFF), high: [0, 1, 2].map((k) => Math.max(...points.map((q) => q[k]!)) + OFF),
    })));
    for (const mesh of worn) {
      const points = corners(mesh).filter((p) => p[1]! < .77 && p[1]! > .1), step = Math.max(1, Math.floor(points.length / 60));
      for (let i = 0; i < points.length; i += step) {
        const p = points[i]!;
        const near = body.some(({ points: [a, b, c, d], low, high }) => p.every((n, k) => n > low[k]! && n < high[k]!)
          && (gap(p, a!, b!, c!) < OFF || (d && gap(p, a!, c!, d) < OFF)));
        assert.ok(near, `${outfit}, ${pose}, ${level}: a piece hangs over ${(OFF * METRES * 100).toFixed(1)} cm off the cloth at ${p.map((n) => n.toFixed(2)).join(" ")}`);
      }
    }
  }
}, 60_000);

test("a belt goes with the hips and the legs, never with an arm", () => {
  for (const pose of poses) for (const level of ["near", "close"] as const) {
    const belt = dressed("tunica-citizen", pose)[level].at(-1)!, buffer = belt.skin?.buffer;
    assert.ok(buffer, "the trims are skinned point by point");
    const arms = new Set<number>([...bone.upperArm, ...bone.forearm, ...bone.hand]);
    for (let i = 0; i < buffer.length; i += 2) assert.ok(!arms.has(buffer[i]!) && !arms.has(Math.floor(buffer[i + 1]!)), `${pose}, ${level}: an arm pulls the belt`);
  }
});

test("someone who sits rests on the seat: at most a centimetre over it (two for the plain far body), nothing in it", () => {
  for (const outfit of romanPeriodOutfits) for (let i = 0; i < 6; i++) for (const level of levels) {
    const model = dressed(outfit, "seated", `walker.${i}`);
    const under = model[level].flatMap(corners).filter((p) => p[0]! < .16 && p[0]! > -.1 && p[1]! > .2).map((p) => p[1]!);
    const over = (Math.min(...under) * model.scale - robotSeatHeight) * METRES * 100;
    assert.ok(over > -.05 && over < (level === "mid" ? 2 : 1), `${outfit}, ${level}, walker ${i}: ${over.toFixed(2)} cm over the seat`);
  }
});

test("on a stone step the soles stand on the tread below, not in it, and the tunic covers the raised thighs", () => {
  for (const treadM of [.26, .34, .42]) for (let i = 0; i < 8; i++) for (const t of [0, 90, 200]) {
    const model = dressed("tunica-opifex", "seated", `walker.${i}`), legs = model.close[2]!;
    const place = restPlaceOf("seated", { kind: "chair", step: treadM / METRES }, model.scale)!, { pose } = restingPose(legs.skin, `walker.${i}`, place, t, undefined, () => false, false)!;
    const posed = (mesh: CityMesh): V[] => corners(mesh).map((p, v) => {
      const buffer = mesh.skin!.buffer!, second = Math.floor(buffer[v * 2 + 1]!), share = buffer[v * 2 + 1]! - second, bones = [[buffer[v * 2]!, 1 - share], [second, share]] as const;
      return [0, 1, 2].map((axis) => bones.reduce((sum, [b, w]) => sum + w * [...p, 1].reduce((n, c, k) => n + c * pose[b * 12 + axis * 4 + k]!, 0), 0));
    });
    const leg = posed(legs), over = (Math.min(...leg.map((p) => p[1]!)) * model.scale - robotSeatHeight) * METRES * 100 + treadM * 100;
    const toe = Math.max(...leg.map((p) => p[0]!)) * model.scale * METRES;
    assert.ok(Math.abs(over) < 1, `walker ${i} on a step of ${treadM} m: the soles ${over.toFixed(1)} cm over the tread`);
    assert.ok(toe < .72, `walker ${i}: the toes reach ${toe.toFixed(2)} m, into the row below`);
    // All along the thigh the highest thing on either side is cloth.
    const between = (all: V[]): V[] => all.flatMap((a, k) => (k % 3 ? [] : [[.5, .5], [.5, 0], [0, .5], [.34, .33], [.75, .2], [.2, .75], [.05, .2], [.2, .05]].map(([q = 0, r = 0]) => a.map((n, axis) => n + q * (all[k + 1]![axis]! - n) + r * (all[k + 2]![axis]! - n)))));
    const cloth = model.close.filter((mesh) => mesh !== legs && mesh.skin?.buffer).flatMap(posed).concat(between(model.close.filter((mesh) => mesh !== legs && mesh.skin?.buffer).flatMap(posed))), lap = (list: V[], side: number, from: number): number => Math.max(...list.filter((p) => p[0]! > from && p[0]! < from + .03 && p[2]! * side > .02 && p[2]! * side < .07).map((p) => p[1]!));
    for (const side of [-1, 1]) for (const from of [.04, .06, .08, .1, .12]) assert.ok(lap(leg, side, from) < lap(cloth, side, from), `walker ${i} on a step of ${treadM} m: a bare thigh over the tunic at ${from}: ${lap(leg, side, from).toFixed(3)} over ${lap(cloth, side, from).toFixed(3)}`);
  }
});

test("people in period dress have the skin and hair of the Bay of Naples: weathered skin, and hair no fairer than brown unless it is grey", () => {
  const channels = (packed: number): number[] => [packed >> 16 & 255, packed >> 8 & 255, packed & 255];
  for (let i = 0; i < 400; i++) {
    const person = dressPeriodPerson(personOf(`walker.${i}`, false), "tunica-citizen"), skin = channels(person.palette[0]!), hair = channels(person.palette[1]!);
    assert.ok(skin[0]! <= 220 && skin[2]! <= 150, `skin ${skin.join()} of walker.${i}`);
    const grey = Math.max(...hair) - Math.min(...hair) < 30;
    assert.ok(Math.max(...hair) <= (grey ? 205 : 140), `hair ${hair.join()} of walker.${i}`);
  }
});

test("a woman's mantle covers her head and falls behind her face, at any distance", () => {
  for (const level of levels) for (const id of ["walker.1", "walker.5"]) {
    const points = corners(dressed("tunica-femina", "standing", id)[level].at(-1)!), reach = (axis: number): number => Math.max(...points.map((p) => p[axis]!));
    assert.ok(Math.min(...points.map((p) => p[1]!)) < .84 && reach(1) > .98, `${level}, ${id}: the mantle covers the head`);
    // The brow is at .08 and more in front of the middle of the head.
    assert.ok(reach(0) < .07, `${level}, ${id}: cloth ${reach(0).toFixed(3)} forward, over the brow and the eyes`);
  }
});

test("the light falls on the outside of the lap and of what is worn over the tunic, as on the body", () => {
  const { near, close } = dressed("tunica-opifex", "seated");
  for (const model of [near, close]) for (const mesh of [model.at(-1)!, model.at(-3)!]) {
    let inward = 0, all = 0;
    for (const { points: [a, b, c] } of mesh.faces as { points: V[] }[]) {
      if (a![1]! > .6 || Math.hypot(a![0]!, a![2]!) < .05) continue;
      const u = a!.map((n, i) => b![i]! - n), v = a!.map((n, i) => c![i]! - n);
      const across = (u[1]! * v[2]! - u[2]! * v[1]!) * a![0]! + (u[0]! * v[1]! - u[1]! * v[0]!) * a![2]!;
      if (Math.abs(across) > 1e-9) { all++; inward += +(across < 0); }
    }
    assert.ok(all > 20 && inward / all > .7, `${inward} of ${all} faces are wound as the body's`);
  }
});

test("a tunic is closed between the knees of someone who sits", () => {
  for (const level of ["near", "close"] as const) for (const id of ["walker.1", "walker.5"]) {
    const lap = dressed("tunica-servus", "seated", id)[level].at(-3)!, front = Math.max(...corners(lap).map((p) => p[0]!));
    // Straight in from the front, between the knees: the cloth stops the eye within a hand of the hem.
    const seat = Math.min(...corners(lap).map((p) => p[1]!));
    for (const y of [seat + .06, seat + .1]) {
      let first = -Infinity;
      for (const { points: [a, b, c] } of lap.faces as { points: V[] }[]) {
        const det = (b![1]! - a![1]!) * (c![2]! - a![2]!) - (b![2]! - a![2]!) * (c![1]! - a![1]!);
        if (Math.abs(det) < 1e-12) continue;
        const u = ((y - a![1]!) * (c![2]! - a![2]!) - (.001 - a![2]!) * (c![1]! - a![1]!)) / det, v = ((b![1]! - a![1]!) * (.001 - a![2]!) - (b![2]! - a![2]!) * (y - a![1]!)) / det;
        if (u >= 0 && v >= 0 && u + v <= 1) first = Math.max(first, a![0]! + u * (b![0]! - a![0]!) + v * (c![0]! - a![0]!));
      }
      assert.ok(front - first < .08, `${level}, ${id}: at ${y.toFixed(2)} the eye goes ${(front - first).toFixed(2)} under the tunic`);
    }
  }
});

test("no belt or tunic shows through the back of a mantle or a toga", () => {
  for (const level of ["near", "close"] as const) for (const outfit of ["stola-palla", "toga"] as const) for (const id of ["walker.1", "walker.5", "walker.8"]) {
    const model = dressed(outfit, "standing", id)[level], over = model.at(hasPersonPeriodHead(outfit) ? -2 : -1)!;
    const all = model.flatMap((mesh) => mesh.faces.flatMap((face) => face.points.slice(2).map((_, i) => ({ mesh, tri: [face.points[0]!, face.points[i + 1]!, face.points[i + 2]!] as V[] }))));
    const bare: string[] = [];
    let count = 0;
    // A tint (no green) is the tunic's own cloth; the drape has a colour of its own.
    for (const face of over.faces.filter((each) => each.paint.rgb[1] > 0)) for (const corner of face.points) {
      // Between the middle of the face and each of its corners.
      const [x, y, z] = [0, 1, 2].map((k) => .4 * corner[k]! + .6 * face.points.reduce((sum, p) => sum + p[k]!, 0) / face.points.length) as [number, number, number];
      if (x > -.03 || Math.abs(z) > .08 || y < .4 || y > .68) continue;
      count++;
      // The hindmost cloth at this place: what an eye behind the wearer sees.
      let last = 0, seen: (typeof all)[number] | undefined;
      for (const each of all) {
        const [a, b, c] = each.tri as [V, V, V], det = (b[1]! - a[1]!) * (c[2]! - a[2]!) - (b[2]! - a[2]!) * (c[1]! - a[1]!);
        if (Math.abs(det) < 1e-12) continue;
        const u = ((y - a[1]!) * (c[2]! - a[2]!) - (z - a[2]!) * (c[1]! - a[1]!)) / det, v = ((b[1]! - a[1]!) * (z - a[2]!) - (b[2]! - a[2]!) * (y - a[1]!)) / det;
        const deep = a[0]! + u * (b[0]! - a[0]!) + v * (c[0]! - a[0]!);
        if (u >= 0 && v >= 0 && u + v <= 1 && deep < last - 1e-9) { last = deep; seen = each; }
      }
      if (seen && seen.mesh !== over) bare.push(`${y.toFixed(2)} ${z.toFixed(2)}`);
    }
    assert.ok(count > 20, `${outfit}, ${level}: ${count} faces on the back`);
    assert.equal(bare.length, 0, `${outfit}, ${level}, ${id}: bare at ${bare.join(", ")}`);
  }
});
