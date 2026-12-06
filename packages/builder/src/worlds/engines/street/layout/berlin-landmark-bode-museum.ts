// Bode-Museum (Ernst von Ihne, 1904): Neo-Baroque sandstone palace at the northern prow of Museumsinsel where the
// Spree meets the Kupfergraben, crowned by its iconic dark bronze-copper island-tip dome (39.5m), secondary dome
// (31m), five inner courtyards, and the luminous Grosse Kuppelhalle and Renaissance Basilika inside.
import { citySolids, illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import { earClip, keyhole, orientedBox, ringArea } from "../../../shared/layout/footprint-geometry.ts";
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/place-frame.ts";
import { band, centreOf, colonnade, edgesOf, lathe, opening, pilaster, polygon, prism, ridgeRoof, walls } from "./amsterdam-landmark-kit.ts";
import { metres, piecesOf } from "./berlin-landmark-civic.ts";
import {
  cofferedDomeCap, equestrianStatue, FLOOR_Y, hallBoxOf, hallSlabs, insidePlan, roomCycle, safeRing, TAU,
} from "./berlin-landmark-helpers.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { room } from "./city-map-rooms.ts";
import { BERLIN_PALETTE as P, BODE_MUSEUM_FINISH } from "./skin-berlin-landmarks.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

export const BODE_MUSEUM_HEIGHT = metres(39.5);

function drawBodeDome(m: CitySolids, cx: number, cz: number, r: number, baseY: number, topY: number, main: boolean): void {
  const drumTop = baseY + (topY - baseY) * 0.38;
  const domeTop = topY - (main ? metres(3.2) : metres(2.2));
  const sides = main ? 16 : 12;
  const drum = polygon(cx, cz, r, sides, Math.PI / sides);
  prism(m, drum, baseY, drumTop, P.sandstoneWarm, P.copperDark);
  for (const e of edgesOf(drum)) {
    band(m, e, baseY, metres(1.1), 0.18, P.sandstonePale);
    band(m, e, drumTop - 0.28, 0.3, 0.24, P.sandstonePale);
    opening(m, e, {
      at: e.length / 2, y: baseY + metres(2.2), width: e.length * 0.46, height: Math.max(1, drumTop - baseY - metres(4.2)),
      head: "round", glass: illuminated(P.glass, true), frame: P.sandstonePale,
    });
  }
  colonnade(m, cx, cz, r * 1.05, sides, baseY + metres(1.2), drumTop - baseY - metres(1.8), 0.2, P.sandstonePale, Math.PI / sides);

  // Dark weathered bronze-copper Neo-Baroque dome profile with subtle gilded ribs.
  const profile: readonly [number, number][] = [
    [r * 1.04, drumTop], [r * 0.98, drumTop + (domeTop - drumTop) * 0.28],
    [r * 0.82, drumTop + (domeTop - drumTop) * 0.62], [r * 0.52, drumTop + (domeTop - drumTop) * 0.88],
    [r * (main ? 0.36 : 0.24), domeTop],
  ];
  lathe(m, cx, cz, profile, sides, P.bronze, Math.PI / sides);
  // Subtle copper-green patina ribs around the dome.
  for (let i = 0; i < 8; i++) {
    const a = i * TAU / 8 + Math.PI / 8, ca = Math.cos(a), sa = Math.sin(a), tx = -sa * 0.14, tz = ca * 0.14;
    for (let k = 0; k + 1 < profile.length; k++) {
      const [r0, y0] = profile[k]!, [r1, y1] = profile[k + 1]!;
      const p0: Point3 = [cx + (r0 + 0.1) * ca, y0, cz + (r0 + 0.1) * sa];
      const p1: Point3 = [cx + (r1 + 0.1) * ca, y1, cz + (r1 + 0.1) * sa];
      m.face([[p0[0] - tx, p0[1], p0[2] - tz], [p0[0] + tx, p0[1], p0[2] + tz], [p1[0] + tx, p1[1], p1[2] + tz], [p1[0] - tx, p1[1], p1[2] - tz]], P.copper, 0.9);
    }
  }
  // Crown balustrade ring (signature flat-crowned Bode-Museum dome profile) and gilded finial.
  const crownR = r * (main ? 0.38 : 0.24);
  lathe(m, cx, cz, [[crownR, domeTop], [crownR * 0.96, domeTop + metres(1.6)], [crownR * 0.72, domeTop + metres(2.2)], [0, topY]], sides, P.copperDark, Math.PI / sides);
  colonnade(m, cx, cz, crownR * 0.98, 8, domeTop, metres(1.3), 0.14, P.gold, Math.PI / 8);
  if (!main) m.box(cx, domeTop + metres(1.8), cz, 0.12, topY - domeTop - metres(1.5), 0.12, P.gold);
}

/** Bode-Museum exterior: curved Neo-Baroque sandstone prow on the Spree tip, five courtyards, twin copper domes. */
export function drawBodeMuseum(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const parts = piecesOf(map, b), outer = b.rings[0] ?? [];
  const plinth = metres(3.8), cornice = metres(15.2);

  // Main sandstone perimeter shell rising from the river quay with all five inner courtyard walls.
  walls(m, outer, 0, plinth, P.plinth);
  walls(m, outer, plinth, cornice, P.sandstoneWarm);
  for (const hole of b.rings.slice(1)) {
    walls(m, hole, 0, plinth, P.plinth);
    walls(m, hole, plinth, cornice, P.sandstonePale);
  }
  for (const tri of earClip(keyhole(b.rings))) m.face(tri.map(([x, z]): Point3 => [x, cornice, z]), P.zinc, 0.9);

  // Neo-Baroque facade dressing: rusticated river plinth, paired giant pilasters, arched portals and cornice balustrade.
  for (const e of edgesOf(outer, 0.9)) {
    band(m, e, plinth, 0.24, 0.16, P.sandstonePale);
    band(m, e, cornice - 0.32, 0.34, 0.26, P.sandstonePale);
    band(m, e, cornice + 0.04, metres(1.0), 0.16, P.sandstonePale);
    if (e.length > metres(6)) {
      band(m, e, plinth + 0.15, 0.14, 0.14, illuminated(P.lampWarm, true));
    }
    const bays = Math.max(1, Math.round(e.length / metres(4.4))), step = e.length / bays;
    for (let i = 0; i <= bays; i++) {
      pilaster(m, e, i * step, plinth, cornice - plinth - 0.32, 0.28, 0.12, P.sandstonePale);
    }
    for (let i = 0; i < bays; i++) {
      // Ground arched riverfront windows and tall rectangular piano-nobile museum windows.
      opening(m, e, {
        at: (i + 0.5) * step, y: metres(0.9), width: Math.min(step * 0.48, metres(1.9)), height: metres(2.5), head: "round",
        glass: illuminated(P.glass, i % 3 === 0), frame: P.sandstonePale,
      });
      opening(m, e, {
        at: (i + 0.5) * step, y: metres(6.2), width: Math.min(step * 0.46, metres(2.0)), height: metres(5.6), head: "square",
        glass: illuminated(P.glass, (i + 1) % 3 === 0), frame: P.sandstonePale, mullions: 1, transoms: 1,
      });
    }
  }

  // Pitched Neo-Baroque wing roofs over the gabled OSM wing parts.
  for (const part of parts) {
    if (part.roof !== "gabled") continue;
    const pr = part.rings[0] ?? [];
    if (pr.length < 3 || ringArea(pr) < 12) continue;
    const rise = Math.min(metres(4.2), Math.max(metres(2.2), part.top - cornice));
    ridgeRoof(m, pr, cornice, rise, P.copperDark, P.sandstoneWarm, P.sandstonePale);
  }

  // Iconic great dome on the NW island tip (39.5m) and secondary central dome (31m).
  const domes = parts.filter((p) => p.roof === "dome").sort((a, c) => ringArea(c.rings[0] ?? []) - ringArea(a.rings[0] ?? []));
  if (domes[0]) {
    const [dx, dz] = centreOf(domes[0].rings[0] ?? []);
    drawBodeDome(m, dx, dz, metres(13.2), cornice, BODE_MUSEUM_HEIGHT, true);
  }
  if (domes[1]) {
    const [dx, dz] = centreOf(domes[1].rings[0] ?? []);
    drawBodeDome(m, dx, dz, metres(8.2), cornice, metres(31.2), false);
  }
  return BODE_MUSEUM_HEIGHT;
}

/** Bode-Museum interior: Grosse Kuppelhalle with Great Elector equestrian statue, Renaissance Basilika and galleries. */
export function bodeMuseumFixtures(frame: PlaceFrame): FloorFixtures[] {
  const { x0, x1, midX, midZ, spanX, spanZ } = hallBoxOf(frame);
  const prowX = x0 + spanX * 0.22;
  const domeR = Math.min(spanX * 0.22, spanZ * 0.42);

  // Floor 0: Grosse Kuppelhalle at the prow with the Great Elector bronze equestrian statue + Renaissance Basilika.
  const ground = citySolids();
  hallSlabs(ground, frame, P.marble, P.sandstonePale, 1.3);
  safeRing(ground, frame, prowX, midZ, 0, domeR, FLOOR_Y + 0.008, P.marble, 20);
  safeRing(ground, frame, prowX, midZ, domeR * 0.55, domeR * 0.6, FLOOR_Y + 0.012, P.gold, 20);
  if (insidePlan(frame, prowX, midZ, 0.7)) {
    equestrianStatue(ground, prowX, midZ, FLOOR_Y, [1, 0], 0.36, P.bronze, P.marble);
  }
  // Renaissance Basilika colonnade running down the central hall spine.
  for (let x = midX - 2.2; x <= x1 - 1.8; x += 1.6) {
    for (const side of [-1, 1]) {
      const cz = midZ + side * Math.min(2.1, spanZ * 0.32);
      if (insidePlan(frame, x, cz, 0.28)) lathe(ground, x, cz, [[0.24, FLOOR_Y], [0.2, FLOOR_Y + 2.6]], 8, P.sandstonePale);
    }
  }

  // Floor 1: Upper Kuppelhalle gallery with luminous cream coffered dome & sculpture display plinths.
  const upper = citySolids();
  safeRing(upper, frame, prowX, midZ, domeR * 0.65, domeR * 0.95, FLOOR_Y + 0.01, P.marble, 20);
  safeRing(upper, frame, prowX, midZ, domeR * 0.64, domeR * 0.69, FLOOR_Y + 0.72, P.gold, 20);
  cofferedDomeCap(upper, frame, prowX, midZ, domeR * 0.9, FLOOR_Y + 1.1, FLOOR_Y + 3.2, P.marble, P.sandstonePale, P.domeGlow, 3, 16);
  for (const sx of [midX, midX + 2.4]) {
    if (insidePlan(frame, sx, midZ, 0.4)) {
      upper.box(sx, FLOOR_Y, midZ, 0.65, 0.82, 0.65, P.plinth);
      lathe(upper, sx, midZ, [[0.16, FLOOR_Y + 0.82], [0.14, FLOOR_Y + 1.48], [0, FLOOR_Y + 1.68]], 6, P.marble);
    }
  }

  return [
    {
      faces: ground.faces,
      labels: [
        { name: "Große Kuppelhalle", at: [prowX, 1.3, midZ] },
        { name: "Basilika", at: [midX + 0.8, 1.0, midZ] },
      ],
    },
    {
      faces: upper.faces,
      labels: [
        { name: "Kuppelgalerie", at: [prowX, 3.2, midZ] },
        { name: "Skulpturensammlung", at: [midX + 1.2, 1.1, midZ] },
      ],
    },
  ];
}

export const BODE_MUSEUM_LANDMARK: MapLandmark = {
  top: 40.5 / CITY_UNIT,
  draw: drawBodeMuseum,
  plan(_map, b) {
    const { u } = orientedBox(b.rings[0] ?? []);
    return {
      floors: [
        [room("reception", "Große Kuppelhalle", 3), room("gallery", "Basilika", 3), room("gallery", "Münzkabinett", 2)],
        [room("gallery", "Skulpturensammlung", 3), room("gallery", "Byzantinische Kunst", 2)],
      ],
      spare: roomCycle([["gallery", "Skulpturensaal"], ["gallery", "Kamecke-Halle"], ["gallery", "Kabinett"]]),
      storeys: 2,
      eave: metres(15.2),
      axis: u,
      hall: { width: 9.0, through: b.centre },
      finish: BODE_MUSEUM_FINISH,
      what: "Ernst von Ihne's Neo-Baroque domed palace at the northern prow of Museumsinsel",
      fixtures: bodeMuseumFixtures,
    };
  },
};
