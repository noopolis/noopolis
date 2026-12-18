// The core of each junction where three or more carriageway arms meet: the sharp-cornered area between the arms'
// mouths, each mouth standing where that arm's kerb return ends and the plain street begins. One model for every
// city, shared by everything drawn at a junction: the kerb-return fillets, the lane paint and cycle lanes that stop
// at the mouths, the kerb faces that hand over to the curved return, and the crossings and stop lines set just
// outside. Pure geometry, no map data.
import { ringHolds, type Point2 } from "../../../shared/layout/index.ts";

/** What the core needs of an arm: its heading away from the junction, carriageway half-width, the length of its
 *  first segment, whether it has a sidewalk on its counter-clockwise and clockwise sides (and the map says so),
 *  whether its way runs away from the junction, and its carriageway's height and one-way flag. */
export interface CoreArm {
  readonly heading: Point2;
  readonly angle: number;
  readonly effectiveHalf: number;
  readonly segLen: number;
  readonly ccw: boolean;
  readonly cw: boolean;
  readonly mapped: boolean;
  readonly forward: boolean;
  readonly profile: { readonly y: number; readonly oneway: boolean; readonly drivable: boolean };
}

/** The kerb return rounding the corner between two arms: a circle of radius r about `centre` from the tangent
 *  point on arm a (`tanA` along it) to the one on arm b. */
export interface CornerFillet { centre: Point2; r: number; angA: number; dAng: number; tanA: number; tanB: number }

/** The inner corner between an arm and the next counter-clockwise: where their kerb lines cross (`ta` along a,
 *  `tb` along b) and its fillet, if one fits. */
export interface InnerCorner { corner: Point2; ta: number; tb: number; fillet: CornerFillet | null }

export interface JunctionCore<A extends CoreArm = CoreArm> {
  readonly at: Point2;
  readonly arms: readonly A[];
  // Along each arm, where its mouth stands: the larger of its two sides'.
  readonly mouths: readonly number[];
  // The inner corner between arm i and arm i + 1 (null where the gap is straight or turns outward).
  readonly corners: readonly (InnerCorner | null)[];
  // Along each arm, where its two kerbs (clockwise, counter-clockwise side) meet the outline.
  readonly sides: readonly (readonly [number, number])[];
  // The carriageways' own outline, mouth to mouth, round the sharp kerb corners.
  readonly road: readonly Point2[];
  // Its convex hull: the junction, which paint, cycle lanes and crossings stay out of.
  readonly ring: readonly Point2[];
  // Round each kerb return, the sharp corner it cuts and the straight kerbs up to its tangent points, which the
  // return's own kerb replaces.
  readonly zones: readonly (readonly Point2[])[];
  // Subset of `zones` where both bordering arms carry sidewalks so drawInnerFillet actually builds a curved return.
  readonly kerbedZones: readonly (readonly Point2[])[];
  readonly box: readonly [number, number, number, number];
  // A link: the short stretch of street between two junctions' mouths, part of one larger junction (no arms).
  readonly link?: true;
}

// Gaps between arms (radians): below STRAIGHT an inner corner, within STRAIGHT_SPREAD of a half turn the far kerb of
// a through street.
const STRAIGHT = Math.PI - 0.15, STRAIGHT_SPREAD = 0.35;

const gapOf = (a: CoreArm, b: CoreArm): number => {
  let gap = b.angle - a.angle;
  if (gap <= 0) gap += 2 * Math.PI;
  return gap;
};

/** The inner corner between arm a and arm b (b next counter-clockwise) and the fillet of radius up to the city's
 *  kerb radius that rounds it, fitted to the arms' lengths. */
