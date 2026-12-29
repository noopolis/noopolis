// The trims of Roman dress on an authored body (look-authored-person.ts): belt, stripes, sash, cloak, apron, armour. Each
// piece is laid on the drawn cloth: a ray from inside the body finds the cloth, and the piece takes the cloth's own place
// and bones there. So it lies on every build, and bends with the tunic when its wearer sits, walks or stretches.
import type { OutfitId } from "@noopolis/model";
import { bone, type Triple } from "../layout/index.ts";
import { weightedPart, type AuthoredPerson } from "./look-authored-person.ts";
import type { DrawnPart, Weights } from "./look-person-lap.ts";
import type { CityMesh } from "./city-mesh.ts";
import { shell, tinted, type Material, type MeshSink } from "./look-kit.ts";
import { periodStyle, type PeriodStyle } from "./look-person-period.ts";
import { surfaceLight } from "./robot-body-geometry.ts";

type Ray = readonly [from: Triple, along: Triple];
interface Spot { at: Triple; out: Triple; bones: readonly [number, number] }

const cross = (a: Triple, b: Triple): Triple => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const less = (a: readonly number[], b: readonly number[]): Triple => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
const dot = (a: Triple, b: Triple): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: Triple): Triple => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** The bones of three corners, each with its share, as the two that pull most. */
function mixBones(pairs: readonly (readonly [number, number])[], share: Triple): readonly [number, number] {
  const pull = new Map<number, number>(), add = (b: number, w: number): void => { pull.set(b, (pull.get(b) ?? 0) + w); };
  pairs.forEach(([first, second], i) => {
    const b = Math.floor(second), w = second - b;
    add(first, share[i]! * (1 - w));
    add(b, share[i]! * w);
  });
  const [[a, wa], [b, wb] = [a, 0]] = [...pull].sort((p, q) => q[1] - p[1]) as [[number, number], [number, number]?];
  return [a, b + Math.min(.995, wb / (wa + wb))];
}

/** Where a ray from inside the body leaves the cloth of `parts`, `lift` off it, in the pose the parts are drawn in: the
 * outermost of its layers, or for a `limb` the first, since the next is the other arm or leg. One toga sends hundreds of
 * rays through thousands of faces while the camera turns, so the search runs on plain numbers and makes no lists. */
function outermost(parts: readonly DrawnPart[], [[fx, fy, fz], along]: Ray, lift: number, limb: boolean): Spot | undefined {
  const [dx, dy, dz] = along;
  let best = limb ? Infinity : 0, hit: DrawnPart | undefined, first = 0, su = 0, sv = 0;
  for (const part of parts) {
    const { positions: p, indices } = part.source;
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i]! * 3, b = indices[i + 1]! * 3, c = indices[i + 2]! * 3, ax = p[a]!, ay = p[a + 1]!, az = p[a + 2]!;
      const bx = p[b]! - ax, by = p[b + 1]! - ay, bz = p[b + 2]! - az, cx = p[c]! - ax, cy = p[c + 1]! - ay, cz = p[c + 2]! - az;
      const hx = dy * cz - dz * cy, hy = dz * cx - dx * cz, hz = dx * cy - dy * cx, det = bx * hx + by * hy + bz * hz;
      if (Math.abs(det) < 1e-10) continue;
      const sx = fx - ax, sy = fy - ay, sz = fz - az, u = (sx * hx + sy * hy + sz * hz) / det;
      if (u < -1e-6) continue;
      const qx = sy * bz - sz * by, qy = sz * bx - sx * bz, qz = sx * by - sy * bx, v = (dx * qx + dy * qy + dz * qz) / det;
      if (v < -1e-6 || u + v > 1 + 1e-6) continue;
      const t = (cx * qx + cy * qy + cz * qz) / det;
      if (t <= 0 || (limb ? t >= best : t <= best)) continue;
      best = t; hit = part; first = i; su = u; sv = v;
    }
  }
  if (!hit) return undefined;
  const { source: { positions: p, indices }, mesh } = hit, face = mesh.faces[first / 3]!.points, buffer = mesh.skin!.buffer!, share: Triple = [1 - su - sv, su, sv];
  const [a, b, c] = [0, 1, 2].map((k): Triple => { const v = indices[first + k]! * 3; return [p[v]!, p[v + 1]!, p[v + 2]!]; }) as [Triple, Triple, Triple];
  // The way out of the cloth where it is drawn; a corner's bones sit in the buffer in face order.
  const sign = dot(cross(less(b, a), less(c, a)), along) < 0 ? -1 : 1;
  const out = unit(cross(less(face[1]!, face[0]!), less(face[2]!, face[0]!))).map((v) => v * sign) as Triple;
  const at = [0, 1, 2].map((k) => share.reduce((sum, w, n) => sum + w * face[n]![k]!, 0) + out[k]! * lift) as Triple;
  return { at, out, bones: mixBones([0, 1, 2].map((n) => [buffer[(first + n) * 2]!, buffer[(first + n) * 2 + 1]!] as const), share) };
}

