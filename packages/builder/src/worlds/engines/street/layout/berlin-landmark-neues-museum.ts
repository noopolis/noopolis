// Neues Museum (Friedrich August Stueler, 1859; restored by David Chipperfield, 2009): warm sandstone and restored
// exposed brick wings, twin copper corner domes (Nordkuppel & Suedkuppel), glass-roofed Egyptian & Greek courts,
// central pedimented Treppenhalle (30.5m), and Chipperfield's monumental concrete staircase hall inside.
import { citySolids, illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import { earClip, keyhole, orientedBox, ringArea } from "../../../shared/layout/footprint-geometry.ts";
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/place-frame.ts";
import { band, centreOf, edgesOf, lathe, opening, pilaster, polygon, prism, ridgeRoof, walls } from "./amsterdam-landmark-kit.ts";
import { metres, piecesOf } from "./berlin-landmark-civic.ts";
import { FLOOR_Y, hallBoxOf, hallSlabs, insidePlan, pedimentSpan, roomCycle, safeRing } from "./berlin-landmark-helpers.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { room } from "./city-map-rooms.ts";
import { BERLIN_PALETTE as P, NEUES_MUSEUM_FINISH } from "./skin-berlin-landmarks.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

export const NEUES_MUSEUM_HEIGHT = metres(30.5);

/** Neues Museum exterior: neoclassical sandstone & brick body, twin corner domes, central pedimented Treppenhalle. */
export function drawNeuesMuseum(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const parts = piecesOf(map, b), outer = b.rings[0] ?? [];
  const plinth = metres(3.8), cornice = metres(20.2), hallEave = metres(25.2);

  // Main museum body with rusticated plinth, pilasters and two-tier classical museum windows.
  walls(m, outer, 0, plinth, P.plinth);
  walls(m, outer, plinth, cornice, P.sandstoneWarm);
  for (const tri of earClip(keyhole(b.rings))) m.face(tri.map(([x, z]): Point3 => [x, cornice, z]), P.zinc, 0.9);

  for (const e of edgesOf(outer, 1.0)) {
    band(m, e, plinth, 0.24, 0.16, P.sandstone);
    band(m, e, metres(11.6), 0.16, 0.12, P.sandstonePale);
    band(m, e, cornice - 0.3, 0.3, 0.26, P.sandstonePale);
    const bays = Math.max(1, Math.round(e.length / metres(4.6))), step = e.length / bays;
    for (let i = 0; i <= bays; i++) pilaster(m, e, i * step, plinth, cornice - plinth - 0.3, 0.26, 0.08, P.sandstonePale);
    for (let i = 0; i < bays; i++) {
      for (const [sill, h] of [[metres(5.2), metres(4.8)], [metres(13.2), metres(4.8)]] as const) {
        opening(m, e, {
          at: (i + 0.5) * step, y: sill, width: Math.min(step * 0.48, metres(2.0)), height: h, head: "square",
          glass: illuminated(P.glass, (i + Math.round(sill)) % 4 === 0), frame: P.sandstonePale, mullions: 1, transoms: 1,
        });
      }
    }
  }

  // Two glass-roofed inner courtyards (Egyptian Court & Greek Court) visible as glazed atrium monitors.
  const courts = parts.filter((p) => p.roof === "unknown" && ringArea(p.rings[0] ?? []) > 30);
  for (const court of courts) {
    const cr = court.rings[0] ?? [];
    if (cr.length >= 3) {
      prism(m, cr, cornice, cornice + metres(0.8), P.steelDark, illuminated(P.glassDome, true));
      ridgeRoof(m, cr, cornice + metres(0.8), metres(2.2), illuminated(P.glassDome, true), P.steelDark, P.steel);
    }
  }

  // Central rising Treppenhalle (Staircase Hall) with triangular classical pediments on east and west flanks.
  const hall = parts.find((p) => p.roof === "gabled") ?? b;
  const hallRing = hall.rings[0] ?? [];
  const [hx, hz] = centreOf(hallRing);
  if (hallRing.length >= 3) {
    walls(m, hallRing, cornice, hallEave, P.sandstoneWarm);
    for (const e of edgesOf(hallRing, 1.0)) {
      band(m, e, hallEave - 0.26, 0.28, 0.24, P.sandstonePale);
      band(m, e, hallEave - metres(1.1), metres(0.45), 0.12, P.gold);
      const bays = Math.max(1, Math.round(e.length / metres(5.0))), step = e.length / bays;
      for (let i = 0; i < bays; i++) {
        opening(m, e, {
          at: (i + 0.5) * step, y: cornice + metres(0.8), width: Math.min(step * 0.52, metres(2.4)), height: metres(3.2),
          head: "square", glass: illuminated(P.glass, true), frame: P.sandstonePale, mullions: 1,
        });
      }
    }
    ridgeRoof(m, hallRing, hallEave, NEUES_MUSEUM_HEIGHT - hallEave, P.zinc, P.sandstoneWarm, P.sandstonePale);
    // Classical pediments on the two gable ends of the Treppenhalle (east & west) with corner acroteria.
    const { u: hu, v: hv, lo, hi } = orientedBox(hallRing);
    const hallLen = hi[0] - lo[0], hallWidth = hi[1] - lo[1];
    for (const side of [-1, 1]) {
      const out: Point2 = [hu[0] * side, hu[1] * side];
      const along: Point2 = [hv[0], hv[1]];
      const px = hx + out[0] * (hallLen * 0.5 + 0.08), pz = hz + out[1] * (hallLen * 0.5 + 0.08);
      pedimentSpan(m, px, pz, along, out, hallWidth + 0.16, hallEave, NEUES_MUSEUM_HEIGHT - hallEave, P.sandstoneWarm, P.sandstonePale, P.ochreBrick, 0.22);
      for (const s of [-1, 1]) {
        const ax = px + along[0] * s * (hallWidth * 0.48), az = pz + along[1] * s * (hallWidth * 0.48);
        lathe(m, ax, az, [[0.18, hallEave], [0.22, hallEave + 0.45], [0, hallEave + 0.72]], 6, P.sandstonePale);
      }
    }
  }

  // Twin corner copper domes (Nordkuppel & Suedkuppel) rising over circular sandstone drums.
  const domes = parts.filter((p) => p.roof === "dome");
  for (const dome of domes) {
    const [dx, dz] = centreOf(dome.rings[0] ?? []);
    const dr = metres(5.4), drumTop = metres(23.0), cupolaTop = metres(26.6);
    const drum = polygon(dx, dz, dr, 12);
    prism(m, drum, cornice, drumTop, P.ochreBrick, P.sandstonePale);
    for (const e of edgesOf(drum)) band(m, e, drumTop - 0.18, 0.2, 0.14, P.sandstonePale);
    lathe(m, dx, dz, [
      [dr * 1.03, drumTop], [dr * 0.92, drumTop + metres(1.6)], [dr * 0.56, drumTop + metres(2.9)],
      [dr * 0.18, cupolaTop - metres(0.3)], [0, cupolaTop],
    ], 12, P.copper);
  }
  return NEUES_MUSEUM_HEIGHT;
}

/** Neues Museum interior: Egyptian & Greek courts, Chipperfield's concrete Treppenhalle and Nefertiti Nordkuppelsaal. */
export function neuesMuseumFixtures(frame: PlaceFrame): FloorFixtures[] {
  const { x0, x1, midX, midZ, spanX, spanZ } = hallBoxOf(frame);
  const ground = citySolids();
  hallSlabs(ground, frame, P.kunststein, P.sandstonePale, 1.3);
  // Egyptian Court (north) colonnade and obelisk/sarcophagus plinths; Greek Court (south) classical benches.
  const egyptX = x0 + spanX * 0.24, greekX = x1 - spanX * 0.24;
  for (const cx of [egyptX - 1.4, egyptX + 1.4]) {
    for (const side of [-1, 1]) {
      const cz = midZ + side * Math.min(2.1, spanZ * 0.34);
      if (insidePlan(frame, cx, cz, 0.3)) lathe(ground, cx, cz, [[0.26, FLOOR_Y], [0.22, 2.7]], 8, P.sandstoneWarm);
    }
  }
  if (insidePlan(frame, egyptX, midZ, 0.5)) {
    ground.box(egyptX, FLOOR_Y, midZ, 1.1, 0.72, 0.62, P.granite);
  }
  if (insidePlan(frame, greekX, midZ, 0.5)) {
    ground.box(greekX, FLOOR_Y, midZ, 1.4, 0.5, 0.9, P.marble);
  }

  // Floor 1: Chipperfield's iconic monolithic pale concrete triple-flight Treppenhalle + Nefertiti plinth.
  const main = citySolids();
  hallSlabs(main, frame, P.kunststein, P.marble, 1.4);
  for (let i = 0; i < 6; i++) {
    const sx = midX - 2.2 + i * 0.52;
    if (insidePlan(frame, sx, midZ, 0.4)) main.box(sx, FLOOR_Y, midZ, 0.5, 0.22 * (i + 1), Math.min(2.6, spanZ * 0.45), P.kunststein);
  }
  for (const side of [-1, 1]) {
    const bz = midZ + side * Math.min(1.5, spanZ * 0.26);
    if (insidePlan(frame, midX, bz, 0.35)) main.box(midX, FLOOR_Y, bz, 3.6, 1.15, 0.22, P.kunststein);
  }
  // Nordkuppelsaal bust of Nefertiti display plinth under the north dome.
  const nefX = x0 + spanX * 0.16;
  if (insidePlan(frame, nefX, midZ, 0.4)) {
    safeRing(main, frame, nefX, midZ, 0, 1.1, FLOOR_Y + 0.01, P.sandstone, 16);
    main.box(nefX, FLOOR_Y, midZ, 0.46, 1.05, 0.46, P.plinth);
    lathe(main, nefX, midZ, [[0.12, FLOOR_Y + 1.05], [0.14, FLOOR_Y + 1.42], [0, FLOOR_Y + 1.56]], 8, P.gold);
  }

  // Floor 2: Upper Treppenhalle gallery overlooking the staircase hall.
  const upper = citySolids();
  for (const side of [-1, 1]) {
    const gz = midZ + side * Math.min(1.9, spanZ * 0.32);
    if (insidePlan(frame, midX, gz, 0.4)) upper.box(midX, FLOOR_Y, gz, Math.min(6.4, spanX * 0.55), 0.9, 0.22, P.ochreBrick);
  }
  if (insidePlan(frame, midX, midZ, 0.8)) safeRing(upper, frame, midX, midZ, 0.9, 1.6, FLOOR_Y + 0.01, P.kunststein, 16);

  return [
    { faces: ground.faces, labels: [{ name: "Ägyptischer Hof", at: [egyptX, 1.0, midZ] }, { name: "Griechischer Hof", at: [greekX, 1.0, midZ] }] },
    { faces: main.faces, labels: [{ name: "Treppenhalle", at: [midX, 1.4, midZ] }, { name: "Nordkuppelsaal (Nofretete)", at: [nefX, 1.7, midZ] }] },
    { faces: upper.faces, labels: [{ name: "Antikengalerie", at: [midX, 1.1, midZ] }] },
  ];
}

export const NEUES_MUSEUM_LANDMARK: MapLandmark = {
  top: 31.5 / CITY_UNIT,
  draw: drawNeuesMuseum,
  plan(_map, b) {
    const { u } = orientedBox(b.rings[0] ?? []);
    return {
      floors: [
        [room("reception", "Eingangshalle", 2), room("gallery", "Ägyptisches Museum", 3)],
        [room("gallery", "Nofretete-Saal", 2), room("gallery", "Papyrussammlung", 2)],
        [room("gallery", "Vor- und Frühgeschichte", 3), room("storage", "Studienraum", 2)],
      ],
      spare: roomCycle([["gallery", "Ägyptische Galerie"], ["gallery", "Antikensaal"], ["gallery", "Ausstellungsraum"]]),
      storeys: 3,
      eave: metres(20.2),
      axis: u,
      hall: { width: 7.5, through: b.centre },
      finish: NEUES_MUSEUM_FINISH,
      what: "Stüler's classical museum restored by David Chipperfield with Treppenhalle, Egyptian Court and Nefertiti",
      fixtures: neuesMuseumFixtures,
    };
  },
};
