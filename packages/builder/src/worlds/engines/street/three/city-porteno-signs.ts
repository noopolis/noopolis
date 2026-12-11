import { cafeTable, citySolids, inFootprint, type Point2 } from "../../../shared/layout/index.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import type { MapBuilding } from "../layout/city-map-data.ts";
import { WALK_Y } from "../layout/city-map-levels.ts";
import { cityById } from "../layout/city-registry.ts";
import { LETTER_ROWS, letteringWidth } from "../layout/landmark-lettering.ts";
import { appendFaces, block } from "./city-detail-parts.ts";
import { hashOf, rgb, type BackdropSink, type Point3, type Rgb } from "./city-backdrop-sink.ts";
import type { ExposedEdge } from "./city-backdrop-zakkyo.ts";
import type { DetailIndex } from "./city-detail-index.ts";

interface ShopShell { building: MapBuilding; floor: number }

const GOLD = rgb("#edc076"), CREAM = rgb("#faeace"), INK = rgb("#272724"), GREEN = rgb("#19483f");
const WINE = rgb("#78292a"), MAHOGANY = rgb("#613a29"), BRASS = rgb("#bc8652"), GLASS = rgb("#28383b");

export function frontFrame({a, b, length}: ExposedEdge) {
  const east = (b[0] - a[0]) / length, south = (b[1] - a[1]) / length;
  const yaw = Math.atan2(south, east);
  const at = (run: number, out: number, y: number): Point3 =>
    [a[0] + east * run + south * out, y, a[1] + south * run - east * out];
  return { at, yaw, length };
}

export type Front = ReturnType<typeof frontFrame>;

export function fileteado(sink: BackdropSink, front: Front, name: string, bottom: number, width: number, ink = GREEN,
  centre = front.length / 2, out = .09): void {
  const { at } = front, left = centre - width / 2, right = left + width;
  const height = Math.min(.34, width * .19), pixel = Math.min(height / 11, width * .71 / letteringWidth(name));
  const rect = (start: number, end: number, low: number, high: number, distance: number, paint: Rgb) =>
    sink.quad(at(start, distance, low), at(end, distance, low), at(end, distance, high), at(start, distance, high), paint);
  rect(left, right, bottom, bottom + height, out, ink);
  for (const fraction of [.07, .93]) {
    const y = bottom + height * fraction;
    rect(left + .03, right - .03, y, y + .009, out + .006, BRASS);
  }
  let pen = centre + letteringWidth(name) * pixel / 2;
  for (const char of name) {
    const rows = LETTER_ROWS[char];
    rows?.forEach((bits, row) => {
      const y = bottom + height / 2 + (2.5 - row) * pixel;
      for (let col = 0; col < 5; col++) {
        if (!(bits & (16 >> col))) continue;
        const start = col;
        while (col < 4 && (bits & (8 >> col))) col++;
        rect(pen - (col + 1) * pixel, pen - start * pixel, y, y + pixel, out + .009, CREAM);
      }
    });
    pen -= (rows ? 6 : 4) * pixel;
  }
  for (const side of [-1, 1]) {
    const run = centre + side * width * .425, y = bottom + height * .5;
    sink.quad(at(run - .06, out + .01, y), at(run, out + .01, y + .05), at(run + .06, out + .01, y), at(run, out + .01, y - .05), GOLD);
    for (const sign of [-1, 1]) {
      const point = (fraction: number, rise: number) => at(run + fraction * width * .055 * side, out + .011, y + sign * height * rise);
      sink.triangle(point(-1, .14), point(.5, .28), point(.84, .13), GOLD);
    }
  }
}

export function tortoniFront(index: DetailIndex, shell: ShopShell, edge: ExposedEdge): boolean {
  if (index.map.city !== "buenos-aires" || edge.length < 4 || edge.a[0] <= edge.b[0]) return false;
  const address = cityById(index.map.city).projection.project(-34.60869, -58.378306);
  return Math.abs(edge.a[1] - address[1]) < 1 && inFootprint(address, shell.building.rings);
}