export function innerCorner(at: Point2, a: CoreArm, b: CoreArm, gap: number, kerbRadiusU: number): InnerCorner | null {
  const ha = a.effectiveHalf, hb = b.effectiveHalf;
  const det = a.heading[0] * b.heading[1] - a.heading[1] * b.heading[0];
  if (det <= 0.15) return null;
  const pax = at[0] - a.heading[1] * ha, paz = at[1] + a.heading[0] * ha;
  const pbx = at[0] + b.heading[1] * hb, pbz = at[1] - b.heading[0] * hb;
  const rx = pbx - pax, rz = pbz - paz;
  const ta = (rx * b.heading[1] - rz * b.heading[0]) / det;
  const tb = (rx * a.heading[1] - rz * a.heading[0]) / det;
  if (ta < -0.05 || tb < -0.05) return null;
  const cx = pax + a.heading[0] * ta, cz = paz + a.heading[1] * ta;
  const corner: Point2 = [cx, cz];
  const availA = Math.max(0, a.segLen * 0.72 - Math.max(0, ta));
  const availB = Math.max(0, b.segLen * 0.72 - Math.max(0, tb));
  const halfGap = gap / 2;
  const localR = Math.min(kerbRadiusU, Math.max(1.15, 0.55 * (ha + hb)));
  const r = Math.min(localR, Math.min(availA, availB) * Math.tan(halfGap));
  const spandrel = r * (1 / Math.sin(halfGap) - 1);
  if (r < 0.22 || spandrel < 0.08) return { corner, ta, tb, fillet: null };
  let bx = a.heading[0] + b.heading[0], bz = a.heading[1] + b.heading[1];
  const bl = Math.hypot(bx, bz) || 1;
  bx /= bl; bz /= bl;
  const toCentre = r / Math.sin(halfGap), dTan = r / Math.tan(halfGap);
  const ox = cx + bx * toCentre, oz = cz + bz * toCentre;
  const tax = cx + a.heading[0] * dTan, taz = cz + a.heading[1] * dTan;
  const tbx = cx + b.heading[0] * dTan, tbz = cz + b.heading[1] * dTan;
  const angA = Math.atan2(taz - oz, tax - ox), angB = Math.atan2(tbz - oz, tbx - ox);
  const dAng = Math.atan2(Math.sin(angB - angA), Math.cos(angB - angA));
  return { corner, ta, tb, fillet: { centre: [ox, oz], r, angA, dAng, tanA: ta + dTan, tanB: tb + dTan } };
}

/** The pieces a kerb return is drawn in. */
export const FILLET_STEPS = 8;

/** Points along a fillet's arc at a radius (its own by default), from arm a's side to arm b's. */
export function filletArc(fillet: CornerFillet, steps: number, radius = fillet.r): Point2[] {
  const { centre: [ox, oz], angA, dAng } = fillet, arc: Point2[] = [];
  for (let k = 0; k <= steps; k++) {
    const angle = angA + (dAng * k) / steps;
    arc.push([ox + Math.cos(angle) * radius, oz + Math.sin(angle) * radius]);
  }
  return arc;
}

