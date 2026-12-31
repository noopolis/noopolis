// Check the positions the two renderers actually draw, in metres relative to the fountain.
import { readFileSync } from "node:fs";
import { expect, test, vi } from "vitest";
import { inFootprint, type Point2 } from "../../../shared/layout/index.ts";
import { basins, DORAL_PLACEMENTS, inTennisCourt, parkingSlotHash } from "../../../shared/three/doral-placement-test-support.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { useMeasuredDoral } from "../layout/doral-venue-test-support.ts";
import { DetailIndex, TILE } from "./city-detail-index.ts";
import { drawGroundWays } from "./city-ground-ways.ts";
import { loadDoralDrawing } from "./doral-parts.ts";
import { groundPalette, Layer, LAYERS } from "./city-ground-layers.ts";
import { BackdropSink, GroundSink } from "./city-backdrop-sink.ts";
import { CHECKPOINTS, NETS, PINS, drawDoralDetail } from "./city-doral-detail.ts";
import { COURT_CENTER, sandTrap } from "./doral-course.ts";
import { lagoonRoad } from "./doral-lagoon.ts";
import { wayProfile } from "./city-detail-streets.ts";
import { POOL_SHADES } from "./doral-umbrellas.ts";
import { VILLAS, villaPaving } from "./doral-villas.ts";
import * as vehicles from "./city-doral-vehicles.ts";

type SurveyRoof = { idx: number; ring10: number[] };
const survey = JSON.parse(readFileSync(new URL("../../../../../public/doral-scene/lidar-site.json", import.meta.url), "utf8")) as {
  roofPolys: SurveyRoof[]; townPolys: SurveyRoof[]; trees: number[]; townTrees: number[]; treeStride: number;
  cars: number[]; carKinds: number[]; bays: number[]; lamps: number[];
};
const rows = (items: number[], stride: number) => Array.from({ length: items.length / stride }, (_, i) => items.slice(i * stride, (i + 1) * stride));
const metres = ([x, z]: readonly [number, number]): Point2 => [(x + 151.5) * 2.4, (z + 13.5) * 2.4];
type Ring = readonly Point2[];
type Kind = "wall" | "water" | "court" | "bridge" | "arrival" | "stand-in" | "outside";
interface Shape {
  id: string; kind: Kind; rings: readonly Ring[]; left: number; right: number; low: number; high: number;
  crown?: Shape | undefined; attached?: number;
}

function shape(id: string, kind: Kind, rings: readonly Ring[], crown?: Shape): Shape {
  const xx = rings[0]!.map(p => p[0]), zz = rings[0]!.map(p => p[1]);
  return { id, kind, rings, left: Math.min(...xx), right: Math.max(...xx), low: Math.min(...zz), high: Math.max(...zz), crown };
}

function rect([x, z]: Point2, angle: number, length: number, width: number): Ring {
  const c = Math.cos(angle), s = Math.sin(angle), a = length / 2, b = width / 2;
  return [[-a, -b], [a, -b], [a, b], [-a, b]].map(([u, v]) => [x + c * u! - s * v!, z + s * u! + c * v!]);
}

const disc = ([x, z]: Point2, r: number): Ring => Array.from({ length: 24 }, (_, i) =>
  [x + r * Math.cos(i * Math.PI / 12), z + r * Math.sin(i * Math.PI / 12)]);

function crosses(a: Point2, b: Point2, c: Point2, d: Point2): boolean {
  const side = (p: Point2, q: Point2, r: Point2) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}

function overlaps(a: Shape, b: Shape): boolean {
  if (a.right < b.left || a.left > b.right || a.high < b.low || a.low > b.high) return false;
  return a.rings.some(r => r.some((p, i) => inFootprint(p, b.rings) ||
    b.rings.some(s => s.some((q, j) => crosses(p, r.at(i - 1)!, q, s.at(j - 1)!))))) ||
    b.rings[0]!.some(p => inFootprint(p, a.rings));
}

function parking(add: (s: Shape) => void): void {
  const bodies: readonly (readonly [number, number])[] = [[4.9, 1.84], [5.6, 2.1], [5.9, 2.1], [12, 2.56]] as const;
  const place = (id: string, x: number, z: number, yaw: number, kind: number) =>
    add(shape(id, "outside", [rect(metres([x, z]), Math.PI / 2 - yaw * Math.PI / 180, ...bodies[kind - 1]!)]));
  rows(survey.cars, 6).forEach(([x, z, a], i) => place(`car ${i}`, x! / 100, z! / 100, a!, survey.carKinds[i]!));
  rows(survey.bays, 4).forEach(([x, z, a, kind], j) => {
    if (!kind || kind === 5) return;
    const i = 4 * j, jitter = (n: number, k: number) => parkingSlotHash(n, k) - .5;
    place(`bay ${j}`, x! / 100 + jitter(i * 7 + 3, 11) * .16, z! / 100 + jitter(i, 3) * .16, a! + jitter(i, 17) * 3, kind);
  });
}

