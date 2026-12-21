// Draws a planned garden into solids: earth floor, walks, gutter, forecourt, shaped beds with mounded soil,
// agricultural furrows and bevelled edging, species-distinct close flora (ancient-garden-flora.ts), and pool(s).
// Trees are drawn by the instanced tree-field GLB system (three/pompeii-garden-trees.ts), so only their earthen
// watering basin and archaeological stakes are emitted here (zero double foliage). Layers climb from the court
// slab top (y .063) so nothing z-fights; everything merges into the tile's shared material buffer.
import type { CitySolids, Point3 } from "../../../shared/layout/index.ts";
import { drawDetailedPlant } from "./ancient-garden-flora.ts";
import { centre, inset } from "./ancient-garden-geometry.ts";
import { drawPiece } from "./ancient-garden-pieces.ts";
import type { Bed, GardenPlan, Path, Rect } from "./ancient-garden-types.ts";

export const SLAB_TOP = .063;
const COLOURS = {
  floor: "#a58b67", walk: "#b49b74", ring: "#c7b58f", lane: "#b8a07a", gutter: "#55524b", apron: "#bdb09a",
  soil: "#5c4632", soilCrown: "#4f3b29", furrow: "#433122", ridge: "#634c37",
  rim: "#e6dece", water: "#528987", lining: "#b9b29c",
};
const edging = (plan: GardenPlan): string => plan.wealth === "rich" ? "#d2c5ad" : "#a8664a";
const edgingCap = (plan: GardenPlan): string => plan.wealth === "rich" ? "#e1d7c4" : "#bd795b";

function flat(m: CitySolids, [l, r, a, b]: Rect, y: number, paint: string): void {
  m.face([[l, y, a], [r, y, a], [r, y, b], [l, y, b]], paint);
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

/** Draws raised planting ridges and furrows (Roman sulci) along the long axis of a production bed. */
function drawFurrows(m: CitySolids, bed: Bed, baseY: number): void {
  const [l, r, a, b] = inset(bed.rect, .08);
  const w = r - l, d = b - a;
  if (w < .4 || d < .4) return;
  const alongX = w >= d;
  const cross = alongX ? d : w;
  const count = Math.max(2, Math.min(8, Math.round(cross / 1.35)));
  const step = cross / count;
  for (let i = 0; i < count; i++) {
    const c = (alongX ? a : l) + (i + .5) * step;
    const ridgeW = Math.min(.42, step * .42);
    if (alongX) {
      m.box((l + r) / 2, baseY, c, w, .048, ridgeW, COLOURS.ridge);
      if (i > 0) flat(m, [l, r, c - step * .5 - .08, c - step * .5 + .08], baseY + .004, COLOURS.furrow);
    } else {
      m.box(c, baseY, (a + b) / 2, ridgeW, .048, d, COLOURS.ridge);
      if (i > 0) flat(m, [c - step * .5 - .08, c - step * .5 + .08, a, b], baseY + .004, COLOURS.furrow);
    }
  }
}

function drawBed(m: CitySolids, bed: Bed, plan: GardenPlan): void {
  const top = SLAB_TOP + .012, ring = bed.ring;
  m.face(ring.map(([x, z]): Point3 => [x, top + .018, z]), COLOURS.soil);
  if (bed.row) {
    drawFurrows(m, bed, top + .018);
  } else {
    // Gently mounded rich dark loam crown inside ornamental beds.
    const inner = inset(bed.rect, Math.min(.28, Math.min(bed.rect[1] - bed.rect[0], bed.rect[3] - bed.rect[2]) * .2));
    if (inner[1] > inner[0] + .1 && inner[3] > inner[2] + .1) {
      flat(m, inner, top + .034, COLOURS.soilCrown);
    }
  }
  const paint = bed.row ? COLOURS.soil : edging(plan), h = bed.row ? .05 : .13;
  const cap = bed.row ? undefined : edgingCap(plan);
  ring.forEach(([x, z], i) => {
    const [u, v] = ring[(i + 1) % ring.length]!, len = Math.hypot(u - x, v - z);
    if (len <= .05) return;
    const yaw = Math.atan2(v - z, u - x);
    m.box((x + u) / 2, SLAB_TOP, (z + v) / 2, len + .04, h, .095, paint, yaw);
    if (cap) m.box((x + u) / 2, SLAB_TOP + h, (z + v) / 2, len + .04, .022, .105, cap, yaw);
  });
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
  const bedById = new Map<string, Bed>();
  for (const bed of plan.beds) {
    bedById.set(bed.id, bed);
    drawBed(m, bed, plan);
  }
  m.tag(id + "/plants");
  const plantY = SLAB_TOP + .02;
  for (const p of plan.plants) {
    const bed = bedById.get(p.bed);
    const rowAlongX = bed ? (bed.rect[1] - bed.rect[0]) >= (bed.rect[3] - bed.rect[2]) : true;
    drawDetailedPlant(m, p, plantY, rowAlongX);
  }
  m.tag(id + "/sculpture");
  for (const piece of plan.pieces) drawPiece(m, piece);
}
