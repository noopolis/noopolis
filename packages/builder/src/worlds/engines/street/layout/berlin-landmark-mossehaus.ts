// Mossehaus (Schützenstraße and Jerusalemer Straße, Erich Mendelsohn's rebuilt corner of 1923): the house of the Berliner
// Tageblatt in the old press quarter. Newsprint-cream walls carry Mendelsohn's dark ribbon windows round the street
// fronts, a gold rule over the shopfronts, and the rounded corner rises a storey above the eaves with the house's name on
// its roof, as the Zeitungsviertel's houses carried their papers'. Inside: the front desk, the studio and the smaller
// desks below; above, the conference room, the board wall and the biggest desk on the open floor of the far wing.
import { citySolids, illuminated, inFootprint, type CitySolids, type FloorFixtures, type PlaceFrame, bodyScale } from "../../../shared/layout/index.ts";
import { GOLD, INK, INK_SOFT, masthead, NEWSPRINT as PAPER, readingFrame } from "./clank-and-slop-board.ts";
import { band, cap, edgesOf, onEdge, opening, polygon, walls, type Edge } from "./city-landmark-kit.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { room } from "./city-map-rooms.ts";
import { spareProgram } from "./landmark-program.ts";
import { MOSSEHAUS_FINISH } from "./skin-berlin-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";

const metres = (m: number): number => m / CITY_UNIT;
const FLOOR_Y = 0.136;
const NAME = "MOSSEHAUS", MOTTO = "BERLINER TAGEBLATT";
const PAPER_SHADE = "#ece3d0";
const RIBBON = "#1c1813";
const ROOF = "#6b5f4e";

const EAVE = metres(17);
const CROWN_TOP = metres(21);
export const MOSSEHAUS_TOP = metres(26);
const PODIUM = metres(4.6);
const STOREYS = 4;

// The street corner: where the longest front (Schützenstraße) meets the nearest other long front, round the corner.
interface Corner { front: Edge; side: Edge; apex: Point2; out: Point2 }
function streetCorner(ring: readonly Point2[]): Corner | undefined {
  const edges = edgesOf(ring, 0.05), count = edges.length;
  if (count < 3) return undefined;
  const at = edges.reduce((best, e, i) => (e.length > (edges[best]?.length ?? 0) ? i : best), 0);
  const front = edges[at]!;
  let found: Corner | undefined, gap = Infinity;
  for (const dir of [1, -1])
    for (let k = 1; k <= 8; k++) {
      const side = edges[(at + dir * k + count * 8) % count]!;
      if (side.length < 8) continue;
      const [p, q] = dir > 0 ? [front.b, side.a] : [front.a, side.b];
      const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
      if (d < gap) {
        const sum: Point2 = [front.n[0] + side.n[0], front.n[1] + side.n[1]], len = Math.hypot(sum[0], sum[1]) || 1;
        gap = d;
        found = { front, side, apex: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], out: [sum[0] / len, sum[1] / len] };
      }
      break;
    }
  return found;
}

export function drawMossehaus(m: CitySolids, _map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [];
  if (outer.length < 3) return b.top;
  const eave = Math.max(EAVE, b.top);
  // 1. Dark shopfront base under a gold rule, newsprint walls above it and a low ink cornice.
  walls(m, outer, 0, PODIUM, INK_SOFT);
  walls(m, outer, PODIUM, eave, PAPER);
  cap(m, outer, eave, ROOF, 0.9);
  const step = (eave - PODIUM - 0.4) / STOREYS;
  for (const e of edgesOf(outer, 0.7)) {
    band(m, e, PODIUM - 0.1, 0.18, 0.12, GOLD);
    band(m, e, eave - 0.32, 0.32, 0.16, INK);
    // Mendelsohn's ribbon windows: one dark band of glass a storey, running the whole front.
    for (let s = 0; s < STOREYS; s++)
      band(m, e, PODIUM + 0.3 + s * step, step * 0.52, 0.03, illuminated(RIBBON, (s + Math.round(e.length)) % 3 !== 0));
    if (e.length > 3) {
      const doors = Math.max(1, Math.round(e.length / 3.4));
      for (let i = 0; i < doors; i++)
        opening(m, e, { at: ((i + 0.5) * e.length) / doors, y: 0.12, width: Math.min(2.2, (e.length / doors) * 0.7), height: PODIUM - 0.5,
          head: "square", glass: illuminated(RIBBON, i % 2 === 0), frame: PAPER_SHADE, mullions: 1 });
    }
  }
  const corner = streetCorner(outer);
  if (!corner) return eave;
  const { apex, out } = corner;
  // 2. The rounded corner rises a storey over the eaves in rings of paper and ribbon glass.
  const r = 3.2, cx = apex[0] - out[0] * r * 0.85, cz = apex[1] - out[1] * r * 0.85;
  const drum = polygon(cx, cz, r, 24);
  walls(m, drum, PODIUM, CROWN_TOP, PAPER);
  cap(m, drum, CROWN_TOP, ROOF, 0.9);
  for (let y = PODIUM + 0.3; y < CROWN_TOP - 0.6; y += step) {
    walls(m, polygon(cx, cz, r + 0.03, 24), y, y + step * 0.52, illuminated(RIBBON, true));
  }
  walls(m, polygon(cx, cz, r + 0.12, 24), CROWN_TOP - 0.34, CROWN_TOP, INK);
  // 3. The house's name on the corner's roof, facing both streets, over the paper it was built for.
  const u = readingFrame(out);
  const roof: Point2 = [cx - out[0] * 0.4, cz - out[1] * 0.4];
  for (const side of [-1, 1]) m.box(roof[0] + u[0] * side * 2.2, CROWN_TOP, roof[1] + u[1] * side * 2.2, 0.12, 0.5, 0.12, INK);
  return Math.max(masthead(m, roof, CROWN_TOP + 0.45, out, 0.1, true, NAME, MOTTO), CROWN_TOP);
}