function roadside(add: (s: Shape) => void): void {
  const sizes: Record<keyof typeof vehicles, readonly [number, number]> = {
    drawPresidentialLimo: [5.56, 2.06], drawSecretServiceSuv: [5.7, 2.16], drawPoliceCruiser: [5.25, 2.05],
    drawPoliceMotorcycle: [2.2, .9], drawVipVan: [5.9, 2.12], drawCharterBus: [12, 2.56], drawRescueAmbulance: [6.4, 2.3],
    drawGolfCart: [2.65, 1.36], drawVipHelicopter: [16, 5.5],
  };
  const map = cityMap("doral"), square = map.bounds;
  let count = 0;
  try {
    for (const role of Object.keys(sizes) as (keyof typeof vehicles)[]) {
      vi.spyOn(vehicles, role).mockImplementation((_sink: unknown, x: number, _y: number, z: number, turn: number) => {
        const [u, v] = metres([x, z]);
        const kind = Math.hypot(u, v) < 35 ? "stand-in" : Math.abs(x + 113) < 3 && Math.abs(z - 34) < 9 ? "bridge" : "outside";
        add(shape(`${role} ${count++}`, kind, [rect([u, v], turn, ...sizes[role])]));
      });
    }
    drawDoralDetail(new BackdropSink(), new GroundSink(LAYERS), new DetailIndex(map),
      { square, box: square, ways: [], rails: [], platforms: [], furniture: [], barriers: [], quays: [] });
  } finally { vi.restoreAllMocks(); }
  expect(count).toBe(26);
}

