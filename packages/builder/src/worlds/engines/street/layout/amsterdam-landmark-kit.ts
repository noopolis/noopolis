// The parts the great Amsterdam landmarks are built from (amsterdam-landmark-*.ts), as solids on a map footprint:
// walls along its edges shaded by the way they face, roofs (ridged, hipped, pyramids), turned shapes (domes,
// lanterns, spires, crowns), openings set just proud of a wall (pointed, round and square headed), bands and
// pilasters, clock faces and weather vanes. World units; nothing here knows a colour of its own.
import type { CitySolids, Material } from "../../../shared/layout/city-solids.ts";
import { earClip, inFootprint, orientedBox } from "../../../shared/layout/footprint-geometry.ts";
import { drawRidgeRoof, ridgeOver } from "./amsterdam-map-roofs.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

const TAU = Math.PI * 2;

/** One footprint edge: its ends, length, direction along it and the normal out of the footprint. */
export interface Edge { a: Point2; b: Point2; length: number; u: Point2; n: Point2 }

/** The outer ring's edges with their outward normals, skipping slivers shorter than `shortest`. */
export function edgesOf(ring: readonly Point2[], shortest = 1e-3): Edge[] {
  const edges: Edge[] = [];
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]!, length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < shortest) return;
    const u: Point2 = [(b[0] - a[0]) / length, (b[1] - a[1]) / length], mid: Point2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    let n: Point2 = [u[1], -u[0]];
    if (inFootprint([mid[0] + n[0] * .05, mid[1] + n[1] * .05], [ring])) n = [-n[0], -n[1]];
    edges.push({ a, b, length, u, n });
  });
  return edges;
}

/** How bright a wall facing along `n` is lit, as the city solids shade their boxes. */
export const facing = (n: Point2): number => .8 + .1 * n[1] + .08 * n[0];

/** A point `t` along an edge (0 to its length) and `out` in front of it. */
export const onEdge = (e: Edge, t: number, out = 0): Point2 => [e.a[0] + e.u[0] * t + e.n[0] * out, e.a[1] + e.u[1] * t + e.n[1] * out];

/** The middle of a ring's corners. */
export function centreOf(ring: readonly Point2[]): Point2 {
  let x = 0, z = 0;
  for (const p of ring) [x, z] = [x + p[0] / ring.length, z + p[1] / ring.length];
  return [x, z];
}

/** A ring's walls from y0 to y1, each lit by the way it faces. */
export function walls(m: CitySolids, ring: readonly Point2[], y0: number, y1: number, color: Material): void {
  for (const e of edgesOf(ring)) m.face([[e.a[0], y0, e.a[1]], [e.b[0], y0, e.b[1]], [e.b[0], y1, e.b[1]], [e.a[0], y1, e.a[1]]], color, facing(e.n));
}

/** A flat polygon at height y. */
export function cap(m: CitySolids, ring: readonly Point2[], y: number, color: Material, light = 1): void {
  for (const [a, b, c] of earClip(ring)) m.face([[a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]]], color, light);
}

/** Walls and a flat top. */
export function prism(m: CitySolids, ring: readonly Point2[], y0: number, y1: number, wall: Material, top: Material = wall): void {
  walls(m, ring, y0, y1, wall);
  cap(m, ring, y1, top);
}

/** A ridged roof along the footprint's long side, the gable ends walled in `gable`. */
export function ridgeRoof(m: CitySolids, ring: readonly Point2[], eave: number, rise: number, roof: Material, gable: Material,
  ridge?: Material): void {
  cap(m, ring, eave, gable, .8);
  drawRidgeRoof(m, [ring], ridgeOver(ring, eave, rise), gable, roof, ridge);
}

/** A hipped roof over the footprint's oriented box: a ridge along its long side, sloping on all four sides. */
export function hipRoof(m: CitySolids, ring: readonly Point2[], eave: number, rise: number, roof: Material): void {
  const { u, v, lo, hi } = orientedBox(ring), at = (s: number, t: number, y: number): Point3 => [u[0] * s + v[0] * t, y, u[1] * s + v[1] * t];
  const half = (hi[1] - lo[1]) / 2, mid = (lo[1] + hi[1]) / 2, inset = Math.min(half, (hi[0] - lo[0]) / 2), top = eave + rise;
  const r0 = at(lo[0] + inset, mid, top), r1 = at(hi[0] - inset, mid, top);
  const c = [at(lo[0], lo[1], eave), at(hi[0], lo[1], eave), at(hi[0], hi[1], eave), at(lo[0], hi[1], eave)] as const;
  m.face([c[0], c[1], r1, r0], roof, .78);
  m.face([c[2], c[3], r0, r1], roof, .95);
  m.face([c[1], c[2], r1], roof, .88);
  m.face([c[3], c[0], r0], roof, .84);
}