function terrace(sink: BackdropSink, index: DetailIndex, {at, length, yaw}: Front) {
  const tables = Math.min(5, Math.floor(length / 1.12));
  for (let slot = 0; slot < tables; slot++) {
    const run = length * (slot + .5) / tables;
    if (Math.abs(run - length / 2) < .64) continue;
    const [east, , south] = at(run, .74, WALK_Y);
    if (index.inBuilding(east, south) || index.onCarriageway(east, south, .45)) continue;
    if (index.map.trees.some(([x,z]) => Math.abs(x - east) < .51 && Math.abs(z - south) < .51)) continue;
    const table = citySolids();
    cafeTable(table, 0, 0, yaw);
    appendFaces(sink, table.faces.map(face => ({ ...face, points: face.points.map(([x, y, z]) =>
      [east + x! / CITY_UNIT, WALK_Y + (y! - .14) / CITY_UNIT, south + z! / CITY_UNIT]) })));
  }
}

export function shopFront(sink: BackdropSink, index: DetailIndex, shell: ShopShell, edge: ExposedEdge, seed: number) {
  const front = frontFrame(edge), { length, at, yaw } = front, floor = shell.floor;
  if (length < 1.95 || floor > .5) return;
  const tortoni = tortoniFront(index, shell, edge);
  const name = tortoni ? "GRAN CAFE TORTONI" : shell.building.name?.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase();
  const cafe = tortoni || !!name?.match(/\b(CAFE|BAR|CONFITERIA)\b/);
  const fascia = tortoni ? MAHOGANY : [GREEN, WINE, INK, MAHOGANY][hashOf(seed) % 4]!;
  if (tortoni) {
    for (let panel = 0; panel < 7; panel++) {
      const run = length * (panel + .5) / 7, width = length / 7;
      const place = (y: number, out: number, w: number, h: number, d: number, paint: Rgb) =>
        block(sink, ...at(run, out, floor + y), w, h, d, paint, yaw);
      place(.03, .061, width, 1.35, .1, MAHOGANY);
      place(.22, .12, width - .075, .94, .03, GLASS);
      place(1.2, .12, width - .075, .13, .03, BRASS);
      place(.23, .14, .025, .94, .024, BRASS);
    }
    block(sink, ...at(length / 2, .54, floor + 1.31), length, .044, 1.12, GREEN, yaw);
    block(sink, ...at(length / 2, 1.08, floor + 1.18), length, .14, .055, BRASS, yaw);
  }
  if (cafe) terrace(sink, index, front);
  if (!name && hashOf(seed) % 4) return;
  const label = name?.replace(/[^A-Z '&.-]/g, "").trim() || ["BAR", "PAN", "KIOSCO", "LIBROS", "PIZZA"][hashOf(seed + 13) % 5]!;
  fileteado(sink, front, label.slice(0, 20), floor + (tortoni ? 1.34 : 1.29), Math.min(5, length * .92), fascia, length / 2, tortoni ? .18 : .08);
}

export function newsstand(sink: BackdropSink, point: Point2, along: Point2) {
  const edge: ExposedEdge = { index: 0, length: 1.42, a: [point[0] - along[0] * .71, point[1] - along[1] * .71],
    b: [point[0] + along[0] * .71, point[1] + along[1] * .71] };
  const front = frontFrame(edge), {at,yaw} = front;
  block(sink, ...at(.71, 0, WALK_Y), 1.42, .94, .58, GREEN, yaw);
  block(sink, ...at(.71, .12, WALK_Y + .92), 1.6, .055, .96, INK, yaw);
  block(sink, ...at(.71, .31, WALK_Y + .26), 1.28, .58, .08, INK, yaw);
  fileteado(sink, front, "DIARIOS", WALK_Y + .74, 1.37, GREEN, .71, .39);
  for (let row = 0; row < 3; row++) for (let col = 0; col < 8; col++) {
    const run = .18 + col * .15, y = WALK_Y + .16 + row * .18, out = .44 - row * .028;
    block(sink, ...at(run, out, y), .137, .17, .03, CREAM, yaw);
    const color = [WINE, GREEN, INK, BRASS][hashOf(row * 8 + col) % 4]!;
    block(sink, ...at(run, out + .019, y + .073), .124, .071, .012, color, yaw);
  }
}