/** The core of a junction of three or more arms (sorted by angle), or null for fewer. */
export function junctionCore<A extends CoreArm>(at: Point2, arms: readonly A[], kerbRadiusU: number): JunctionCore<A> | null {
  const n = arms.length;
  if (n < 3) return null;
  let maxHalf = 0;
  for (const arm of arms) maxHalf = Math.max(maxHalf, arm.effectiveHalf);
  // A sharp merge's kerb lines cross far out; past this a mouth stops growing.
  const cap = 2.5 * maxHalf + kerbRadiusU;
  const ccwSide = new Array<number>(n).fill(0), cwSide = new Array<number>(n).fill(0);
  const straight = new Array<boolean>(n).fill(false), corners: (InnerCorner | null)[] = new Array<InnerCorner | null>(n).fill(null);
  // A fillet's tangent point is where its kerb return starts, however far; a bare corner stops at the cap.
  const limit = (arm: CoreArm, t: number, filleted: boolean): number => Math.max(0, Math.min(t, filleted ? Infinity : cap, arm.segLen));
  for (let i = 0; i < n; i++) {
    const a = arms[i]!, j = (i + 1) % n, b = arms[j]!, gap = gapOf(a, b);
    if (gap < STRAIGHT) {
      const corner = innerCorner(at, a, b, gap, kerbRadiusU);
      if (!corner) continue;
      corners[i] = corner;
      ccwSide[i] = limit(a, corner.fillet ? corner.fillet.tanA : corner.ta, !!corner.fillet);
      cwSide[j] = limit(b, corner.fillet ? corner.fillet.tanB : corner.tb, !!corner.fillet);
    } else if (gap <= Math.PI + STRAIGHT_SPREAD) {
      straight[i] = true;
    }
  }
  const mouths = arms.map((arm, i) => {
    const mouth = Math.max(ccwSide[i]!, cwSide[i]!);
    if (mouth > 0) return mouth;
    let other = 0;
    arms.forEach((o, k) => { if (k !== i) other = Math.max(other, o.effectiveHalf); });
    return Math.min(other, arm.segLen);
  });
  // A through street's far kerb runs straight across: both arms' sides there take their mouths.
  for (let i = 0; i < n; i++) {
    if (!straight[i]) continue;
    const j = (i + 1) % n;
    ccwSide[i] = mouths[i]!;
    cwSide[j] = mouths[j]!;
  }
  const road: Point2[] = [], zones: Point2[][] = [], kerbedZones: Point2[][] = [];
  for (let i = 0; i < n; i++) {
    const { heading: [hx, hz], effectiveHalf: half } = arms[i]!;
    const cw = cwSide[i]!, ccw = ccwSide[i]!;
    road.push([at[0] + hx * cw + hz * half, at[1] + hz * cw - hx * half], [at[0] + hx * ccw - hz * half, at[1] + hz * ccw + hx * half]);
    const corner = corners[i];
    if (!corner) continue;
    road.push(corner.corner);
    const fillet = corner.fillet;
    if (!fillet) continue;
    const b = arms[(i + 1) % n]!, [bx, bz] = b.heading, [ox, oz] = fillet.centre, [cx, cz] = corner.corner;
    const out = Math.hypot(cx - ox, cz - oz) || 1, push = Math.min(1, 0.15 / Math.max(0.15, Math.sin(gapOf(arms[i]!, b) / 2)));
    // A kite from the return's centre over the corner into the road, its wings a little inside both kerbs.
    const wing = half - 0.1, wingB = b.effectiveHalf - 0.1;
    const zone: Point2[] = [[ox, oz], [at[0] + hx * fillet.tanA - hz * wing, at[1] + hz * fillet.tanA + hx * wing],
      [cx + ((cx - ox) / out) * push, cz + ((cz - oz) / out) * push], [at[0] + bx * fillet.tanB + bz * wingB, at[1] + bz * fillet.tanB - bx * wingB]];
    zones.push(zone);
    if (arms[i]!.ccw && b.cw) kerbedZones.push(zone);
  }
  const ring = convexHull(road);
  let l = Infinity, r = -Infinity, near = Infinity, far = -Infinity;
  for (const [x, z] of [...ring, ...zones.flat()]) {
    l = Math.min(l, x); r = Math.max(r, x); near = Math.min(near, z); far = Math.max(far, z);
  }
  const sides = arms.map((_, i): [number, number] => [cwSide[i]!, ccwSide[i]!]);
  return { at, arms, mouths, corners, sides, road, ring, zones, kerbedZones, box: [l, r, near, far] };
}

