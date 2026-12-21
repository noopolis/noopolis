import type { MapBox as Rect } from "./city-map-buildings.ts";
import { citySolids, clipRing, earClip, illuminated, keyhole, ringArea, type AncientPalette, type CitySolids, type Material, type Point2 } from "../../../shared/layout/index.ts";
import { courtOpening, rectangle, type HouseDoor, type HousePlan, type HouseRoom } from "./ancient-house-plan.ts";
import { bridgeRoofHoles, drawHouseRoof, drawHouseRoofDetail, type RoofCourt } from "./ancient-house-roof.ts";
import { bakery, course, jar, salesBench, sideBench, shopThreshold, shrine } from "./ancient-shop-kit.ts";
import { boxOf, nearestOnRing } from "./city-map-plane.ts";
import type { Point3 } from "./street-path-types.ts";

export interface HouseFinish {
  height: number;
  finishes?: AncientPalette;
  courts?: Record<string, Rect>;
  materials?: Readonly<Record<string, Material>>;
  storey?: number;
  rich?: boolean;
  // Draws a waterproof red-ochre lower dado (0.12..0.92 m) + cream fillet on plain Roman interior walls.
  interiorDado?: boolean;
  plaster?: string;
  // Interior doorway lintel height (metres); vaulted rooms like the Lupanar set this below the vault springing.
  lintel?: number;
  // Optional cutaway ceiling cap (metres): caps interior walls/columns cleanly and omits overhead roof beams.
  wallCap?: number;
  pavedCourts?: ReadonlySet<string>;
  customRoom?: (m: CitySolids, room: HouseRoom, detail: boolean) => boolean;
}

const stone = "#c9b191", wood = "#73432d", ivory = "#f4e3bf", red = "#9e3824", dark = "#382723";
const wallPoint = ([x, z]: Point2, y: number): Point3 => [x, y, z];

function paving(m: CitySolids, rings: Point2[][], y: number, paint: Material): void {
  const poly = rings.length > 2 ? bridgeRoofHoles(rings[0]!, rings.slice(1)) : keyhole(rings);
  for (const tri of earClip(poly)) m.face(tri.map((p) => wallPoint(p, y)), paint);
}

