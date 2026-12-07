// NRC-gebouw at Rokin 65 / Nes, Amsterdam (Cees Dam, 1987 / 2012 newsroom transformation):
// tripartite composition with a warm natural beige Bentheimer stone plinth and arched portals
// (Het Groene Paleis ground floor), translucent structural glass upper newsroom floors framed
// in charcoal-grey anodized aluminum, and a curved corner drum facing Wijde Lombardsteeg.
// Inside: Rokin Press Lobby & Het Groene Paleis foyer on floor 0, Morning Copy Desk (Eindredactie)
// with green-shaded editing lamps & proofing table on floor 1, and Newsroom Library above.
import { citySolids, illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import { inFootprint, orientedBox } from "../../../shared/layout/footprint-geometry.ts";
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/place-frame.ts";
import { band, cap, edgesOf, lathe, opening, pilaster, walls } from "./amsterdam-landmark-kit.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { room } from "./city-map-rooms.ts";
import { NRC_LOOK as L } from "./skin-amsterdam-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";
import type { StreetRoom } from "./street-scene.ts";

const metres = (m: number): number => m / CITY_UNIT;
const FLOOR_Y = 0.136;

export const NRC_TOP = metres(21);

export function drawNrcGebouw(m: CitySolids, _map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [];
  if (outer.length < 3) return b.top;
  const plinthH = metres(5.4);
  const mainEave = metres(16.8);
  const atticTop = metres(19.6);

  // 1. Solid natural beige limestone plinth (Het Groene Paleis street-level base).
  walls(m, outer, 0, plinthH, L.stone);
  // 2. Translucent glass-and-charcoal-aluminum upper newsroom floors.
  walls(m, outer, plinthH, mainEave, L.lead);
  cap(m, outer, mainEave, L.slate, 0.9);

  // Dress every facade edge with ground-level arched portals and upper structural glass bays.
  for (const e of edgesOf(outer, 0.7)) {
    band(m, e, 0.06, 0.22, 0.08, L.trim);
    band(m, e, plinthH - 0.16, 0.24, 0.12, L.trim);
    band(m, e, mainEave - 0.18, 0.22, 0.14, L.trim);
    const bays = Math.max(1, Math.round(e.length / 2.2));
    for (let i = 0; i < bays; i++) {
      const at = ((i + 0.5) * e.length) / bays;
      const w = Math.min(1.55, (e.length / bays) * 0.72);
      // Ground-floor arched stone openings into Het Groene Paleis & Rokin lobby.
      opening(m, e, {
        at,
        y: 0.22,
        width: w,
        height: plinthH - 0.72,
        head: "round",
        glass: illuminated(L.glass, i % 2 === 0),
        frame: L.trim,
        mullions: 1,
      });
      // Three upper newsroom floors of wide translucent curtain-wall glass framed in charcoal mullions.
      for (let f = 0; f < 3; f++) {
        const wy = plinthH + 0.28 + f * ((mainEave - plinthH - 0.55) / 3);
        const h = (mainEave - plinthH - 0.55) / 3 - 0.22;
        opening(m, e, {
          at,
          y: wy,
          width: Math.min(1.85, (e.length / bays) * 0.84),
          height: h,
          head: "flat",
          glass: illuminated(L.glass, (i + f) % 2 === 0),
          frame: L.lead,
          mullions: 1,
        });
      }
      // Subtle limestone corner pilasters anchoring Cees Dam's classical proportions.
      if (i === 0 || i === bays - 1) {
        const pAt = i === 0 ? 0.16 : e.length - 0.16;
        pilaster(m, e, pAt, 0, mainEave, 0.26, 0.09, L.stone);
      }
    }
  }

  // 3. Recessed dark-slate penthouse attic set slightly inward from the cornice.
  const inset: Point2[] = outer.map(([x, z]) => [b.centre[0] + (x - b.centre[0]) * 0.84, b.centre[1] + (z - b.centre[1]) * 0.84]);
  walls(m, inset, mainEave, atticTop, L.slate);
  cap(m, inset, atticTop, L.slate, 0.88);
  for (const e of edgesOf(inset, 0.9)) {
    const bays = Math.max(1, Math.round(e.length / 2.6));
    for (let i = 0; i < bays; i++) {
      opening(m, e, {
        at: ((i + 0.5) * e.length) / bays,
        y: mainEave + 0.22,
        width: Math.min(1.5, (e.length / bays) * 0.68),
        height: atticTop - mainEave - 0.45,
        head: "flat",
        glass: illuminated(L.glass, i % 3 === 0),
        frame: L.lead,
      });
    }
  }

  // 4. Signature curved corner drum & golden finial echoing Cees Dam's 1987 cylindrical corner turret.
  const sw = outer.reduce((best, p) => (p[0] - p[1] < best[0] - best[1] ? p : best), outer[0]!);
  const cx = sw[0] + (b.centre[0] - sw[0]) * 0.16;
  const cz = sw[1] + (b.centre[1] - sw[1]) * 0.16;
  lathe(m, cx, cz, [[1.15, mainEave], [1.1, atticTop + 0.1], [0.75, atticTop + 0.55], [0.12, atticTop + 0.85]], 12, L.copper);
  lathe(m, cx, cz, [[0, atticTop + 0.82], [0.18, atticTop + 0.98], [0, atticTop + 1.14]], 8, L.gold);

  return atticTop + 1.15;
}

function nrcFixtures(frame: PlaceFrame): FloorFixtures[] {
  const { layout } = frame;
  const [z0, z1] = layout.hall;
  const mid = (z0 + z1) / 2;
  const [x0, x1] = layout.hallRun;
  const cx = (x0 + x1) / 2;
  const inside = (x: number, z: number): boolean => inFootprint([x, z], frame.rings);

  // Floor 0: Rokin stone foyer & Het Groene Paleis reading counter.
  const f0 = citySolids();
  for (let x = x0 + 0.25; x < x1 - 0.25; x += 1.2) {
    for (let z = z0 + 0.12, k = 0; z < z1 - 0.12; z += 1.2, k++) {
      const xb = Math.min(x1 - 0.2, x + 1.16);
      const zb = Math.min(z1 - 0.12, z + 1.16);
      if (inside((x + xb) / 2, (z + zb) / 2)) {
        f0.face([[x, FLOOR_Y, z], [xb, FLOOR_Y, z], [xb, FLOOR_Y, zb], [x, FLOOR_Y, zb]], L.slabs[(k + Math.round(Math.abs(x))) % 2]!);
      }
    }
  }
  if (inside(cx, mid)) {
    f0.box(cx, FLOOR_Y, mid, 1.8, 0.54, 0.62, L.oak);
    f0.box(cx, FLOOR_Y + 0.54, mid, 1.88, 0.06, 0.68, L.stone);
  }

  // Floor 1: Morning Copy Desk (Eindredactie) - long oak editing table, proof sheets, green banker's lamps.
  const f1 = citySolids();
  if (inside(cx, mid)) {
    f1.box(cx, FLOOR_Y, mid, Math.min(3.6, (x1 - x0) * 0.45), 0.44, 0.96, L.oak);
    f1.box(cx, FLOOR_Y + 0.44, mid, Math.min(3.7, (x1 - x0) * 0.46), 0.06, 1.02, L.plaster);
    for (const dx of [-1.0, 0, 1.0]) {
      if (inside(cx + dx, mid)) {
        f1.box(cx + dx, FLOOR_Y + 0.5, mid - 0.18, 0.36, 0.03, 0.24, "#f4eee0");
        f1.box(cx + dx, FLOOR_Y + 0.5, mid + 0.2, 0.18, 0.18, 0.12, L.bench);
      }
    }
  }

  // Floor 2: Newsroom archive bookshelves along the spine.
  const f2 = citySolids();
  for (const dx of [-1.4, 1.4]) {
    if (inside(cx + dx, mid)) {
      f2.box(cx + dx, FLOOR_Y, mid, 1.2, 0.9, 0.42, L.oak);
    }
  }

  return [
    { faces: f0.faces, labels: [{ name: "Het Groene Paleis Foyer", at: [cx, 0.7, mid] }] },
    { faces: f1.faces, labels: [{ name: "Morning Copy Desk", at: [cx, 0.7, mid] }] },
    { faces: f2.faces, labels: [{ name: "Newsroom Archive", at: [cx, 0.7, mid] }] },
  ];
}

const NRC_SPARE: readonly (readonly (readonly [string, string])[])[] = [
  [["reception", "Rokin Press Lobby"], ["cafe", "Het Groene Paleis"], ["office", "Dispatch Counter"]],
  [["office", "Morning Copy Desk"], ["meeting", "Editorial Conference"], ["archive", "Corrections Archive"]],
  [["archive", "Newsroom Library"], ["breakroom", "Night Desk Lounge"], ["office", "Layout Desk"]],
];

const cycle = (names: readonly (readonly [string, string])[]) => (_floor: number, slot: number): StreetRoom =>
  room(...names[slot % names.length]!);

export const NRC_GEBOUW: MapLandmark = {
  top: NRC_TOP,
  noRoofName: true,
  draw: drawNrcGebouw,
  plan(_map, b, own) {
    const { u, lo, hi } = orientedBox(b.rings[0] ?? []);
    const axis: Point2 = u;
    const width = Math.max(3, hi[1] - lo[1]);
    const staffRooms = own
      .flat()
      .filter((r) => r.people.length > 0)
      .map((r, i) => ({ ...r, name: i === 0 ? "Morning Copy Desk" : "Editorial Desk " + (i + 1) }));
    return {
      floors: [
        [room("reception", "Rokin Press Lobby"), room("cafe", "Het Groene Paleis Foyer")],
        [...(staffRooms.length ? staffRooms : [room("office", "Morning Copy Desk", 2)]), room("meeting", "Editorial Conference")],
        [room("archive", "Newsroom Library"), room("breakroom", "Night Desk Lounge")],
      ],
      spare: (floor, slot) => cycle(NRC_SPARE[Math.min(floor, 2)]!)(floor, slot),
      storeys: 3,
      eave: metres(16.8),
      axis,
      hall: { width: Math.min(5.2, width * 0.28), through: b.centre },
      finish: L.finish,
      what: "NRC-gebouw at Rokin 65 / Nes, Amsterdam newspaper headquarters by Cees Dam",
      fixtures: nrcFixtures,
    };
  },
};