/** A pyramid from a ring's eave up to an apex over its middle. */
export function pyramid(m: CitySolids, ring: readonly Point2[], eave: number, apex: number, roof: Material, centre = centreOf(ring)): void {
  const top: Point3 = [centre[0], apex, centre[1]];
  for (const e of edgesOf(ring)) m.face([[e.a[0], eave, e.a[1]], [e.b[0], eave, e.b[1]], top], roof, facing(e.n) + .05);
}

/** A regular polygon's corners about (x, z). */
export const polygon = (x: number, z: number, r: number, sides: number, phase = 0): Point2[] =>
  Array.from({ length: sides }, (_, i): Point2 => [x + r * Math.cos(phase + i * TAU / sides), z + r * Math.sin(phase + i * TAU / sides)]);

/** A turned shape about the vertical through (x, z): a profile of [radius, height] pairs, bottom first. */
export function lathe(m: CitySolids, x: number, z: number, profile: readonly (readonly [number, number])[], sides: number, color: Material,
  phase = 0): void {
  const ring = (r: number, y: number): Point3[] => polygon(x, z, r, sides, phase).map(([px, pz]): Point3 => [px, y, pz]);
  for (let k = 0; k + 1 < profile.length; k++) {
    const [r0, y0] = profile[k]!, [r1, y1] = profile[k + 1]!, low = ring(r0, y0), high = ring(r1, y1);
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides, angle = phase + (i + .5) * TAU / sides, light = facing([Math.cos(angle), Math.sin(angle)]) + (r1 < r0 ? .06 : 0);
      if (r1 < 1e-6) m.face([low[i]!, low[j]!, high[i]!], color, light);
      else if (r0 < 1e-6) m.face([low[i]!, high[j]!, high[i]!], color, light);
      else m.face([low[i]!, low[j]!, high[j]!, high[i]!], color, light);
    }
  }
}

/** Columns standing round a ring of radius r, each a thin square shaft. */
export function colonnade(m: CitySolids, x: number, z: number, r: number, count: number, y: number, h: number, size: number,
  color: Material, phase = 0): void {
  for (const [cx, cz] of polygon(x, z, r, count, phase)) m.box(cx, y, cz, size, h, size, color, Math.atan2(cz - z, cx - x));
}

export type Head = "pointed" | "round" | "square";

// The outline of an opening in its own wall plane: s across, y up, from its sill.
function openingOutline(width: number, height: number, head: Head): [number, number][] {
  const half = width / 2;
  if (head === "square") return [[-half, 0], [half, 0], [half, height], [-half, height]];
  const rise = head === "round" ? half : width * Math.sin(Math.PI / 3), spring = Math.max(0, height - rise);
  const points: [number, number][] = [[-half, 0], [half, 0]];
  if (head === "round") for (let i = 0; i <= 6; i++) points.push([half * Math.cos(i * Math.PI / 6), spring + half * Math.sin(i * Math.PI / 6)]);
  else {
    // Two arcs as wide as the opening, each centred on the far springing, meeting at the apex.
    for (let i = 0; i <= 3; i++) { const a = i * Math.PI / 9; points.push([-half + width * Math.cos(a), spring + width * Math.sin(a)]); }
    for (let i = 2; i >= 0; i--) { const a = i * Math.PI / 9; points.push([half - width * Math.cos(a), spring + width * Math.sin(a)]); }
  }
  return points;
}

export interface Opening { at: number; y: number; width: number; height: number; head: Head; glass: Material; frame?: Material;
  mullions?: number; transoms?: number }

/** An opening on an edge, its centre `at` along it: a frame a little larger, then the glass (or a door leaf) before
 *  it, and its mullions and transoms. */