test("all surveyed and staged objects clear one another, the shoreline, pool edges and both wall maps", () => {
  useMeasuredDoral();
  const map = cityMap("doral"), items: Shape[] = [], obstructions: Shape[] = [];
  const add = (s: Shape) => { items.push(s); };
  for (const b of map.buildings) {
    if (b.index !== 183) obstructions.push(shape(`house ${b.index}`, "wall", b.rings.map(r => r.map(metres))));
  }
  for (const b of [...survey.roofPolys, ...survey.townPolys]) {
    // The open porte cochere covers a drive, with no enclosing walls.
    if (b.idx !== 183) obstructions.push(shape(`roof ${b.idx}`, "wall", [rows(b.ring10, 2).map(([x, z]) => metres([x! / 10, z! / 10]))]));
  }
  map.water.forEach((body, i) => obstructions.push(shape(`lake ${i}`, "water", body.map(r => r.map(metres)))));
  basins.forEach((ring, i) => obstructions.push(shape(`pool ${i}`, "water", [ring.map(([x, z]): Point2 => [x, z])])));
  obstructions.push(shape("tennis enclosure", "court", [rect(metres(COURT_CENTER), 0, 42.6, 78.2)]));
  for (const villa of VILLAS) {
    const [house, door, step] = villa, turn = Math.atan2(step[1] - door[1], step[0] - door[0]);
    const center: Point2 = [door[0] + .68 * Math.cos(turn), door[1] + .68 * Math.sin(turn)];
    add({ attached: house, ...shape(`porch ${house}`, "outside", [rect(center, turn, 1.36, 2.26)]) });
    add({ attached: house, ...shape(`walk ${house}`, "outside", [villaPaving(villa).map(metres)]) });
  }
  POOL_SHADES.forEach((p, i) => add(shape(`shade ${i}`, "outside", [disc(metres(p), 1.45)])));
  NETS.forEach((p, i) => add(shape(`net ${i}`, "outside", [rect(metres(p), 0, 10.8, .08)])));
  PINS.forEach((p, i) => add(shape(`pin ${i}`, "outside", [disc(metres(p), .06)])));
  for (const [u, v, angle, tent, sides] of CHECKPOINTS) {
    const [x, z] = metres([u, v]), c = Math.cos(angle), s = Math.sin(angle);
    const at = (a: number, b: number): Point2 => [x + a * c - b * s, z + a * s + b * c];
    for (const side of sides) {
      add(shape(`barrier ${u}/${side}`, "outside", [rect(at(0, 9.5 * side), angle, .68, 15.5)]));
    }
    if (tent) for (const side of [-1, 1]) {
      for (const along of [1.4, 6.6]) add(shape(`tent ${u}/${side}/${along}`, "outside", [disc(at(along, side * 2.6), .08)]));
    }
  }
  const [gx, gz] = metres([-94, 86]), turn = -2.36;
  add(shape("gatehouse", "outside", [rect([gx, gz], turn, 5.2, 3.6)]));
  for (const offset of [-19.5, 10.5]) add(shape(`gate wing ${offset}`, "outside",
    [rect([gx - Math.sin(turn) * offset, gz + Math.cos(turn) * offset], turn, 1.2, 7.5)]));
  parking(add);
  roadside(add);
  rows(survey.lamps, 2).forEach(([x, z], i) => add(shape(`lamp ${i}`, "outside", [disc(metres([x! / 10, z! / 10]), .13)])));
  rows([...survey.trees, ...survey.townTrees], survey.treeStride).forEach(([u, v, h, spread, kind], i) => {
    const ux = u! / 10, vz = v! / 10, p = metres([ux, vz]), [x, z] = p;
    if (Math.hypot(x, z) < 60 || Math.hypot(x + 73.2, z - 70.8) < 36 || inTennisCourt(ux, vz)) return; // replaced by courts or fenced tennis
    const radius = Math.max(2, spread! / 10), palm = kind! < 4;
    const reach = Math.max(palm ? 1.25 : 1, .59 * radius, palm ? .04 * h! / 10 + .14 * radius : 0);
    const trunk = Math.max(.24, radius * (palm ? .045 : .055));
    add(shape(`tree ${i}`, "outside", [disc(p, trunk)], shape(`crown ${i}`, "outside", [disc(p, reach)])));
  });
  const sizes: Record<string, readonly [number, number]> = {
    limousine: [5.56, 2.1], "escort-suv": [5.7, 2.17], "sedan-black": [4.87, 2.03], "suv-black": [5.35, 2.43], "golf-cart": [2.6, 1.3],
  };
  for (const { key, part, pos: [x, , z], rotY, crownOnly } of DORAL_PLACEMENTS) {
    const body = sizes[part];
    if (body) add(shape(key, "arrival", [rect([x, z], Math.PI / 2 - rotY, ...body)]));
    if ((part.includes("palm") && !crownOnly) || part.includes("urn")) add(shape(key, "arrival", [disc([x, z], part.includes("urn") ? .48 : .22)]));
  }
  expect(items.length).toBeGreaterThan(3800);
  const hits: string[] = [];
  for (const [i, a] of items.entries()) {
    for (const b of obstructions) {
      if (b.kind === "water" && a.kind === "bridge") continue; // deck spans the lagoon
      if (b.kind === "court" && a.id.startsWith("net ")) continue; // nets stand inside the fenced court enclosure
      if (a.attached && (b.id === `house ${a.attached}` || b.id === `roof ${a.attached}`)) continue;
      const footprint = b.kind === "wall" ? a.crown ?? a : a;
      if (overlaps(footprint, b)) hits.push(`${footprint.id} in ${b.id}`);
    }
    for (let j = 0; j < i; j++) {
      const b = items[j]!;
      if (a.attached && a.attached === b.attached) continue; // steps meet the path
      if (a.kind === "arrival" && b.kind === "stand-in") continue; // mutually exclusive
      if (overlaps(a, b)) hits.push(`${a.id} on ${b.id}`);
    }
  }
  // Adjacent positions on the two open road links. Both ends can clear a fence that crosses the link.
  const bend: Point2 = [157.139, 271.547];
  for (const [x, z] of [[151.404, 268.717], [158.478, 266.163]] as const) {
    const turn = Math.atan2(z - bend[1], x - bend[0]), length = Math.hypot(z - bend[1], x - bend[0]);
    const lane = shape("frontage road", "outside", [rect([(x + bend[0]) / 2, (z + bend[1]) / 2], turn, length, .75)]);
    for (const item of items) if (overlaps(item, lane)) hits.push(`${item.id} in frontage road`);
  }
  expect(hits).toEqual([]);
});

