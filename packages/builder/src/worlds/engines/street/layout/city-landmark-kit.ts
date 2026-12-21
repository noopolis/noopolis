// City-neutral geometric primitives for building bespoke architectural landmarks as CitySolids on map footprints:
// walls, caps, prisms, ridged/hipped/pyramidal roofs, turned shapes (lathe), colonnades, openings, cornices,
// pilasters, oriented landmark frames, and terrain-aware base elevation + hillside retaining substructures.
import type { CitySolids, Material } from "../../../shared/layout/index.ts";
import { earClip, inFootprint, orientedBox } from "../../../shared/layout/index.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { drawRidgeRoof, ridgeOver } from "./city-map-roofs.ts";
import { subdivideLine } from "./city-map-terrain.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

const TAU = Math.PI * 2;

export interface Edge { a: Point2; b: Point2; length: number; u: Point2; n: Point2 }

export interface LandmarkFrame {
  cx: number;
  cz: number;
  u: Point2;
  v: Point2;
  halfU: number;
  halfV: number;
  yaw: number;
  at(su: number, sv: number): Point2;
}

export function landmarkFrame(ring: readonly Point2[]): LandmarkFrame {
  const { u, v, lo, hi } = orientedBox(ring);
  const midU = (lo[0] + hi[0]) / 2, midV = (lo[1] + hi[1]) / 2;
  const cx = u[0] * midU + v[0] * midV, cz = u[1] * midU + v[1] * midV;
  const halfU = (hi[0] - lo[0]) / 2, halfV = (hi[1] - lo[1]) / 2;
  const yaw = Math.atan2(u[1], u[0]);
  return { cx, cz, u, v, halfU, halfV, yaw, at: (su, sv) => [cx + u[0] * su + v[0] * sv, cz + u[1] * su + v[1] * sv] };
}

/** World base elevation for a landmark: 0 on flat maps, GROUND_Y + building.base on DEM terrain maps. */
export const landmarkBaseY = (map: CityMap, b: MapBuilding): number => (map.hasTerrain ? GROUND_Y + b.base : 0);

/** Draws a retaining substructure skirt around `ring` from sloping terrain up to `baseY` on hilly maps. */
export function retainingPlinth(m: CitySolids, map: CityMap, ring: readonly Point2[], baseY: number, color: Material): void {
  if (!map.hasTerrain || ring.length < 3) return;
  for (const e of edgesOf(ring)) {
    const pts = subdivideLine([e.a, e.b], 6);
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i]!, b = pts[i + 1]!;
      const ga = GROUND_Y + map.groundOffset(a[0], a[1]) - 0.45;
      const gb = GROUND_Y + map.groundOffset(b[0], b[1]) - 0.45;
      if (ga >= baseY - 0.02 && gb >= baseY - 0.02) continue;
      m.face(
        [[a[0], Math.min(ga, baseY), a[1]], [b[0], Math.min(gb, baseY), b[1]], [b[0], baseY, b[1]], [a[0], baseY, a[1]]],
        color,
        facing(e.n) * 0.9,
      );
    }
  }
}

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

export const facing = (n: Point2): number => .8 + .1 * n[1] + .08 * n[0];
export const onEdge = (e: Edge, t: number, out = 0): Point2 => [e.a[0] + e.u[0] * t + e.n[0] * out, e.a[1] + e.u[1] * t + e.n[1] * out];

export function centreOf(ring: readonly Point2[]): Point2 {
  let x = 0, z = 0;
  for (const p of ring) [x, z] = [x + p[0] / ring.length, z + p[1] / ring.length];
  return [x, z];
}

export function walls(m: CitySolids, ring: readonly Point2[], y0: number, y1: number, color: Material): void {
  for (const e of edgesOf(ring)) m.face([[e.a[0], y0, e.a[1]], [e.b[0], y0, e.b[1]], [e.b[0], y1, e.b[1]], [e.a[0], y1, e.a[1]]], color, facing(e.n));
}

export function cap(m: CitySolids, ring: readonly Point2[], y: number, color: Material, light = 1): void {
  for (const [a, b, c] of earClip(ring)) m.face([[a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]]], color, light);
}

export function prism(m: CitySolids, ring: readonly Point2[], y0: number, y1: number, wall: Material, top: Material = wall): void {
  walls(m, ring, y0, y1, wall);
  cap(m, ring, y1, top);
}

export function ridgeRoof(m: CitySolids, ring: readonly Point2[], eave: number, rise: number, roof: Material, gable: Material, ridge?: Material): void {
  cap(m, ring, eave, gable, .8);
  drawRidgeRoof(m, [ring], ridgeOver(ring, eave, rise), gable, roof, ridge);
}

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

export function pyramid(m: CitySolids, ring: readonly Point2[], eave: number, apex: number, roof: Material, centre = centreOf(ring)): void {
  const top: Point3 = [centre[0], apex, centre[1]];
  for (const e of edgesOf(ring)) m.face([[e.a[0], eave, e.a[1]], [e.b[0], eave, e.b[1]], top], roof, facing(e.n) + .05);
}

export const polygon = (x: number, z: number, r: number, sides: number, phase = 0): Point2[] =>
  Array.from({ length: sides }, (_, i): Point2 => [x + r * Math.cos(phase + i * TAU / sides), z + r * Math.sin(phase + i * TAU / sides)]);