function walls(m: CitySolids, ring: Point2[], id: string, base: number, top: number, openings: HouseDoor[],
  finish: HouseFinish, exterior: boolean, trimOnly = false): void {
  const ornate = !exterior && finish.rich;
  const wallTop = !exterior && finish.wallCap !== undefined ? Math.min(top, finish.wallCap) : top;
  ring.forEach(([x, z], i) => {
    const [u, v] = ring[(i + 1) % ring.length]!, len = Math.hypot(u - x, v - z);
    if (len < .005) return;
    const c = (u - x) / len, s = (v - z) / len;
    const p = (t: number, y: number, d = 0): Point3 => [x + t * c - d * s, y, z + t * s + d * c];
    const key = trimOnly ? id : id + "/wall/" + i;
    m.tag(key);
    const paint = finish.materials?.[key] ?? finish.plaster ?? "#e5c290";
    const band = (a: number, b: number, y: number, h: number, color: Material, d = 0): void => {
      const hi = Math.min(h, wallTop);
      if (hi > y && b > a) m.face([p(a, y, d), p(b, y, d), p(b, hi, d), p(a, hi, d)], color, .91 + .08 * s);
    };
    const solid = (a: number, b: number): void => {
      if (b - a < .001) return;
      if (trimOnly) {
        band(a, b, base + .84, base + .89, "#e8d2ac", -.006);
        band(a, b, wallTop - .25, wallTop, wood, -.018);
      } else if (exterior) {
        if (!base) band(a, b, base - 6.5, base + .05, "#a19581");
        band(a, b, base + (base ? 0 : .05), base + .89, "#ad5136");
        band(a, b, base + .89, wallTop, paint);
      } else if (ornate && !finish.materials?.[key]) {
        band(a, b, base, base + .15, dark);
        band(a, b, base + .15, base + .85, "#632b21");
        band(a, b, base + .85, base + .91, ivory);
        band(a, b, base + .91, base + 2.99, red);
        band(a, b, base + 2.99, wallTop, paint);
        if (wallTop > base + 3.22) band(a, b, base + 3.1, base + 3.21, wood, .008);
        const bays = Math.max(1, Math.round((b - a) / 1.52));
        for (let j = 0; j < bays && b - a > .64; j++) {
          const left = a + (b - a) * j / bays + .12, right = a + (b - a) * (j + 1) / bays - .12;
          band(left, right, base + 1.04, base + 2.84, "#e4b45c", .007);
          band(left + .033, right - .033, base + 1.08, base + 2.8, j % 2 ? "#c47437" : "#973322", .013);
          band(left - .1, left - .056, base + .91, base + 2.99, dark, .009);
        }
      } else if (!exterior && finish.interiorDado && !finish.materials?.[key] && wallTop > base + 0.96) {
        band(a, b, base, base + .12, dark);
        band(a, b, base + .12, base + .92, red);
        band(a, b, base + .92, base + .96, "#e8d2ac");
        band(a, b, base + .96, wallTop, paint);
      } else band(a, b, base, wallTop, paint);
    };
    const cuts: [number, number][] = [];
    for (const [, , px, pz, w] of openings) {
      const t = (px - x) * c + (pz - z) * s, d = (pz - z) * c - (px - x) * s;
      if (Math.abs(d) > w / 2 + .18) continue;
      const half = Math.sqrt((w / 2 + .18) ** 2 - d * d);
      const a = Math.max(0, t - half), b = Math.min(len, t + half);
      if (a < b) cuts.push([a, b]);
    }
    let from = 0;
    for (const [a, b] of cuts.sort((l, r) => l[0] - r[0])) {
      if (b <= from) continue;
      solid(from, a);
      if (!trimOnly) {
        const lintel = base + (exterior ? 2.72 : (finish.lintel ?? 2.56));
        if (exterior && !base) band(Math.max(a, from), b, -6.5, 0, "#a19581");
        band(Math.max(a, from), b, lintel, wallTop, paint);
        if (!exterior && lintel + .14 <= wallTop) band(Math.max(a, from), b, lintel, lintel + .14, wood, .012);
      }
      from = b;
    }
    solid(from, len);
  });
}

function drawColumn(m: CitySolids, u: number, t: number, topY: number, rich: boolean, redDado: boolean): void {
  const shaftTop = Math.max(1.45, topY - 0.49);
  m.box(u, 0, t, .48, .23, .48, stone);
  if (rich || redDado) {
    // Non-overlapping stacked 16-sided courses prevent sleeve-vs-shaft z-fighting on painted columns.
    const dadoTop = Math.min(1.3, shaftTop - 0.14);
    course(m, u, .23, t, .228, .2, .11, stone, 16);
    if (dadoTop > 0.36) course(m, u, .34, t, .192, .178, dadoTop - 0.34, red, 16);
    if (shaftTop - 0.14 > dadoTop) course(m, u, dadoTop, t, .178, .15, shaftTop - 0.14 - dadoTop, ivory, 16);
    course(m, u, shaftTop - 0.14, t, .15, .23, .14, stone, 16);
  } else {
    course(m, u, .23, t, .195, .152, shaftTop - 0.23, ivory, 12);
  }
  m.box(u, shaftTop, t, .46, .26, .46, ivory);
}