// The convex hull of points, counter-clockwise (monotone chain).
function convexHull(points: readonly Point2[]): Point2[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: Point2, a: Point2, b: Point2): number => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: Point2[]): Point2[] => {
    const out: Point2[] = [];
    for (const p of list) {
      while (out.length >= 2 && cross(out[out.length - 2]!, out[out.length - 1]!, p) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(sorted), ...half([...sorted].reverse())];
}

/** Whether a point lies inside a ring (even-odd rule). */
export const insideRing = ringHolds;

// The fractions along p0-p1 where it crosses a ring's edges.
function crossings(ring: readonly Point2[], p0: Point2, p1: Point2, into: number[]): void {
  const dx = p1[0] - p0[0], dz = p1[1] - p0[1];
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j]!, b = ring[i]!, ex = b[0] - a[0], ez = b[1] - a[1];
    const det = dx * ez - dz * ex;
    if (Math.abs(det) < 1e-12) continue;
    const wx = a[0] - p0[0], wz = a[1] - p0[1];
    const t = (wx * ez - wz * ex) / det, u = (wx * dz - wz * dx) / det;
    if (t > 0 && t < 1 && u >= 0 && u <= 1) into.push(t);
  }
}

const CELL = 16;
const cellKey = (i: number, j: number): number => (i + 50_000) * 100_003 + j + 50_000;

/** Every junction core of a map, found by place. */
export class JunctionCores<A extends CoreArm = CoreArm> {
  readonly all: readonly JunctionCore<A>[];
  private readonly cells = new Map<number, JunctionCore<A>[]>();

  constructor(cores: readonly JunctionCore<A>[] = []) {
    this.all = cores;
    for (const core of cores) {
      const [l, r, n, f] = core.box;
      for (let i = Math.floor(l / CELL); i <= Math.floor(r / CELL); i++)
        for (let j = Math.floor(n / CELL); j <= Math.floor(f / CELL); j++) {
          const key = cellKey(i, j), list = this.cells.get(key);
          if (list) list.push(core);
          else this.cells.set(key, [core]);
        }
    }
  }

  /** The cores whose boxes meet a box. */
  near(l: number, r: number, n: number, f: number): JunctionCore<A>[] {
    if (!this.cells.size) return [];
    const overlaps = ({ box: [cl, cr, cn, cf] }: JunctionCore<A>): boolean => cl <= r && cr >= l && cn <= f && cf >= n;
    // A box wider than the cells are many: look at every core.
    if ((r - l) * (f - n) > this.cells.size * CELL * CELL) return this.all.filter(overlaps);
    const found = new Set<JunctionCore<A>>();
    for (let i = Math.floor(l / CELL); i <= Math.floor(r / CELL); i++)
      for (let j = Math.floor(n / CELL); j <= Math.floor(f / CELL); j++)
        for (const core of this.cells.get(cellKey(i, j)) ?? []) {
          if (overlaps(core)) found.add(core);
        }
    return [...found];
  }

  /** The core a point stands in, if any (links aside). */
  coreAt(x: number, z: number): JunctionCore<A> | undefined {
    return this.near(x, x, z, z).find((core) => !core.link && insideRing(core.ring, x, z));
  }

  /** Whether a point stands in a junction: in a core or a link between two. */
  inside(x: number, z: number): boolean {
    return this.near(x, x, z, z).some((core) => insideRing(core.ring, x, z));
  }

  /** Whether a point lies on a junction's carriageway, its corners rounded by their kerb returns (`except` aside). */
  onRoad(x: number, z: number, except?: JunctionCore<A>): boolean {
    return this.near(x, x, z, z).some((core) => core !== except && (insideRing(core.road, x, z) || core.corners.some((corner, i) => {
      const fillet = corner?.fillet;
      if (!fillet || Math.hypot(x - fillet.centre[0], z - fillet.centre[1]) < fillet.r + 0.02) return false;
      // What the return cuts off the sharp corner is carriageway.
      const a = core.arms[i]!, b = core.arms[(i + 1) % core.arms.length]!, [ax, az] = a.heading, [bx, bz] = b.heading, [cx, cz] = core.at;
      return insideRing([[cx + ax * fillet.tanA - az * a.effectiveHalf, cz + az * fillet.tanA + ax * a.effectiveHalf], corner.corner,
        [cx + bx * fillet.tanB + bz * b.effectiveHalf, cz + bz * fillet.tanB - bx * b.effectiveHalf]], x, z);
    })));
  }