export function opening(m: CitySolids, e: Edge, o: Opening): void {
  const place = (s: number, y: number, out: number): Point3 => { const [x, z] = onEdge(e, o.at + s, out); return [x, o.y + y, z]; };
  const light = facing(e.n);
  if (o.frame) {
    const rim = Math.min(.12, o.width * .12);
    m.face(openingOutline(o.width + 2 * rim, o.height + rim, o.head).map(([s, y]) => place(s, y - rim * .5, .025)), o.frame, light);
  }
  m.face(openingOutline(o.width, o.height, o.head).map(([s, y]) => place(s, y, .04)), o.glass, light);
  if (!o.frame) return;
  const bar = Math.min(.05, o.width * .06);
  for (let i = 1; i <= (o.mullions ?? 0); i++) {
    const s = -o.width / 2 + i * o.width / ((o.mullions ?? 0) + 1);
    m.face([place(s - bar / 2, 0, .05), place(s + bar / 2, 0, .05), place(s + bar / 2, o.height * .82, .05), place(s - bar / 2, o.height * .82, .05)],
      o.frame, light);
  }
  for (let i = 1; i <= (o.transoms ?? 0); i++) {
    const y = i * o.height * .7 / ((o.transoms ?? 0) + 1);
    m.face([place(-o.width / 2, y - bar / 2, .05), place(o.width / 2, y - bar / 2, .05), place(o.width / 2, y + bar / 2, .05),
      place(-o.width / 2, y + bar / 2, .05)], o.frame, light);
  }
}

/** A band proud of an edge from `from` to `to` along it: a string course, cornice or plinth. */
export function band(m: CitySolids, e: Edge, y: number, h: number, out: number, color: Material, from = 0, to = e.length): void {
  if (to - from < 1e-3) return;
  const [x, z] = onEdge(e, (from + to) / 2, out / 2 - .02);
  m.box(x, y, z, to - from, h, out + .04, color, Math.atan2(e.u[1], e.u[0]));
}

/** A pilaster or buttress on an edge at `at`, `out` deep. */
export function pilaster(m: CitySolids, e: Edge, at: number, y: number, h: number, width: number, out: number, color: Material): void {
  const [x, z] = onEdge(e, at, out / 2 - .02);
  m.box(x, y, z, width, h, out + .04, color, Math.atan2(e.u[1], e.u[0]));
}

/** A clock face on a wall facing along `n`, centred at (x, y, z). */
export function clock(m: CitySolids, x: number, y: number, z: number, n: Point2, r: number, dial: Material, hands: Material): void {
  const s: Point2 = [-n[1], n[0]], at = (a: number, b: number, out: number): Point3 => [x + s[0] * a + n[0] * out, y + b, z + s[1] * a + n[1] * out];
  m.face(Array.from({ length: 16 }, (_, i) => at(r * Math.cos(i * TAU / 16), r * Math.sin(i * TAU / 16), .02)), dial, facing(n) + .1);
  const w = r * .09;
  m.face([at(-w, -w, .04), at(w, -w, .04), at(w, r * .72, .04), at(-w, r * .72, .04)], hands);
  m.face([at(-w, -w, .045), at(r * .5, -w, .045), at(r * .5, w, .045), at(-w, w, .045)], hands);
}

/** A weather vane on a rod: the rod from y up `h`, an orb, and a flat silhouette across the top (a cockerel or a
 *  ship), as convex pieces of [along, up] pairs. */
export function vane(m: CitySolids, x: number, y: number, z: number, h: number, metal: Material, shape: Silhouette, yaw = 0): void {
  m.box(x, y, z, .05, h, .05, metal);
  lathe(m, x, z, [[0, y + h * .45], [.12, y + h * .5], [0, y + h * .56]], 6, metal);
  const c = Math.cos(yaw), s = Math.sin(yaw);
  for (const piece of shape) m.face(piece.map(([a, b]): Point3 => [x + c * a, y + h + b, z + s * a]), metal);
}

export type Silhouette = readonly (readonly [number, number][])[];
/** A cockerel and a cog ship, as vane silhouettes about the rod's top. */
export const COCKEREL: Silhouette = [[[-.3, 0], [.25, 0], [.3, .2], [.05, .25], [-.25, .15]], [[.05, .2], [.3, .2], [.25, .42], [.12, .4]],
  [[-.25, .12], [-.12, .2], [-.32, .45]]];
export const COG: Silhouette = [[[-.45, .1], [.45, .1], [.32, -.12], [-.32, -.12]], [[-.04, .1], [.04, .1], [.04, .8], [-.04, .8]],
  [[-.06, .25], [-.06, .7], [-.36, .3]], [[.06, .25], [.06, .7], [.34, .3]]];
