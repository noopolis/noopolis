// Draws a planned garden into solids: earth floor, walks, gutter, forecourt, shaped beds with soil and edging, plants
// by height class, and the pool. Layers climb from the court slab top (y .063) so nothing z-fights.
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

function drawPath(m: CitySolids, p: Path, y: number): void {
  const [l, r, a, b] = p.rect;
  if (p.kind === "gutter") {
    // A channel along the colonnade line: four thin dark strips just inside the court edge.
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
    const rest = p.height - p.trunk;
    m.crown(x, y + p.trunk, z, p.radius, rest, s.crown);
    m.crown(x + p.radius * .28, y + p.trunk + rest * .25, z - p.radius * .2, p.radius * .66, rest * .75, s.crown);
    if (s.flower) for (let i = 0; i < 3; i++) m.box(x + p.radius * (.5 - i * .4), y + p.trunk + rest * (.5 + i * .12), z + p.radius * (.3 - i * .3), .08, .08, .08, s.flower);
    return;
  }
  if (p.cls === "vine") {
    m.box(x, y, z, .07, p.height - .3, .07, COLOURS.post);
    m.crown(x, y + p.height - .4, z, p.radius, .55, s.crown);
    return;
  }
  m.crown(x, y, z, p.radius, p.height, s.crown);
  if (s.flower && p.cls === "shrub") for (let i = 0; i < 2; i++) m.box(x + p.radius * (.3 - i * .5), y + p.height * (.7 + i * .1), z + p.radius * .3, .07, .07, .07, s.flower);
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

/** Draws the garden. `planted` false skips beds and plants (a far or flat view keeps only ground). */
export function drawGarden(m: CitySolids, plan: GardenPlan): void {
  const [l, r, a, b] = plan.court, id = plan.id + "/garden";
  m.tag(id + "/floor");
  m.box((l + r) / 2, .018, (a + b) / 2, r - l, .045, b - a, COLOURS.floor);
  for (const p of plan.paths) drawPath(m, p, SLAB_TOP);
  if (plan.apron) {
    const [al, ar, aa, ab] = inset(plan.apron.rect, .34);
    m.box((al + ar) / 2, SLAB_TOP, (aa + ab) / 2, ar - al, .07, ab - aa, COLOURS.apron);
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