function atriumCourt(m: CitySolids, [l, r, a, b]: Rect, h: number, rich: boolean, tetrastyle: boolean, wallCap?: number): void {
  const x = (l + r) / 2, z = (a + b) / 2, w = r - l, d = b - a;
  const colTop = wallCap !== undefined ? Math.min(h, wallCap) : h;
  // Recessed marble catch basin: floor at -0.18 m, turquoise water at -0.04 m, curb rising to +0.13 m.
  m.box(x, -.22, z, w, .04, d, "#c4baa4");
  m.box(x, -.08, z, Math.max(.2, w - .08), .04, Math.max(.2, d - .08), "#528987");
  if (rich) {
    for (const radius of [.21, .34, .49]) course(m, x - .29, -.036, z + .46, radius, radius + .014, .002, "#97b6aa", 24);
    for (let i = 0; i < 6; i++) {
      const px = l + w * (i + .5) / 6;
      for (const sign of [-1, 1]) m.box(px, .135, z + sign * d / 2, w / 6 - .014, .02, .22, i % 2 ? "#e5cfac" : ivory);
    }
  }
  for (const sign of [-1, 1]) {
    const u = x + w * sign / 2, v = z + d * sign / 2;
    // Recessed inner basin walls descending to -0.18 m and rising into the marble curb (+0.13 m).
    m.box(u, -.18, z, .16, .31, d + .16, ivory);
    m.box(x, -.18, v, Math.max(.1, w - .16), .31, .16, ivory);
    if (wallCap === undefined) {
      m.box(x, h - .23, v, w + .32, .22, .21, wood);
      m.box(u, h - .23, z, .21, .22, d, wood);
      for (let i = 0; i < 5; i++) {
        const t = z + d * (i / 4 - .5);
        m.box(u, h - .3, t, .33, .13, .115, "#b58555");
      }
    }
  }
  if (tetrastyle) {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      drawColumn(m, x + sx * (w / 2 + .16), z + sz * (d / 2 + .16), colTop, false, false);
    }
  }
  if (rich) {
    for (const sign of [-1, 1]) {
      m.box(x, .022, z + sign * (d / 2 + .39), w + .85, .012, .05, dark);
      m.box(x + sign * (w / 2 + .4), .022, z, .05, .012, d + .78, dark);
    }
    course(m, x, .01, z + d / 2 + .8, .37, .31, .66, ivory);
    m.oval(x, .68, z + d / 2 + .8, .24, .24, dark, 12);
  }
}

function peristyleCourt(m: CitySolids, [l, r, a, b]: Rect, h: number, rich: boolean, wallCap?: number): void {
  const x = (l + r) / 2, z = (a + b) / 2, w = r - l, d = b - a;
  const colTop = wallCap !== undefined ? Math.min(h, wallCap) : h;
  m.box(x, .018, z, w, .045, d, "#65733e");
  for (const sign of [-1, 1]) {
    const u = x + w * sign / 2, v = z + d * sign / 2;
    m.box(u, .012, z, .18, .135, d + .18, ivory);
    m.box(x, .012, v, Math.max(.1, w - .18), .135, .18, ivory);
    if (wallCap === undefined) {
      m.box(x, h - .23, v, w + .32, .22, .21, wood);
      m.box(u, h - .23, z, .21, .22, d, wood);
    }
  }
  const smallPoet = rich && w < 8 && d < 8;
  const nZ = smallPoet ? 2 : Math.max(2, Math.min(12, Math.round(d / 2.6)));
  const nX = smallPoet ? 1 : Math.max(2, Math.min(10, Math.round(w / 2.6)));
  for (const sign of [-1, 1]) {
    const u = x + w * sign / 2;
    for (let i = 0; i <= nZ; i++) {
      const t = a + d * i / nZ;
      drawColumn(m, u, t, colTop, rich, rich || (w >= 8 && d >= 8));
    }
  }
  if (!smallPoet) {
    for (const sign of [-1, 1]) {
      const v = z + d * sign / 2;
      for (let i = 1; i < nX; i++) {
        const u = l + w * i / nX;
        drawColumn(m, u, v, colTop, rich, rich || (w >= 8 && d >= 8));
      }
    }
  }
  // Planted Mediterranean garden beds and shrubs inside the open peristyle court.
  const rows = Math.max(2, Math.min(6, Math.round(d / 2.4)));
  for (const sign of [-1, 1]) {
    for (let i = 1; i <= rows; i++) {
      const v = a + d * i / (rows + 1), px = x + sign * w * .31;
      course(m, px, .05, v, .23, .42, .49, "#53713d", 7);
      course(m, px, .54, v, .42, .08, .28 + (i % 3) * .17, "#799350", 7);
    }
  }
  if (w >= 7 && d >= 7) {
    // Central garden water basin along the axial garden path in large peristyles.
    const bw = Math.min(3.2, w * .22), bd = Math.min(4.2, d * .22);
    m.box(x, .05, z, bw + .32, .22, bd + .32, ivory);
    m.box(x, .16, z, bw, .12, bd, "#528987");
  }
  if (smallPoet) {
    m.box(x, .06, b - .36, 1.58, .74, .72, stone);
    if (wallCap === undefined) m.box(x, h - .35, a, w, .11, .32, ivory);
    for (const sign of [-1, 1]) {
      const u = x + sign * w * .16;
      const top = Math.min(h, colTop);
      course(m, u, .07, a, .196, .181, Math.min(1.18, top - 0.6), red, 16);
      if (top - .49 > 1.25) course(m, u, 1.25, a, .181, .151, top - 1.74, ivory, 16);
      m.box(u, top - .49, a, .45, .26, .45, ivory);
    }
    shrine(m, x, .8, b - .36, 1.48);
  }
}