const round = (y: number, angle: number, x = 0, z = 0): Ray => [[x, y, z], [Math.cos(angle), 0, Math.sin(angle)]];
const ahead = (y: number, z: number, side = 1): Ray => [[0, y, z], [side, 0, 0]];
const wave = (i: number, n: number): number => (i / n) * Math.PI * 2;

/** Everything `outfit` adds to an authored body, as one part on the body's own skeleton. */
export function periodCloth(art: AuthoredPerson, key: string, outfit: OutfitId, sitting: boolean, fine: boolean): CityMesh | undefined {
  const s = periodStyle(outfit);
  return s && weightedPart(`${key}/period-cloth/${outfit}`, art.skin, (sink, weights) => { draw(sink, weights, art, s, sitting, fine); });
}

function draw(sink: MeshSink, weights: Weights, art: AuthoredPerson, s: PeriodStyle, sitting: boolean, fine: boolean): void {
  const named = (...names: string[]): DrawnPart[] => names.flatMap((name) => art.drawn.get(name) ?? []);
  const cloth = [...named("dress", "skirt"), art.drawn.get("torso")!], arms = named("arms", "arms-long"), legs = named("legs"), n = fine ? 32 : 16;
  const lay = (a: Spot, b: Spot, c: Spot, paint: Material): void => {
    // Wound as the kit winds its bodies, so the light falls on the outside of the cloth.
    const flip = dot(cross(less(b.at, a.at), less(c.at, a.at)), a.out) > 0, three = flip ? [a, c, b] : [a, b, c];
    for (const p of three) weights.set(p.at, p.bones);
    sink.face(three.map((p) => p.at), paint, surfaceLight(three[0]!.at, three[1]!.at, three[2]!.at));
  };
  /** A band between two edges, `steps` long: each edge is a line of rays. */
  const band = (over: readonly DrawnPart[], steps: number, one: (t: number) => Ray, two: (t: number) => Ray, paint: Material, lift = .006, limb = false, upper = over): void => {
    const spot = (ray: Ray, on = over): Spot | undefined => {
      const found = outermost(on, ray, lift, limb);
      // Nothing worn on the trunk goes through the seat.
      if (found && sitting && !limb) found.at[1] = Math.max(art.skin.rest.seat, found.at[1]);
      return found;
    };
    const row = (t: number): [Spot | undefined, Spot | undefined] => [spot(one(t)), spot(two(t), upper)];
    let [a, b] = row(0);
    for (let i = 1; i <= steps; i++) {
      const [c, d] = row(i / steps);
      if (a && b && c) lay(a, b, c, paint);
      if (b && c && d) lay(b, d, c, paint);
      [a, b] = [c, d];
    }
  };
  const ring = (over: readonly DrawnPart[], low: number, high: number, paint: Material, lift?: number, x = 0, z = 0): void =>
    band(over, n, (t) => round(low, wave(t, 1), x, z), (t) => round(high, wave(t, 1), x, z), paint, lift, over !== cloth);
  // What is worn over the belt clears it and the blouse, also where the plainer body has long flat faces.
  const clear = fine ? .021 : .026, down = fine ? 18 : 9, hem = s.garment === "skirt" ? .27 : .225;

  // The tunic blouses over where the skirt joins and closes on the waist above; a belt holds it there. A lap has its own folds.
  if (s.garment === "dress" && !sitting) {
    ring(cloth, .496, .545, tinted, .005);
    band(cloth, n, (t) => round(.545, wave(t, 1)), (t) => round(.575, wave(t, 1)), tinted, .005, false, named("torso"));
  }
  // Someone who sits folds at the hips, so it shows at the waist above.
  if (s.belt) { const low = sitting ? .55 : .484; ring(cloth, low, low + .028, s.belt, .009); }
  if (s.loinBelt) ring(cloth, .47, .515, s.loinBelt, .009);
  if (s.clavus) for (const side of [-1, 1]) band(cloth, down, (t) => ahead(.755 - (.755 - hem) * t, side * .038 - .009), (t) => ahead(.755 - (.755 - hem) * t, side * .038 + .009), s.clavus, .0105);
  if (s.apron) {
    const y = (t: number): number => .66 - .4 * t, half = .066;
    // Across the front in strips, so it lies round the body.
    for (let i = 0; i < 6; i++) band(cloth, down, (t) => ahead(y(t), -half + (half * i) / 3), (t) => ahead(y(t), -half + (half * (i + 1)) / 3), s.apron, .017);
  }
  if (s.toga) {
    // One loop over the left shoulder and under the right arm to the hip, in the plane that leans that way.
    const lean = 1.02, sin = Math.sin(lean), cos = Math.cos(lean), wide = .09, strips = 5;
    const loop = (off: number) => (t: number): Ray => {
      const turn = wave(t, 1), side = Math.sin(turn);
      return [[0, .625 + cos * off, -.004 + sin * off], [Math.cos(turn), -sin * side, cos * side]];
    };
    for (let i = 0; i < strips; i++) band(cloth, 40, loop(-wide / 2 + (wide * i) / strips), loop(-wide / 2 + (wide * (i + 1)) / strips), s.toga, clear);
    if (s.border) band(cloth, 40, loop(wide / 2 - .014), loop(wide / 2), s.border, clear + .003);
  }
  if (s.mantle) {
    // A cloak round the neck and over both shoulders, drawn across the breast, hanging behind; seated it ends on the seat.
    const end = sitting ? .43 : .3, y = (t: number): number => .7 - (.7 - end) * t;
    const over = (share: number) => (t: number): Ray => {
      const turn = wave(t, 1), fore = Math.max(0, Math.cos(turn)), low = -.1 - fore * (.12 - .45 * Math.sin(turn)), up = low + (1.08 - low) * share;
      return [[0, .7, 0], [Math.cos(turn) * Math.cos(up), Math.sin(up), Math.sin(turn) * Math.cos(up)]];
    };
    for (let i = 0; i < 4; i++) band(cloth, 32, over(i / 4), over((i + 1) / 4), s.mantle, clear);
    // A hair off the middle: a ray along the seam of the body's two halves falls between them.
    for (let i = 0; i < 8; i++) band(cloth, 24, (t) => ahead(y(t), -.099 + .025 * i, -1), (t) => ahead(y(t), -.074 + .025 * i, -1), s.mantle, clear);
  }
  if (s.bulla) band(cloth, 1, (t) => ahead(.655 - .03 * t, -.013), (t) => ahead(.655 - .03 * t, .013), s.bulla, .012);
  if (s.greaves) for (const side of [-1, 1]) for (const [low, high] of [[.08, .14], [.14, .2]] as const) ring(legs, low, high, s.greaves, .008, .006, side * .051);
  if (s.armGuard) for (const [low, high] of [[.47, .54], [.54, .61], [.61, .68]] as const) ring(arms, low, high, s.armGuard, .008, .004, (s.shoulderGuard ? -1 : 1) * .118);
  if (s.shoulderGuard) for (const [low, high] of [[.67, .71], [.71, .745]] as const) ring(arms, low, high, s.shoulderGuard, .016, -.006, -.118);
  if (s.bucket && !sitting) {
    const [x, y, z] = art.skin.rest.joints[bone.hand[1]!]!, before = new Set(weights.keys());
    const three: MeshSink = Object.create(sink) as MeshSink;
    three.face = (points, paint, light) => {
      for (let i = 1; i + 1 < points.length; i++) {
        const corners = [points[0]!, points[i]!, points[i + 1]!];
        for (const p of corners) if (!before.has(p)) weights.set(p, [bone.hand[1]!, bone.hand[1]!]);
        sink.face(corners, paint, light);
      }
    };
    shell(three, "y", [[x + .015, y - .24, z, .038, .038], [x + .015, y - .11, z, .048, .048]], s.bucket, 8, .9);
  }
}
