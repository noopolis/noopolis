// Draws a planned garden into solids: earth floor, walks, gutter, forecourt, shaped beds with soil and edging, plants
// by height class (lean geometry per class so citywide scale stays cheap), and pool(s). Layers climb from the court
// slab top (y .063) so nothing z-fights; everything merges into the tile's shared material buffer (0 extra draw calls).
import type { CitySolids, Point3 } from "../../../shared/layout/index.ts";
import { centre, inset } from "./ancient-garden-geometry.ts";
import { drawPiece } from "./ancient-garden-pieces.ts";
import { SPECIES } from "./ancient-garden-species.ts";
import type { Bed, GardenPlan, Path, Plant, Rect } from "./ancient-garden-types.ts";
import { course } from "./ancient-shop-kit.ts";

export const SLAB_TOP = .063;
const COLOURS = {
  floor: "#a58b67", walk: "#b49b74", ring: "#c7b58f", lane: "#b8a07a", gutter: "#55524b", apron: "#bdb09a",
  soil: "#5c4632", rim: "#e6dece", water: "#528987", lining: "#b9b29c", post: "#7a5636",
};
const edging = (plan: GardenPlan): string => plan.wealth === "rich" ? "#d2c5ad" : "#a8664a";

function flat(m: CitySolids, [l, r, a, b]: Rect, y: number, paint: string): void {
  m.face([[l, y, a], [r, y, a], [r, y, b], [l, y, b]], paint);
}

/** Lean n-sided canopy tuft: 4 sides for ground cover/crops (8 tris), 5 sides for shrubs/vines (15 tris). */
function tuft(m: CitySolids, x: number, y: number, z: number, r: number, h: number, paint: string, sides: number): void {
  const ring = (yy: number, rad: number, twist: number): Point3[] =>
    Array.from({ length: sides }, (_, i): Point3 => {
      const a = (i * 2 * Math.PI) / sides + twist;
      return [x + Math.cos(a) * rad, y + yy, z + Math.sin(a) * rad * .9];
    });
  if (sides <= 4) {
    const mid = ring(h * .38, r, .35), apex: Point3 = [x, y + h, z];
    for (let i = 0; i < sides; i++) {
      const next = (i + 1) % sides, light = .85 + .12 * Math.cos(i * 1.5);
      m.face([mid[i]!, mid[next]!, apex], paint, light);
    }
    return;
  }
  const base = ring(0, r * .62, 0), mid = ring(h * .48, r, .22), apex: Point3 = [x, y + h, z];
  for (let i = 0; i < sides; i++) {
    const next = (i + 1) % sides, light = .82 + .13 * Math.cos((i * 2 * Math.PI) / sides - .8);
    m.face([base[i]!, base[next]!, mid[next]!, mid[i]!], paint, light * .88);
    m.face([mid[i]!, mid[next]!, apex], paint, light + .08);
  }
}

function drawPath(m: CitySolids, p: Path, y: number): void {
  const [l, r, a, b] = p.rect;
  if (p.kind === "gutter") {
    const t = .16;
    flat(m, [l, r, a, a + t], y + .006, COLOURS.gutter);
    flat(m, [l, r, b - t, b], y + .006, COLOURS.gutter);
    flat(m, [l, l + t, a + t, b - t], y + .006, COLOURS.gutter);
    flat(m, [r - t, r, a + t, b - t], y + .006, COLOURS.gutter);
    return;
  }
  flat(m, p.rect, y + (p.kind === "ring" ? .004 : p.kind === "lane" || p.kind === "cross" ? .005 : .002), COLOURS[p.kind === "cross" ? "lane" : p.kind]);
}

