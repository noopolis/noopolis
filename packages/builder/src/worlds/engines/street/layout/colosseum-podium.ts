// The wall round the arena. The marble on its face is proven: a groove for it runs along the last blocks of the wall, clamp
// holes sit behind it, and pieces of its cornice were found. The coloured frames, and what Calpurnius Siculus saw on such a
// wall in Nero's amphitheatre of timber (Eclogue 7, 48 to 56: rollers of ivory along its top that no claw can hold, and nets
// of gold wire that lean over the sand on tusks of equal length), are inferred here. docs/cities/rome/colosseum.md has both.
import { ancientPaint, type CitySolids, type Material } from "../../../shared/layout/index.ts";
import { facing } from "./city-landmark-kit.ts";
import { across, ringOf } from "./colosseum-place.ts";
import { BAYS, boxAt, depthOf, PODIUM, RANKS, SAND, type ColosseumSite } from "./colosseum-plan.ts";
import type { Point3 } from "./street-path-types.ts";

const SLAB = ancientPaint("whiteMarble", "#e9e3d8"), STRIP = ancientPaint("whiteMarble", "#d9d1c4"), COPING = ancientPaint("whiteMarble", "#efe9de"), UNDER = ancientPaint("whiteMarble", "#bdb4a6");
const FOOT = ancientPaint("colouredMarble", "#7f8288"), YELLOW = ancientPaint("colouredMarble", "#c99a52"), PURPLE_VEINED = ancientPaint("colouredMarble", "#94676b"), JOINT = "#8d857a";
const IVORY = ancientPaint("whiteMarble", "#efe4c8"), IVORY_SHADE = ancientPaint("whiteMarble", "#c9b98f"), GILT = ancientPaint("bronze", "#d0a044");
const FLOOR = ancientPaint("whiteMarble", "#cdc6ba");

/** Where a bay's slab ends, as parts of the bay: half a strip, the frame, the slab, and the same again. */
const COLUMNS = [-.5, -.44, -.375, .375, .44, .5], FRAME_FOOT = SAND + .55, FRAME_TOP = PODIUM.parapet - .8, FRAME = .17;
const FRAME_ROWS = [FRAME_FOOT, FRAME_FOOT + FRAME, FRAME_TOP - FRAME, FRAME_TOP];

export function drawArenaWall(m: CitySolids, site: ColosseumSite, bay: number): void {
  const ring = ringOf(m, site, bay), [nx, nz] = site.outward(bay), light = facing([-nx, -nz]), top = PODIUM.parapet, front = PODIUM.front;
  const cell = (f0: number, f1: number, h0: number, h1: number, paint: Material, out = 0): void => {
    const p = (f: number, h: number): Point3 => site.at(bay + f, depthOf(front - out), h), dirt = (h: number): number => Math.min(1, .8 + (h - SAND) * .12);
    m.face([p(f0, h0), p(f1, h0), p(f1, h1), p(f0, h1)], paint, light, [dirt(h0), dirt(h0), dirt(h1), dirt(h1)]);
  };
  ring(front - .1, SAND, front - .1, SAND + .4, FOOT, undefined, [.72, .72, .95, .95]);
  ring(front - .1, SAND + .4, front, SAND + .55, COPING, .95);
  const frame = bay % 2 ? YELLOW : PURPLE_VEINED;
  for (let c = 0; c < 5; c++) for (let r = 0; r < 3; r++) {
    const strip = c === 0 || c === 4, middle = c === 2 && r === 1;
    if (strip && r) continue;
    cell(COLUMNS[c]!, COLUMNS[c + 1]!, FRAME_ROWS[r]!, strip ? FRAME_TOP : FRAME_ROWS[r + 1]!, strip ? STRIP : middle ? SLAB : frame);
  }
  // The joints between the slabs: at every strip, and two in the middle of a field.
  for (const [f, h0, h1] of [[-.5, FRAME_FOOT, FRAME_TOP], [-.125, FRAME_ROWS[1]!, FRAME_ROWS[2]!], [.125, FRAME_ROWS[1]!, FRAME_ROWS[2]!]] as const) cell(f - .004, f + .004, h0, h1, JOINT, .02);
  // The cornice: out in two steps, and over it the coping.
  ring(front, FRAME_TOP, front, top - .45, STRIP);
  ring(front, top - .45, front - .16, top - .28, UNDER, .72);
  ring(front - .16, top - .28, front - .16, top, COPING);
  ring(front - .16, top, front + .35, top, COPING);
  ring(front + .35, PODIUM.floor, front + .35, top, STRIP, .7);
  ring(front + .35, PODIUM.floor, RANKS[0]!.radius[0], PODIUM.floor, FLOOR);
  // The roller: a round beam of ivory on a smooth axle, a little over the coping.
  const round = (k: number): readonly [number, number] => [front - .02 + Math.cos(k * Math.PI / 3) * .13, top + .2 + Math.sin(k * Math.PI / 3) * .13];
  for (let k = 0; k < 6; k++) {
    const [r0, h0] = round(k), [r1, h1] = round(k + 1);
    ring(r0, h0, r1, h1, k > 2 ? IVORY_SHADE : IVORY, .74 + .13 * (1 + Math.sin((k + .5) * Math.PI / 3)));
  }
  for (const s of [-.07, .07]) {
    const p = (r: number, h: number): Point3 => across(site, bay - .5, s, r, h);
    m.face([p(front - .18, top), p(front + .14, top), p(front + .14, top + .36), p(front - .18, top + .36)], GILT, light);
  }
}