function walledGarden(m: CitySolids, [l, r, a, b]: Rect): void {
  const x = (l + r) / 2, z = (a + b) / 2, w = r - l, d = b - a;
  m.box(x, .016, z, w, .04, d, "#647340");
  for (const sign of [-1, 1]) {
    m.box(x + sign * w / 2, .012, z, .14, .12, d, stone);
    m.box(x, .012, z + sign * d / 2, Math.max(.1, w - .14), .12, .14, stone);
  }
  const shrubs = Math.max(2, Math.min(5, Math.round(d / 2.0)));
  for (let i = 1; i <= shrubs; i++) {
    const v = a + d * i / (shrubs + 1);
    for (const sign of [-1, 1]) {
      const px = x + sign * Math.min(w * .32, Math.max(.35, w / 2 - .55));
      course(m, px, .05, v, .21, .38, .44, "#516e3a", 7); course(m, px, .49, v, .38, .08, .26 + (i % 2) * .16, "#758f4c", 7);
    }
  }
}

function furnishings(m: CitySolids, room: HouseRoom, detail: boolean): void {
  const [l, r, n, f] = boxOf(room.ring);
  let x = 0, z = 0;
  function fits(w: number, d: number, side = false): boolean {
    if (r - l < 2 * w || f - n < 2 * d) return false;
    for (const i of side ? [.97, .03, .87, .13] : [.5, .25, .75, .05, .95]) for (const j of [.5, .25, .75, .05, .95, .15, .85]) {
      x = l + w + (r - l - 2 * w) * i;
      z = n + d + (f - n - 2 * d) * j;
      const bounds: Rect = [x - w, x + w, z - d, z + d];
      if (Math.abs(ringArea(clipRing(room.ring, bounds)) - 4 * w * d) < .00001
        && !room.holes?.some((ring) => ringArea(clipRing(ring, bounds)) > .00001)) return true;
    }
    return false;
  }
  if (room.counter) {
    const { dolia, straight } = room.counter;
    const d = straight ? .31 : .86;
    if (fits(.88, d)) salesBench(m, x, z - d + .31, dolia, straight, detail);
    else if (fits(.24, .74, true)) sideBench(m, x, z, dolia, detail);
  }
  if (room.use === "bakery") {
    for (const scale of [1, .88, .72, .64]) {
      if (!fits(1.37 * scale, 2.11 * scale)) continue;
      bakery(m, x, z, detail, scale);
      break;
    }
  }
  if (!detail) return;
  if (room.use === "taberna" && r - l > 2.65 && f - n > 3.1 && fits(.92, .34)) {
    m.box(x, 0, z, 1.78, .78, .59, wood);
    m.box(x, .78, z, 1.84, .07, .66, "#b58555");
    jar(m, x + .56, .85, z, .13, "#b7653d");
  }
  if (room.use === "cubiculum" && fits(.48, 1)) {
    m.box(x, 0, z, .91, .39, 1.86, wood); m.box(x, .39, z, .91, .14, 1.86, ivory); m.box(x, .53, z + .7, .8, .14, .32, "#b5704a");
  }
  if (room.use === "tablinum" && fits(.78, .42, true)) {
    m.box(x, 0, z, 1.24, .76, .58, wood); m.box(x, .76, z, 1.38, .08, .66, ivory); jar(m, x - .36, .84, z, .12, "#965f35");
  }
  if (room.use === "ala" && fits(.62, .38, true)) {
    m.box(x, 0, z, 1.05, .64, .56, wood); m.box(x, .64, z, 1.08, .06, .58, dark);
  }
  if (room.use === "triclinium" && fits(1.85, 1.85)) {
    for (const [dx, dz] of [[1.24, 0], [-1.24, 0], [0, 1.24]] as const) {
      const yaw = dz ? Math.PI / 2 : 0;
      m.box(x + dx, 0, z + dz, .86, .4, 2.1, wood, yaw); m.box(x + dx, .4, z + dz, .88, .18, 2.13, "#b14b32", yaw);
      m.box(x + dx * 1.24, .58, z + dz * 1.24, .25, .23, 2, ivory, yaw);
    }
    m.box(x, 0, z, .7, .52, .7, stone); m.box(x, .52, z, 1, .08, 1, ivory); jar(m, x, .6, z, .14, "#d59664");
  }
  if (room.use === "kitchen" && fits(.83, .37)) {
    m.box(x, 0, z, 1.63, .8, .68, "#af6843"); m.box(x, .8, z, 1.64, .08, .69, dark);
    jar(m, x - .48, .88, z, .15, red); m.box(x + .26, .88, z, .38, .07, .28, illuminated("#eb8639"));
  }
}