function drawBed(m: CitySolids, bed: Bed, plan: GardenPlan): void {
  const top = SLAB_TOP + .012, ring = bed.ring;
  m.face(ring.map(([x, z]): Point3 => [x, top + .018, z]), COLOURS.soil);
  const paint = bed.row ? COLOURS.soil : edging(plan), h = bed.row ? .05 : .12;
  ring.forEach(([x, z], i) => {
    const [u, v] = ring[(i + 1) % ring.length]!, len = Math.hypot(u - x, v - z);
    if (len > .05) m.box((x + u) / 2, SLAB_TOP, (z + v) / 2, len + .04, h, .09, paint, Math.atan2(v - z, u - x));
  });
}

function drawPlant(m: CitySolids, p: Plant): void {
  const s = SPECIES[p.species], [x, z] = p.at, y = SLAB_TOP + .02;
  if (p.cls === "tree") {
    course(m, x, y, z, .1, .06, p.trunk, s.trunkColour ?? "#5b4632", 6);
    if (p.staked) m.box(x + .22, y, z + .12, .055, Math.max(.9, p.trunk * 1.15), .055, COLOURS.post);
    const rest = p.height - p.trunk;
    m.crown(x, y + p.trunk, z, p.radius, rest, s.crown);
    tuft(m, x + p.radius * .28, y + p.trunk + rest * .25, z - p.radius * .2, p.radius * .66, rest * .75, s.crown, 5);
    if (s.flower) for (let i = 0; i < 2; i++) m.box(x + p.radius * (.45 - i * .7), y + p.trunk + rest * (.52 + i * .12), z + p.radius * (.25 - i * .4), .08, .08, .08, s.flower);
    return;
  }
  if (p.cls === "vine") {
    m.box(x, y, z, .07, p.height - .3, .07, COLOURS.post);
    tuft(m, x, y + p.height - .45, z, p.radius, .55, s.crown, 5);
    return;
  }
  if (p.cls === "ground" || p.cls === "crop") {
    tuft(m, x, y, z, p.radius, p.height, s.crown, 4);
    return;
  }
  tuft(m, x, y, z, p.radius, p.height, s.crown, 5);
  if (s.flower) m.box(x + p.radius * .25, y + p.height * .72, z + p.radius * .25, .07, .07, .07, s.flower);
}

function drawPool(m: CitySolids, plan: GardenPlan): void {
  for (const basin of plan.basins) {
    const [l, r, a, b] = basin.rect, t = basin.rim, y = SLAB_TOP, [cx, cz] = centre(basin.rect);
    m.box(cx, y, cz, r - l, .03, b - a, COLOURS.lining);
    m.box(cx, y, a - t / 2, r - l + t * 2, .24, t, COLOURS.rim);
    m.box(cx, y, b + t / 2, r - l + t * 2, .24, t, COLOURS.rim);
    m.box(l - t / 2, y, cz, t, .24, b - a, COLOURS.rim);
    m.box(r + t / 2, y, cz, t, .24, b - a, COLOURS.rim);
    flat(m, [l, r, a, b], y + .17, COLOURS.water);
  }
}

export function drawGarden(m: CitySolids, plan: GardenPlan): void {
  const [l, r, a, b] = plan.court, id = plan.id + "/garden";
  m.tag(id + "/floor");
  m.box((l + r) / 2, .018, (a + b) / 2, r - l, .045, b - a, COLOURS.floor);
  for (const p of plan.paths) drawPath(m, p, SLAB_TOP);
  if (plan.apron) {
    const [al, ar, aa, ab] = inset(plan.apron.rect, .34);
    if (ar > al && ab > aa) m.box((al + ar) / 2, SLAB_TOP, (aa + ab) / 2, ar - al, .07, ab - aa, COLOURS.apron);
  }
  m.tag(id + "/water");
  drawPool(m, plan);
  m.tag(id + "/beds");
  for (const bed of plan.beds) drawBed(m, bed, plan);
  m.tag(id + "/plants");
  for (const p of plan.plants) drawPlant(m, p);
  m.tag(id + "/sculpture");
  for (const piece of plan.pieces) drawPiece(m, piece);
}
