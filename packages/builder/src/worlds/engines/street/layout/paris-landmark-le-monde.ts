// Groupe Le Monde Headquarters, 67-69 Avenue Pierre-Mendes-France, Paris 13e (Snohetta & SRA Architectes, 2020):
// dramatic 80m cantilevered bridge spanning an open public plaza (parvis) over the Gare d'Austerlitz tracks,
// sculpted concave concrete underside arch, pixelated clear-to-opalescent glass curtain wall evoking printed
// typography, and stepped landscaped rooftop terraces.
// Inside: Public Plaza Parvis & Studio Bulletin radio booth on floor 0, bridge-spanning La Redaction central
// news desk & Field Reporting bay on floor 1, Editorial Conference Bridge & Mediatheque archive on floor 2.
import { citySolids, illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import { inFootprint, orientedBox } from "../../../shared/layout/footprint-geometry.ts";
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/place-frame.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { room } from "./city-map-rooms.ts";
import { LE_MONDE_LOOK as L } from "./skin-paris-landmarks.ts";
import type { Point2, Point3 } from "./street-path-types.ts";
import type { StreetRoom } from "./street-scene.ts";

const metres = (m: number): number => m / CITY_UNIT;
const FLOOR_Y = 0.136;

export const LE_MONDE_TOP = metres(36);
const DECK_Y = metres(29);
const TERRACE_Y = metres(33.5);
const ARCH_CROWN = metres(10.8);

const PIXEL_PALETTE = [
  "#2e4658", // clear reflective dark glass
  "#5a778c", // semi-clear tinted glass
  "#9fb3c2", // frosted translucent pixel
  "#d2dce3", // opalescent light glass
  "#eef1f3", // opaque white typographic pixel
];

interface BridgeFrame {
  u: Point2;
  v: Point2;
  lo: Point2;
  hi: Point2;
  lenU: number;
  lenV: number;
  yaw: number;
  at: (su: number, sv: number, y: number) => Point3;
}

function bridgeFrame(ring: readonly Point2[]): BridgeFrame {
  const { u, v, lo, hi } = orientedBox(ring);
  const at = (su: number, sv: number, y: number): Point3 => [u[0] * su + v[0] * sv, y, u[1] * su + v[1] * sv];
  return { u, v, lo, hi, lenU: hi[0] - lo[0], lenV: hi[1] - lo[1], yaw: Math.atan2(u[1], u[0]), at };
}

// Concave arch height under the central 48% of the bridge span (0 at the two solid structural piers).
function archClearance(t: number): number {
  const dist = Math.abs(t - 0.5) / 0.27;
  if (dist >= 1) return 0;
  return ARCH_CROWN * Math.cos((dist * Math.PI) / 2);
}

// Draws one longitudinal pixelated glass facade (with the open arched plaza cut underneath).
function drawPixelatedSide(m: CitySolids, f: BridgeFrame, sv: number, sign: 1 | -1): void {
  const cols = 22;
  const rows = 9;
  const du = f.lenU / cols;
  for (let c = 0; c < cols; c++) {
    const t0 = c / cols;
    const t1 = (c + 1) / cols;
    const tm = (t0 + t1) / 2;
    const su0 = f.lo[0] + t0 * f.lenU;
    const su1 = f.lo[0] + t1 * f.lenU;
    const bot0 = archClearance(t0);
    const bot1 = archClearance(t1);
    const botM = (bot0 + bot1) / 2;
    const topY = DECK_Y + (tm > 0.16 && tm < 0.84 ? 0 : metres(3.6));
    const spanY = Math.max(0.5, topY - botM);
    const rowH = spanY / rows;

    for (let r = 0; r < rows; r++) {
      const ya = r === 0 ? bot0 : botM + r * rowH;
      const yb = r === 0 ? bot1 : botM + r * rowH;
      const yc = botM + (r + 1) * rowH;
      // Deterministic typographic pixel gradient: clearer in the central newsroom band, more frosted at edges/arch.
      const heightFrac = (r + 0.5) / rows;
      const hash = (c * 13 + r * 7 + (sign > 0 ? 3 : 11)) % 11;
      const opacityIndex =
        r === 0 || r === rows - 1
          ? 3 + (hash % 2)
          : heightFrac > 0.25 && heightFrac < 0.72
            ? hash < 4
              ? 0
              : hash < 7
                ? 1
                : 2
            : 1 + (hash % 4);
      const raw = PIXEL_PALETTE[Math.min(PIXEL_PALETTE.length - 1, opacityIndex)]!;
      const color = opacityIndex <= 1 ? illuminated(raw, (c + r) % 4 === 0) : raw;
      const p0 = f.at(su0, sv, ya);
      const p1 = f.at(su1, sv, yb);
      const p2 = f.at(su1, sv, yc);
      const p3 = f.at(su0, sv, yc);
      m.face(sign > 0 ? [p0, p1, p2, p3] : [p1, p0, p3, p2], color);
    }

    // Concave light-concrete bridge belly soffit spanning beneath the cantilevered arch.
    if (botM > 0.35 && sign > 0) {
      const sv0 = f.lo[1] + 0.2;
      const sv1 = f.hi[1] - 0.2;
      m.face([f.at(su0, sv0, bot0), f.at(su1, sv0, bot1), f.at(su1, sv1, bot1), f.at(su0, sv1, bot0)], L.vault, 0.74);
      // Warm soffit downlight strips illuminating the public plaza underneath.
      if (c % 2 === 0) {
        const [lx, , lz] = f.at(su0 + du * 0.5, (sv0 + sv1) / 2, botM);
        m.box(lx, botM - 0.08, lz, du * 0.65, 0.06, f.lenV * 0.55, illuminated(L.lamp, true), f.yaw);
      }
    }
  }
}

// Draws the two end gables of the bridge volume.
function drawEndGable(m: CitySolids, f: BridgeFrame, su: number, sign: 1 | -1): void {
  const topY = DECK_Y + metres(3.6);
  const cols = 8;
  const rows = 9;
  const rowH = topY / rows;
  for (let c = 0; c < cols; c++) {
    const sv0 = f.lo[1] + (c / cols) * f.lenV;
    const sv1 = f.lo[1] + ((c + 1) / cols) * f.lenV;
    for (let r = 0; r < rows; r++) {
      const ya = r * rowH;
      const yb = (r + 1) * rowH;
      const idx = (c * 5 + r * 3 + (sign > 0 ? 1 : 2)) % PIXEL_PALETTE.length;
      const raw = PIXEL_PALETTE[idx]!;
      const color = idx <= 1 ? illuminated(raw, (c + r) % 3 === 0) : raw;
      const p0 = f.at(su, sv0, ya);
      const p1 = f.at(su, sv1, ya);
      const p2 = f.at(su, sv1, yb);
      const p3 = f.at(su, sv0, yb);
      m.face(sign > 0 ? [p0, p1, p2, p3] : [p1, p0, p3, p2], color);
    }
  }
}

export function drawGroupeLeMonde(m: CitySolids, _map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [];
  if (outer.length < 3) return b.top;
  const f = bridgeFrame(outer);
  const midU = (f.lo[0] + f.hi[0]) / 2;
  const midV = (f.lo[1] + f.hi[1]) / 2;

  // 1. Public sunlit limestone plaza (parvis) paved right under the bridge arch.
  const [px, , pz] = f.at(midU, midV, 0);
  m.box(px, 0, pz, f.lenU * 0.56, 0.14, f.lenV * 0.94, L.stone, f.yaw);

  // 2. Sculpted cantilevered bridge with pixelated glass facades and concave concrete arch soffit.
  drawPixelatedSide(m, f, f.hi[1] - 0.15, 1);
  drawPixelatedSide(m, f, f.lo[1] + 0.15, -1);
  drawEndGable(m, f, f.hi[0] - 0.15, 1);
  drawEndGable(m, f, f.lo[0] + 0.15, -1);

  // 3. Stepped rooftop bridge deck & landscaped green rooftop terraces.
  const [rx, , rz] = f.at(midU, midV, DECK_Y);
  m.box(rx, DECK_Y - 0.25, rz, f.lenU * 0.98, 0.28, f.lenV * 0.96, L.trim, f.yaw);
  // Two stepped end penthouse pavilions framing the central landscaped sky terrace.
  for (const side of [-1, 1]) {
    const [ex, , ez] = f.at(midU + side * f.lenU * 0.36, midV, DECK_Y);
    m.box(ex, DECK_Y, ez, f.lenU * 0.24, TERRACE_Y - DECK_Y, f.lenV * 0.92, L.brick, f.yaw);
    m.box(ex, TERRACE_Y, ez, f.lenU * 0.25, 0.16, f.lenV * 0.94, L.trim, f.yaw);
  }
  // Landscaped rooftop planter strips and timber sky-deck walkways across the central bridge roof.
  for (const offset of [-f.lenV * 0.28, 0, f.lenV * 0.28]) {
    const [tx, , tz] = f.at(midU, midV + offset, DECK_Y);
    m.box(tx, DECK_Y + 0.04, tz, f.lenU * 0.44, 0.32, f.lenV * 0.18, offset === 0 ? L.oak : L.copper, f.yaw);
  }
  // Glass rooftop terrace guardrails along both long parapets.
  for (const sv of [f.lo[1] + 0.3, f.hi[1] - 0.3]) {
    const [gx, , gz] = f.at(midU, sv, DECK_Y);
    m.box(gx, DECK_Y + 0.05, gz, f.lenU * 0.48, 0.52, 0.08, "#9fb3c2", f.yaw);
  }

  return TERRACE_Y + 0.2;
}

// Inside Groupe Le Monde: Parvis & Radio Bulletin booth on floor 0, bridge-spanning La Redaction
// central news desk & field-map tables on floor 1, Editorial Conference Bridge & Mediatheque on floor 2.
function leMondeFixtures(frame: PlaceFrame): FloorFixtures[] {
  const { layout } = frame;
  const [z0, z1] = layout.hall;
  const mid = (z0 + z1) / 2;
  const [x0, x1] = layout.hallRun;
  const cx = (x0 + x1) / 2;
  const spanX = Math.max(2, x1 - x0);
  const inside = (x: number, z: number): boolean => inFootprint([x, z], frame.rings);

  // Floor 0: Public Parvis stone reception counter & glazed radio booth window.
  const f0 = citySolids();
  for (let x = x0 + 0.5; x < x1 - 0.5; x += 2.2) {
    for (let z = z0 + 0.2, k = 0; z < z1 - 0.2; z += 2.2, k++) {
      const xb = Math.min(x1 - 0.3, x + 2.12);
      const zb = Math.min(z1 - 0.2, z + 2.12);
      if (inside((x + xb) / 2, (z + zb) / 2)) {
        f0.face([[x, FLOOR_Y, z], [xb, FLOOR_Y, z], [xb, FLOOR_Y, zb], [x, FLOOR_Y, zb]], L.slabs[(k + Math.round(Math.abs(x))) % 2]!);
      }
    }
  }
  if (inside(cx, mid)) {
    f0.box(cx, FLOOR_Y, mid, 2.4, 0.52, 0.72, L.oak);
    f0.box(cx, FLOOR_Y + 0.52, mid, 2.48, 0.06, 0.78, L.plaster);
  }

  // Floor 1: La Redaction (Bridge Newsroom) - radial news desk islands, live bulletin screen & field-map table.
  const f1 = citySolids();
  if (inside(cx, mid)) {
    const len = Math.min(4.8, spanX * 0.26);
    f1.box(cx, FLOOR_Y, mid, len, 0.48, 1.35, L.oak);
    f1.box(cx, FLOOR_Y + 0.48, mid, len + 0.1, 0.06, 1.42, L.plaster);
    // Live broadcast / breaking bulletin screen rising from the news desk spine.
    f1.box(cx, FLOOR_Y + 0.54, mid, len * 0.74, 0.46, 0.09, L.slate);
    f1.box(cx, FLOOR_Y + 0.58, mid + 0.06, len * 0.68, 0.34, 0.03, illuminated("#82b8d4", true));
  }
  for (const side of [-1, 1]) {
    const px = cx + side * Math.min(6.0, spanX * 0.24);
    if (inside(px, mid)) {
      f1.box(px, FLOOR_Y, mid, 2.4, 0.46, 1.1, L.oak);
      f1.box(px, FLOOR_Y + 0.46, mid, 2.46, 0.06, 1.16, "#edf0f2");
      // Map / photo-contact proof sheet laid out on the field reporting table.
      f1.box(px, FLOOR_Y + 0.52, mid, 1.25, 0.03, 0.72, "#d8e4e0");
    }
  }

  // Floor 2: Editorial conference bridge table & rooftop terrace greenery strips.
  const f2 = citySolids();
  if (inside(cx, mid)) {
    f2.box(cx, FLOOR_Y, mid, Math.min(4.2, spanX * 0.24), 0.48, 1.15, L.oak);
    f2.box(cx, FLOOR_Y + 0.48, mid, Math.min(4.3, spanX * 0.25), 0.06, 1.22, L.plaster);
  }
  for (const dx of [-4.5, 4.5]) {
    if (inside(cx + dx, mid)) {
      f2.box(cx + dx, FLOOR_Y, mid, 1.6, 0.42, 0.58, L.stone);
      f2.box(cx + dx, FLOOR_Y + 0.42, mid, 1.46, 0.26, 0.46, L.copper);
    }
  }

  return [
    { faces: f0.faces, labels: [{ name: "Parvis & Reception", at: [cx, 0.7, mid] }] },
    { faces: f1.faces, labels: [{ name: "La Redaction (News Desk)", at: [cx, 0.85, mid] }] },
    { faces: f2.faces, labels: [{ name: "Editorial Bridge & Terrace", at: [cx, 0.8, mid] }] },
  ];
}

const LE_MONDE_SPARE: readonly (readonly (readonly [string, string])[])[] = [
  [["reception", "Parvis Press Lobby"], ["ops", "Studio Bulletin (Radio Booth)"], ["cafe", "Newsroom Cafe"], ["storage", "Camera & Gear Room"]],
  [["office", "La Redaction (News Desk)"], ["office", "Desk Terrain (Field Reporting)"], ["meeting", "Fact-Check Desk"], ["office", "Photo Desk"]],
  [["meeting", "Editorial Conference Bridge"], ["archive", "Mediatheque (Print Archive)"], ["breakroom", "Terrace Lounge"], ["office", "Special Investigations"]],
];

const cycle = (names: readonly (readonly [string, string])[]) => (_floor: number, slot: number): StreetRoom =>
  room(...names[slot % names.length]!);

const NEWSROOM_NAMES = ["La Redaction (News Desk)", "Desk Terrain (Field Reporting)", "Fact-Check & Verification", "Photojournalism Bay"];

export const GROUPE_LE_MONDE: MapLandmark = {
  top: LE_MONDE_TOP,
  noRoofName: true,
  draw: drawGroupeLeMonde,
  plan(_map, b, own) {
    const { u, lo, hi } = orientedBox(b.rings[0] ?? []);
    const width = Math.max(4, hi[1] - lo[1]);
    const populated = own
      .flat()
      .filter((r) => r.people.length > 0)
      .map((r, i) => ({ ...r, name: NEWSROOM_NAMES[i % NEWSROOM_NAMES.length]! }));
    const desks = populated.length
      ? populated
      : [room("office", "La Redaction (News Desk)", 2), room("office", "Desk Terrain (Field Reporting)", 2)];
    return {
      floors: [
        [room("reception", "Parvis Press Lobby"), room("ops", "Studio Bulletin (Radio Booth)"), room("cafe", "Newsroom Cafe")],
        [...desks, room("meeting", "Fact-Check Desk")],
        [room("meeting", "Editorial Conference Bridge", 2), room("archive", "Mediatheque (Print Archive)"), room("breakroom", "Terrace Lounge")],
      ],
      spare: (floor, slot) => cycle(LE_MONDE_SPARE[Math.min(floor, 2)]!)(floor, slot),
      storeys: 3,
      eave: DECK_Y,
      axis: u,
      hall: { width: Math.min(7.0, width * 0.36), through: b.centre },
      finish: L.finish,
      what: "Groupe Le Monde headquarters by Snohetta on Avenue Pierre-Mendes-France",
      fixtures: leMondeFixtures,
    };
  },
};