  /** The stretches of p0-p1, as fractions, that lie outside every core (or every kerb return's zone). */
  outside(p0: Point2, p1: Point2, returns: boolean | "kerbed" = false): [number, number][] {
    const near = this.near(Math.min(p0[0], p1[0]), Math.max(p0[0], p1[0]), Math.min(p0[1], p1[1]), Math.max(p0[1], p1[1]));
    const rings = returns === "kerbed"
      ? near.flatMap((core) => core.kerbedZones)
      : returns ? near.flatMap((core) => core.zones) : near.map((core) => core.ring);
    if (!rings.length) return [[0, 1]];
    const cuts = [0, 1];
    for (const ring of rings) crossings(ring, p0, p1, cuts);
    cuts.sort((a, b) => a - b);
    const out: [number, number][] = [];
    for (let k = 0; k + 1 < cuts.length; k++) {
      const t0 = cuts[k]!, t1 = cuts[k + 1]!;
      if (t1 - t0 < 1e-6) continue;
      const tm = (t0 + t1) / 2, x = p0[0] + (p1[0] - p0[0]) * tm, z = p0[1] + (p1[1] - p0[1]) * tm;
      if (rings.some((ring) => insideRing(ring, x, z))) continue;
      const last = out.at(-1);
      if (last && Math.abs(last[1] - t0) < 1e-9) last[1] = t1;
      else out.push([t0, t1]);
    }
    return out;
  }

  /** The cores whose junction point lies in a box (a tile's own square), so each is drawn once. */
  centredIn(l: number, r: number, n: number, f: number): JunctionCore<A>[] {
    return this.near(l, r, n, f).filter(({ at: [x, z], link }) => !link && x >= l && x < r && z >= n && z < f);
  }
}

/** The cores of a list of junctions, and the links between cores closer than their streets are wide. */
export function junctionCores<A extends CoreArm>(junctions: readonly { readonly at: Point2; readonly arms: readonly A[] }[],
  kerbRadiusU: number): JunctionCores<A> {
  const cores: JunctionCore<A>[] = [], byPoint = new Map<string, number>();
  const pointKey = ([x, z]: Point2): string => Math.round(x * 10) + "," + Math.round(z * 10);
  for (const { at, arms } of junctions) {
    const core = junctionCore(at, arms, kerbRadiusU);
    if (!core) continue;
    cores.push(core);
    byPoint.set(pointKey(at), cores.length - 1);
  }
  const links: JunctionCore<A>[] = [];
  cores.forEach((core, c) => core.arms.forEach((arm, k) => {
    const [hx, hz] = arm.heading, o = byPoint.get(pointKey([core.at[0] + hx * arm.segLen, core.at[1] + hz * arm.segLen]));
    const other = o === undefined || o <= c ? undefined : cores[o];
    if (!other) return;
    const back = other.arms.findIndex(({ heading: [ox, oz] }) => ox * hx + oz * hz < -0.95);
    if (back < 0) return;
    const from = core.mouths[k]!, to = arm.segLen - other.mouths[back]!, half = Math.min(arm.effectiveHalf, other.arms[back]!.effectiveHalf);
    if (to <= from || to - from >= 2 * half) return;
    const p = (t: number, w: number): Point2 => [core.at[0] + hx * t - hz * w, core.at[1] + hz * t + hx * w];
    const ring = [p(from - 0.05, -half), p(to + 0.05, -half), p(to + 0.05, half), p(from - 0.05, half)];
    const xs = ring.map(([x]) => x), zs = ring.map(([, z]) => z);
    links.push({ at: p((from + to) / 2, 0), arms: [], mouths: [], corners: [], sides: [], road: ring, ring, zones: [], kerbedZones: [], box: [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)], link: true });
  }));
  return new JunctionCores([...cores, ...links]);
}