/** How a tusk leaves the wall, as metres over the arena and height; and the net between two of them. */
const TUSK = [[0, 3.42], [.55, 3.36], [1.1, 3.46], [1.6, 3.75]] as const, CORDS = 5, CORD = .014;

/** The nets of gold wire on their tusks, for an eye near enough to see a wire. */
export function drawArenaNets(m: CitySolids, site: ColosseumSite): void {
  const tuskAt = (t: number): readonly [number, number] => {
    const i = Math.max(0, Math.min(TUSK.length - 2, Math.floor(t * (TUSK.length - 1)))), f = t * (TUSK.length - 1) - i, a = TUSK[i]!, b = TUSK[i + 1]!;
    return [PODIUM.front - a[0] - (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  };
  for (let bay = 0; bay < BAYS; bay++) {
    const here = boxAt(bay), before = boxAt(bay - 1);
    if (!here || !before) drawTusk(m, site, bay - .5);
    if (here) continue;
    // The wires run slantwise both ways, and the net sags between its tusks.
    const net = (f: number, t: number): Point3 => { const [r, h] = tuskAt(t); return site.at(bay - .5 + f, depthOf(r), h - .16 * Math.sin(f * Math.PI) * (.35 + t * .65)); };
    const wire = (f0: number, t0: number, f1: number, t1: number): void => {
      m.face([net(f0, t0 - CORD), net(f1, t1 - CORD), net(f1, t1 + CORD), net(f0, t0 + CORD)], GILT, 1);
    };
    for (let k = -CORDS + 1; k < CORDS; k++) for (const way of [1, -1]) for (let part = 0; part < CORDS; part++) {
      const f0 = (k + part) / CORDS, f1 = (k + part + 1) / CORDS;
      if (f0 < -.001 || f1 > 1.001) continue;
      wire(way > 0 ? f0 : 1 - f0, part / CORDS, way > 0 ? f1 : 1 - f1, (part + 1) / CORDS);
    }
    for (let k = 0; k < 4; k++) wire(k / 4, 1 - CORD, (k + 1) / 4, 1 - CORD);
  }
}

function drawTusk(m: CitySolids, site: ColosseumSite, bay: number): void {
  const SIDES = 5, thick = [.09, .085, .06, .012];
  const p = (i: number, k: number): Point3 => { const [out, h] = TUSK[i]!, a = k * 2 * Math.PI / SIDES; return across(site, bay, Math.cos(a) * thick[i]!, PODIUM.front - out, h + Math.sin(a) * thick[i]!); };
  for (let i = 0; i < 3; i++) for (let k = 0; k < SIDES; k++) m.face([p(i, k), p(i, k + 1), p(i + 1, k + 1), p(i + 1, k)], IVORY, .84 + .14 * Math.sin((k + .5) * 2 * Math.PI / SIDES));
}