test("the bridge joins the road and all four nets paint over the surround across 48-unit tiles", () => {
  useMeasuredDoral();
  const map = cityMap("doral"), [bx0, bx1, bz0, bz1] = map.bounds, detail = new DetailIndex(map);
  const drawn: { layer: number; color: readonly [number, number, number]; ring: Ring }[] = [];
  for (let tx = bx0; tx < bx1; tx += TILE) for (let tz = bz0; tz < bz1; tz += TILE) {
    const sq: [number, number, number, number] = [tx, tx + TILE, tz, tz + TILE];
    const ground = new GroundSink(LAYERS), quads = vi.spyOn(ground, "quad");
    drawDoralDetail(new BackdropSink(), ground, detail,
      { square: sq, box: sq, ways: [], rails: [], platforms: [], furniture: [], barriers: [], quays: [] });
    for (const [layer, a, b, c, d, color] of quads.mock.calls) {
      drawn.push({ layer, color, ring: [a, b, c, d].map(([x, , z]): Point2 => [x, z]) });
    }
  }
  const crossing = map.ways.find(w => w.points.some(([x, z]) => x === -109.8 && z === 15.1))!;
  const { half, y } = wayProfile(crossing, map.city);
  const bridgeGround = new GroundSink(LAYERS), bridgeQuads = vi.spyOn(bridgeGround, "quad");
  const approaches = lagoonRoad(bridgeGround, crossing.points, half, y, [.55, .55, .54]);
  expect(approaches).toHaveLength(2);
  for (const [layer, a, b, c, d, color] of bridgeQuads.mock.calls) {
    drawn.push({ layer, color, ring: [a, b, c, d].map(([x, , z]): Point2 => [x, z]) });
  }
  const covered = (p: Point2): boolean => drawn.some(q => inFootprint(p, [q.ring]));
  for (const point of [[-115.65, 45.4], [-114.2, 39.8], [-109.85, 15.3]] as const) expect(covered([...point])).toBe(true);
  for (const x of [-225.6, -217.1, -208.6]) {
    for (const z of [50.5, 66.45, 82.4]) expect(covered([x, z])).toBe(true);
  }
  for (const [x, z] of NETS) {
    for (const dx of [-5.4, 5.4]) for (const dz of [-11.9, 11.9]) {
      expect(covered([x + dx / 2.4, z + dz / 2.4])).toBe(true);
    }
    const atNet = drawn.filter(q => inFootprint([x, z], [q.ring]));
    const greenLayer = Math.max(...atNet.filter(q => q.color[1] > q.color[2] && q.color[0] < .5).map(q => q.layer));
    const blueLayer = Math.min(...atNet.filter(q => q.color[2] > q.color[0] + .1).map(q => q.layer));
    const lineLayer = Math.min(...atNet.filter(q => q.color[0] > .7 && q.color[1] > .7).map(q => q.layer));
    expect(blueLayer).toBeGreaterThan(greenLayer);
    expect(lineLayer).toBeGreaterThan(blueLayer);
  }
});

test("cut grass banks stand above raked sand on all surveyed holes", () => {
  useMeasuredDoral();
  const ground = new GroundSink(LAYERS), slopes = vi.spyOn(ground, "quad"), beds = vi.spyOn(ground, "polygon");
  const holes = cityMap("doral").cover.filter(c => c.kind === "playground");
  expect(holes.length).toBeGreaterThan(99);
  for (const hole of holes) sandTrap(ground, hole);
  expect(beds).toHaveBeenCalledTimes(holes.length);
  const [, , bed, colour] = beds.mock.calls[0]!;
  expect(colour).toEqual([200 / 255, 185 / 255, 150 / 255]);
  const cuts = slopes.mock.calls.filter((_, i) => i % 3 === 2);
  expect(cuts.length).toBe(holes.reduce((n, hole) => n + hole.rings.reduce((m, r) => m + r.length, 0), 0));
  expect(cuts.every(([, a, b, c, d]) => a[1] > bed + .05 && b[1] > c[1] && d[1] < bed + .01)).toBe(true);
});

test("every survey lamp and palm clears both marked lanes by half a metre", async () => {
  useMeasuredDoral();
  const map = cityMap("doral"), ground = new GroundSink(LAYERS), quads = vi.spyOn(ground, "quad");
  await loadDoralDrawing(map.city);
  const approach = map.ways.filter(way => way.points.some(([x, z]) => x === -109.8 && z === 15.1));
  expect(approach).toHaveLength(1);
  drawGroundWays(ground, new DetailIndex(map), approach, () => undefined, groundPalette(map.city), map);
  const lanes = quads.mock.calls.filter(([, , , , , , surface]) => Math.floor(surface) === 8)
    .map(([, a, b, c, d], i) => shape(`paving ${i}`, "bridge", [[a, b, c, d].map(([x, , z]) => metres([x, z]))]));
  expect(lanes.length).toBeGreaterThan(20);
  const headings = quads.mock.calls.filter(([layer, , , , , , surface]) => layer === Layer.main && Math.floor(surface) === 8)
    .map(([, a, b, c, d]) => Math.atan2(b[2] + c[2] - a[2] - d[2], b[0] + c[0] - a[0] - d[0]));
  for (let i = 1; i < headings.length; i++) expect(Math.abs(headings[i]! - headings[i - 1]!)).toBeLessThan(.08);
  const fixed = [...rows(survey.lamps, 2), ...rows([...survey.trees, ...survey.townTrees], survey.treeStride).filter(t => t[4]! < 4)];
  expect(fixed.length).toBeGreaterThan(300);
  const hits: number[][] = [];
  for (const item of fixed) {
    const [x, z] = item, p = metres([x! / 10, z! / 10]);
    const object = shape("lamp or palm", "outside", [disc(p, .50 + (item.length === 2 ? .13 : Math.max(.24, item[3]! * .0045)))]);
    if (lanes.some(lane => overlaps(lane, object))) hits.push([x! / 10, z! / 10]);
  }
  expect(hits).toEqual([]);
});