// Desk rows down the newsroom floor, screens on the wall at its head and the day's front pages pinned along it; above,
// the board wall where the lineup is planned. Furniture is at the building's interior scale (`k` units a metre).
function mossehausFixtures(frame: PlaceFrame): FloorFixtures[] {
  const { layout } = frame, k = bodyScale(layout);
  const [z0, z1] = layout.hall;
  const [x0, x1] = layout.hallRun;
  const mid = (z0 + z1) / 2, cx = (x0 + x1) / 2;
  const inside = (x: number, z: number): boolean => inFootprint([x, z], frame.rings);
  const pages = (m: CitySolids, z: number, lit: boolean): void => {
    for (let i = 0, x = x0 + 0.6 * k; x < x1 - 0.6 * k; i++, x += 1.4 * k)
      if (inside(x, z)) {
        m.box(x, FLOOR_Y + 1.05 * k, z, 0.9 * k, 1.2 * k, 0.04, illuminated(i % 4 === 3 ? GOLD : PAPER, lit));
        m.box(x, FLOOR_Y + 1.95 * k, z, 0.7 * k, 0.08 * k, 0.05, INK);
      }
  };
  const f0 = citySolids();
  pages(f0, z0 + 0.06, false);
  if (inside(cx, mid)) f0.box(cx, FLOOR_Y, mid, 2.4 * k, 1.05 * k, 0.6 * k, INK_SOFT);
  const f1 = citySolids();
  for (let i = -1; i <= 1; i++)
    if (inside(cx + i * 1.2 * k, z0 + 0.08)) {
      f1.box(cx + i * 1.2 * k, FLOOR_Y + 1.0 * k, z0 + 0.08, 1.12 * k, 0.66 * k, 0.05, INK);
      f1.box(cx + i * 1.2 * k, FLOOR_Y + 1.04 * k, z0 + 0.11, 1.0 * k, 0.56 * k, 0.02, illuminated(i ? PAPER : GOLD, true));
    }
  pages(f1, z1 - 0.06, true);
  return [
    { faces: f0.faces, labels: [{ name: "Newsroom floor", at: [cx, 0.7, mid] }] },
    { faces: f1.faces, labels: [{ name: "Board wall", at: [cx, 0.8, z0 + 0.5] }] },
  ];
}

const MOSSEHAUS_SPARE = spareProgram([
  [["storage", "Paper store"], ["breakroom", "Coffee corner"], ["archive", "The Morgue"]],
  [["office", "Copy desk"], ["archive", "Back issues"], ["breakroom", "Late-edition lounge"]],
]);

export const MOSSEHAUS: MapLandmark = {
  top: MOSSEHAUS_TOP,
  noRoofName: true,
  draw: drawMossehaus,
  plan(_map, b, own) {
    // Each team's room takes floor in proportion to its desks; the newsroom is open plan, so no spare rooms fill it.
    // Upstairs the biggest desk takes the middle of the wing, where the open floor of the far wing joins it, between the
    // conference room on the corner and the next desk; the rest work below.
    const rooms = own.flat().filter((r) => r.people.length).map((r) => ({ ...r, share: Math.max(1, r.people.length / 2) }))
      .sort((a, b) => a.people.length - b.people.length);
    const biggest = rooms.pop();
    const below = rooms.slice(0, Math.ceil(rooms.length / 2)), above = rooms.slice(below.length);
    const corner = streetCorner(b.rings[0] ?? []);
    const front = corner?.front;
    // The plan runs along the Schützenstraße wing, its hall through the middle of that wing.
    const through: Point2 = front ? onEdge(front, front.length / 2, -3) : b.centre;
    return {
      floors: [
        [room("reception", "Front desk"), room("ops", "Studio"), ...below],
        [room("meeting", "Conference room", 2), ...(biggest ? [biggest] : []), ...above],
      ],
      spare: MOSSEHAUS_SPARE,
      storeys: 2,
      fill: false,
      eave: metres(9),
      axis: front?.u ?? [1, 0],
      hall: { width: 3.6, through },
      finish: MOSSEHAUS_FINISH,
      what: "Mossehaus, Erich Mendelsohn's corner for the Berliner Tageblatt (1923)",
      fixtures: mossehausFixtures,
    };
  },
};