export function drawHouse(plan: HousePlan, finish: HouseFinish, detail: boolean): CitySolids {
  const m = citySolids(), h = finish.height;
  m.finishes = finish.finishes;
  const nestedInPeristyle = new Map<string, HouseRoom>();
  for (const outer of plan.rooms) {
    if (outer.use !== "peristyle" || !outer.holes?.length) continue;
    for (const r of plan.rooms) {
      if (r !== outer && outer.holes.includes(r.ring)) nestedInPeristyle.set(r.id, outer);
    }
  }
  const courts: { r: HouseRoom; opening: Rect; kind: RoofCourt["kind"]; outerRing: readonly Point2[] }[] = [];
  for (const r of plan.rooms) {
    if (r.use !== "atrium" && r.use !== "peristyle" && r.use !== "garden") continue;
    if (r.use === "peristyle" && r.holes?.length) continue;
    const opening = finish.courts?.[r.id] ?? courtOpening(r);
    if (!opening) continue;
    const outer = nestedInPeristyle.get(r.id);
    const kind: RoofCourt["kind"] = r.use === "atrium" ? "atrium" : (r.use === "peristyle" || outer ? "peristyle" : "garden");
    courts.push({ r, opening, kind, outerRing: outer ? outer.ring : r.ring });
  }
  const impluvia = new Map<string, Rect>();
  for (const c of courts) if (c.kind === "atrium") impluvia.set(c.r.id, c.opening);

  const external = plan.doors.filter((d) => ["street", "balcony", "landing", "privy"].includes(d[0]));
  const roofCourts: RoofCourt[] = courts.map(({ r, opening, kind, outerRing }) => ({ id: r.id, opening, kind, outerRing }));
  if (!detail) {
    m.tag(plan.id + "/base");
    const baseHoles = [...impluvia.values()].map(rectangle);
    paving(m, [plan.plot, ...baseHoles], 0, stone);
    // Lean overhead impluvium basins (9 quads vs 36 box faces) and flat open gardens (1 quad) in the far shell.
    for (const { r, opening: [l, r2, a, b], kind } of courts) {
      if (kind === "atrium") {
        const il = l + .08, ir = r2 - .08, ia = a + .08, ib = b - .08;
        m.face([[il, -.06, ib], [ir, -.06, ib], [ir, -.06, ia], [il, -.06, ia]], "#528987", 0.96);
        m.face([[l, -.18, a], [r2, -.18, a], [r2, .02, a], [l, .02, a]], ivory, 0.9);
        m.face([[r2, -.18, b], [l, -.18, b], [l, .02, b], [r2, .02, b]], ivory, 0.86);
        m.face([[l, -.18, b], [l, -.18, a], [l, .02, a], [l, .02, b]], ivory, 0.88);
        m.face([[r2, -.18, a], [r2, -.18, b], [r2, .02, b], [r2, .02, a]], ivory, 0.88);
        m.face([[l - .06, .02, a + .06], [r2 + .06, .02, a + .06], [r2 + .06, .02, a - .06], [l - .06, .02, a - .06]], ivory, 0.95);
        m.face([[l - .06, .02, b + .06], [r2 + .06, .02, b + .06], [r2 + .06, .02, b - .06], [l - .06, .02, b - .06]], ivory, 0.95);
        m.face([[l - .06, .02, b - .06], [l + .06, .02, b - .06], [l + .06, .02, a + .06], [l - .06, .02, a + .06]], ivory, 0.95);
        m.face([[r2 - .06, .02, b - .06], [r2 + .06, .02, b - .06], [r2 + .06, .02, a + .06], [r2 - .06, .02, a + .06]], ivory, 0.95);
      } else {
        m.face([[l, .02, b], [r2, .02, b], [r2, .02, a], [l, .02, a]], finish.pavedCourts?.has(r.id) ? "#958376" : "#65733e", 0.94);
      }
    }
    walls(m, plan.plot, plan.id, 0, finish.storey ?? h + .38, external.filter((d) => d[0] === "street" || d[0] === "privy"), finish, true);
    if (finish.storey) walls(m, plan.plot, plan.id + "/upper", finish.storey, h + .38, external.filter((d) => d[0] === "balcony" || d[0] === "landing"), finish, true);
    drawHouseRoof(m, plan.id, plan.plot, h, roofCourts);
  } else {
    if (finish.wallCap === undefined) {
      drawHouseRoofDetail(m, plan.id, plan.plot, h, roofCourts);
      walls(m, plan.plot, plan.id + "/trim", 0, finish.storey ?? h + .38, external.filter((d) => d[0] === "street" || d[0] === "privy"), finish, true, true);
      if (finish.storey) walls(m, plan.plot, plan.id + "/upper-trim", finish.storey, h + .38, external.filter((d) => d[0] === "balcony" || d[0] === "landing"), finish, true, true);
    }
    for (const [, id, x, z, w] of external) {
      const room = plan.rooms.find((r) => r.id === id);
      if (room?.use !== "taberna" && room?.use !== "shop") continue;
      const { normal, at } = nearestOnRing([x, z], plan.plot);
      m.tag(plan.id + "/" + id + "/threshold");
      shopThreshold(m, at[0], at[1], w, Math.atan2(normal[0], -normal[1]));
    }
    for (const { r, opening, kind } of courts) {
      m.tag(plan.id + "/" + r.id + "/court");
      if (kind === "atrium") atriumCourt(m, opening, h, !!finish.rich, !!r.tetrastyle, finish.wallCap);
      else if (finish.pavedCourts?.has(r.id)) continue;
      else if (kind === "peristyle") peristyleCourt(m, opening, h, !!finish.rich, finish.wallCap);
      else walledGarden(m, opening);
    }
  }
  for (const room of plan.rooms) {
    if (detail && room.upper && finish.wallCap !== undefined && (finish.storey ?? 0) >= finish.wallCap - 0.1) continue;
    const key = plan.id + "/" + room.id;
    if (detail) {
      const y = room.upper ? (finish.storey ?? 0) : 0;
      const doors = plan.doors.filter(([a, b]) => a === room.id || b === room.id);
      const cutHole = impluvia.get(room.id);
      const holes = [...(room.holes ?? []), ...(cutHole ? [rectangle(cutHole)] : [])];
      m.tag(key + "/floor");
      paving(m, [room.ring, ...holes], y + .012, finish.materials?.[key + "/floor"] ?? (room.use === "garden" ? "#6c7846" : finish.storey ? "#b58670" : "#af866c"));
      const stairs = room.use === "stairs" && finish.storey;
      // A nested garden inside a peristyle stays open to the surrounding colonnade (low stylobate only).
      if (nestedInPeristyle.has(room.id)) {
        walls(m, room.ring, key, y, y + .16, doors, finish, false);
      } else {
        const roomTop = room.upper ? h : (finish.storey ?? (room.unroofed ? Math.min(h, 3.2) : h));
        walls(m, room.ring, key, y, roomTop, stairs ? doors.filter((d) => d[0] !== "landing") : doors, finish, false);
        if (stairs) walls(m, room.ring, key + "/upper", stairs, h, doors.filter((d) => d[0] === "landing"), finish, false);
      }
      m.tag(key + "/fittings");
    }
    if (!finish.storey && !(finish.rich && room.use === "taberna") && (detail || room.use === "bakery" || room.counter)) {
      if (!finish.customRoom?.(m, room, detail)) furnishings(m, room, detail);
    }
  }
  return m;
}