export function lathe(m: CitySolids, x: number, z: number, profile: readonly (readonly [number, number])[], sides: number, color: Material, phase = 0): void {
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

export function colonnade(m: CitySolids, x: number, z: number, r: number, count: number, y: number, h: number, size: number, color: Material, phase = 0): void {
  for (const [cx, cz] of polygon(x, z, r, count, phase)) m.box(cx, y, cz, size, h, size, color, Math.atan2(cz - z, cx - x));
}

export type Head = "pointed" | "round" | "square";

function openingOutline(width: number, height: number, head: Head, arcSteps = 6): [number, number][] {
  const half = width / 2;
  if (head === "square") return [[-half, 0], [half, 0], [half, height], [-half, height]];
  const rise = head === "round" ? half : width * Math.sin(Math.PI / 3), spring = Math.max(0, height - rise);
  const points: [number, number][] = [[-half, 0], [half, 0]];
  if (head === "round") {
    for (let i = 0; i <= arcSteps; i++) points.push([half * Math.cos(i * Math.PI / arcSteps), spring + half * Math.sin(i * Math.PI / arcSteps)]);
  } else {
    for (let i = 0; i <= 3; i++) { const a = i * Math.PI / 9; points.push([-half + width * Math.cos(a), spring + width * Math.sin(a)]); }
    for (let i = 2; i >= 0; i--) { const a = i * Math.PI / 9; points.push([half - width * Math.cos(a), spring + width * Math.sin(a)]); }
  }
  return points;
}

export interface Opening {
  at: number; y: number; width: number; height: number; head: Head; glass: Material; frame?: Material;
  mullions?: number; transoms?: number; arcSteps?: number;
  // Stone tracery in the head: each light ends in its own small arch under a round eye (with mullions and a frame).
  tracery?: boolean;
  // The figure its glass is drawn as, so a view can leave the pane out while the window stands open.
  figure?: string | undefined;
}

export function opening(m: CitySolids, e: Edge, o: Opening): void {
  const place = (s: number, y: number, out: number): Point3 => { const [x, z] = onEdge(e, o.at + s, out); return [x, o.y + y, z]; };
  const light = facing(e.n), steps = o.arcSteps ?? 6;
  if (o.frame) {
    const rim = Math.min(.12, o.width * .12);
    m.face(openingOutline(o.width + 2 * rim, o.height + rim, o.head, steps).map(([s, y]) => place(s, y - rim * .5, .025)), o.frame, light);
  }
  if (o.figure) m.figure(o.figure);
  m.face(openingOutline(o.width, o.height, o.head, steps).map(([s, y]) => place(s, y, .04)), o.glass, light);
  if (o.figure) m.figure(null);
  if (!o.frame) return;
  const bar = Math.min(.05, o.width * .06), traced = !!o.tracery && o.head !== "square" && (o.mullions ?? 0) > 0;
  const rise = o.head === "round" ? o.width / 2 : o.width * Math.sin(Math.PI / 3), spring = Math.max(0, o.height - rise);
  for (let i = 1; i <= (o.mullions ?? 0); i++) {
    const s = -o.width / 2 + i * o.width / ((o.mullions ?? 0) + 1), up = traced ? spring : o.height * .82;
    m.face([place(s - bar / 2, 0, .05), place(s + bar / 2, 0, .05), place(s + bar / 2, up, .05), place(s - bar / 2, up, .05)], o.frame, light);
  }
  if (traced) tracery(m, o, spring, rise, place, light);
  for (let i = 1; i <= (o.transoms ?? 0); i++) {
    const y = i * o.height * .7 / ((o.transoms ?? 0) + 1);
    m.face([place(-o.width / 2, y - bar / 2, .05), place(o.width / 2, y - bar / 2, .05), place(o.width / 2, y + bar / 2, .05), place(-o.width / 2, y + bar / 2, .05)], o.frame, light);
  }
}

// The head of a traceried window in stone, each light's own arch and a round eye over them in glass.
function tracery(m: CitySolids, o: Opening, spring: number, rise: number, place: (s: number, y: number, out: number) => Point3, light: number): void {
  const head = openingOutline(o.width, o.height, o.head, o.arcSteps ?? 6).filter(([, y]) => y >= spring - 1e-6);
  m.face(head.map(([s, y]) => place(s, y, .05)), o.frame!, light);
  const lights = (o.mullions ?? 0) + 1, lw = o.width / lights * .84, arch = lw * Math.sin(Math.PI / 3);
  for (let i = 0; i < lights; i++) {
    const at = -o.width / 2 + (i + .5) * o.width / lights;
    m.face(openingOutline(lw, arch + .02, "pointed").map(([s, y]) => place(at + s, spring - .02 + y, .055)), o.glass, light);
  }
  const r = Math.min(o.width * .22, (rise - arch) * .42);
  if (r < .05) return;
  const y = spring + arch + (rise - arch) * .45;
  m.face(Array.from({ length: 10 }, (_, k) => place(Math.cos(k * TAU / 10) * r, y + Math.sin(k * TAU / 10) * r, .055)), o.glass, light);
}

export function band(m: CitySolids, e: Edge, y: number, h: number, out: number, color: Material, from = 0, to = e.length): void {
  if (to - from < 1e-3) return;
  const [x, z] = onEdge(e, (from + to) / 2, out / 2 - .02);
  m.box(x, y, z, to - from, h, out + .04, color, Math.atan2(e.u[1], e.u[0]));
}

export function pilaster(m: CitySolids, e: Edge, at: number, y: number, h: number, width: number, out: number, color: Material): void {
  const [x, z] = onEdge(e, at, out / 2 - .02);
  m.box(x, y, z, width, h, out + .04, color, Math.atan2(e.u[1], e.u[0]));
}
