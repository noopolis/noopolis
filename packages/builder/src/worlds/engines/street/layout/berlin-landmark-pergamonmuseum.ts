// Pergamonmuseum (Alfred Messel & Ludwig Hoffmann, 1930): monumental three-wing Muschelkalk limestone complex
// framing the Ehrenhof facing Kupfergraben, with recessed 6-column wing porticoes, skylit museum roofs,
// and interior halls for the Pergamon Altar, Ishtar Gate, Market Gate of Miletus and Islamic Art.
import { citySolids, illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import { orientedBox, ringArea } from "../../../shared/layout/footprint-geometry.ts";
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/place-frame.ts";
import { band, edgesOf, hipRoof, lathe, onEdge, opening, pilaster, prism, ridgeRoof, walls, type Edge } from "./amsterdam-landmark-kit.ts";
import { metres, piecesOf } from "./berlin-landmark-civic.ts";
import {
  FLOOR_Y, hallBoxOf, hallSlabs, insidePlan, ionicCol, pedimentSpan, roomCycle,
} from "./berlin-landmark-helpers.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { room } from "./city-map-rooms.ts";
import { BERLIN_PALETTE as P, PERGAMONMUSEUM_FINISH } from "./skin-berlin-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";

export const PERGAMONMUSEUM_HEIGHT = metres(30.2);

function dressLimestoneEdge(m: CitySolids, e: Edge, plinth: number, eave: number, seed: number): void {
  band(m, e, plinth, 0.26, 0.16, P.plinth);
  band(m, e, eave - metres(2.8), 0.22, 0.18, P.limestoneLight);
  band(m, e, eave - 0.38, 0.42, 0.32, P.limestoneLight);
  // Dentil frieze blocks directly beneath the heavy classical cornice.
  const dentils = Math.max(2, Math.round(e.length / metres(1.8)));
  for (let d = 0; d < dentils; d++) {
    pilaster(m, e, (d + 0.5) * e.length / dentils, eave - metres(1.2), metres(0.75), 0.22, 0.18, P.limestoneLight);
  }
  const bays = Math.max(2, Math.round(e.length / metres(5.4))), step = e.length / bays;
  for (let i = 0; i <= bays; i++) {
    pilaster(m, e, i * step, plinth, eave - plinth - metres(2.8), 0.34, 0.1, P.limestoneLight);
  }
  // Ground and piano-nobile windows under the monumental blind upper frieze wall.
  if (eave > metres(16)) {
    for (let i = 0; i < bays; i++) {
      for (const [sill, h] of [[metres(5.2), metres(4.4)], [metres(11.2), metres(4.6)]] as const) {
        if (sill + h > eave - metres(3.2)) continue;
        opening(m, e, {
          at: (i + 0.5) * step, y: sill, width: Math.min(step * 0.46, metres(2.1)), height: h, head: "square",
          glass: illuminated(P.glass, (i + seed) % 4 === 0), frame: P.limestoneLight, mullions: 1, transoms: 1,
        });
      }
    }
  }
}

/** Pergamonmuseum exterior: 3-wing Muschelkalk limestone Ehrenhof, 6-column front temple porticoes and skylit roofs. */
export function drawPergamonmuseum(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const parts = piecesOf(map, b), plinth = metres(4.2);
  let highest = metres(25);

  for (const part of parts) {
    const ring = part.rings[0] ?? [];
    if (ring.length < 3) continue;
    const areaSqm = ringArea(ring) * CITY_UNIT * CITY_UNIT;
    const isCentral = part.roof === "hipped" || part.top >= metres(28);
    const isWing = areaSqm > 1200;
    const eave = isCentral ? metres(25.8) : isWing ? metres(21.4) : Math.max(metres(9.5), part.top);
    const ridgeTop = isCentral ? PERGAMONMUSEUM_HEIGHT : isWing ? metres(25.2) : eave;
    highest = Math.max(highest, ridgeTop);

    walls(m, ring, 0, plinth, P.plinth);
    walls(m, ring, plinth, eave, P.limestone);
    if (isCentral || isWing) {
      for (const e of edgesOf(ring, 1.0)) dressLimestoneEdge(m, e, plinth, eave, part.index);
      if (isCentral) {
        hipRoof(m, ring, eave, ridgeTop - eave, P.zinc);
      } else {
        ridgeRoof(m, ring, eave, ridgeTop - eave, P.zinc, P.limestone, illuminated(P.glassDome, true));
      }
      // On the protruding west/SW fronts facing Kupfergraben, add Messel's recessed 6-column Ionic temple portico.
      if (isWing && !isCentral) {
        const westFront = edgesOf(ring, 4)
          .filter((e) => e.n[0] < -0.5 && e.n[1] > 0.3 && e.length >= metres(20) && e.length <= metres(48))
          .sort((a, c) => c.length - a.length)[0];
        if (westFront) {
          const mid = westFront.length / 2, portW = Math.min(westFront.length * 0.72, metres(24));
          const colBase = plinth, colTop = metres(14.8), yaw = Math.atan2(westFront.u[1], westFront.u[0]);
          const [px, pz] = onEdge(westFront, mid, metres(1.2));
          m.box(px, colBase, pz, portW, colTop - colBase, metres(2.2), P.steelDark, yaw);
          m.box(px, colTop, pz, portW + 0.3, metres(1.8), metres(2.6), P.limestoneLight, yaw);
          m.box(px, colBase + 0.1, pz, portW * 0.85, 0.14, 0.2, illuminated(P.lampWarm, true), yaw);
          for (let k = 0; k < 6; k++) {
            const at = mid - portW * 0.42 + (k * portW * 0.84) / 5;
            const [cx, cz] = onEdge(westFront, at, metres(2.0));
            ionicCol(m, cx, cz, colBase, colTop, metres(0.56), P.limestoneLight, P.plinth);
          }
          const [pedX, pedZ] = onEdge(westFront, mid, metres(2.2));
          pedimentSpan(m, pedX, pedZ, westFront.u, westFront.n, portW + 0.3, colTop + metres(1.8), metres(4.2),
            P.limestone, P.limestoneLight, P.limestone, 0.25);
        }
      }
    } else {
      // Lower Ehrenhof entrance pavilion and bridge link.
      prism(m, ring, 0, eave, P.limestone, P.zinc);
      for (const e of edgesOf(ring, 1.0)) {
        band(m, e, eave - 0.24, 0.26, 0.2, P.limestoneLight);
        const bays = Math.max(1, Math.round(e.length / metres(4.5))), step = e.length / bays;
        for (let i = 0; i < bays; i++) {
          opening(m, e, {
            at: (i + 0.5) * step, y: metres(2.2), width: Math.min(step * 0.5, metres(2.0)), height: Math.max(1, eave - metres(4)),
            head: "square", glass: illuminated(P.glass, true), frame: P.limestoneLight,
          });
        }
      }
    }
  }
  return highest;
}

/** Pergamonmuseum interior: Pergamon Altar hall, cobalt-blue Ishtar Gate, Market Gate of Miletus and Mshatta facade. */
export function pergamonmuseumFixtures(frame: PlaceFrame): FloorFixtures[] {
  const { x0, x1, midX, midZ, spanX, spanZ } = hallBoxOf(frame);
  const ground = citySolids();
  hallSlabs(ground, frame, P.limestoneLight, P.marble, 1.5);

  // Central Pergamon Altar: wide white marble steps rising to a U-shaped Ionic colonnade podium.
  for (let i = 0; i < 6; i++) {
    const sx = midX - 0.6 + i * 0.36;
    if (insidePlan(frame, sx, midZ, 0.4)) ground.box(sx, FLOOR_Y, midZ, 0.36, 0.16 * (i + 1), Math.min(3.4, spanZ * 0.5), P.marble);
  }
  if (insidePlan(frame, midX + 1.8, midZ, 0.6)) {
    ground.box(midX + 1.8, FLOOR_Y, midZ, 1.4, 1.05, Math.min(4.0, spanZ * 0.6), P.marble);
    for (let k = -2; k <= 2; k++) {
      const cz = midZ + k * Math.min(0.8, spanZ * 0.12);
      if (insidePlan(frame, midX + 2.1, cz, 0.22)) lathe(ground, midX + 2.1, cz, [[0.14, FLOOR_Y + 1.05], [0.12, FLOOR_Y + 2.4]], 8, P.marble);
    }
  }

  // Glazed cobalt-blue Babylonian Ishtar Gate (Ischtar-Tor) in the south wing.
  const ishtarX = x1 - spanX * 0.2;
  if (insidePlan(frame, ishtarX, midZ, 0.7)) {
    for (const side of [-1, 1]) {
      const tz = midZ + side * Math.min(1.4, spanZ * 0.24);
      if (insidePlan(frame, ishtarX, tz, 0.4)) {
        ground.box(ishtarX, FLOOR_Y, tz, 0.95, 2.8, 0.95, P.glazeBlue);
        ground.box(ishtarX, FLOOR_Y + 2.55, tz, 1.0, 0.22, 1.0, P.goldBright);
      }
    }
    ground.box(ishtarX, FLOOR_Y + 1.9, midZ, 0.85, 0.85, Math.min(2.6, spanZ * 0.42), P.glazeBlue);
    ground.box(ishtarX, FLOOR_Y + 2.55, midZ, 0.9, 0.18, Math.min(2.7, spanZ * 0.44), P.goldBright);
  }

  // Market Gate of Miletus (Markttor von Milet) classical sandstone facade in the flanking hall.
  const miletX = x0 + spanX * 0.2;
  if (insidePlan(frame, miletX, midZ, 0.6)) {
    ground.box(miletX, FLOOR_Y, midZ, 0.65, 2.5, Math.min(3.8, spanZ * 0.56), P.sandstonePale);
    ground.box(miletX, FLOOR_Y + 2.5, midZ, 0.75, 0.35, Math.min(4.0, spanZ * 0.6), P.sandstoneWarm);
  }

  // Floor 1: Museum of Islamic Art (Mshatta stone facade and exhibition showcases).
  const upper = citySolids();
  hallSlabs(upper, frame, P.sandstonePale, P.limestoneLight, 1.5);
  if (insidePlan(frame, midX, midZ - Math.min(1.8, spanZ * 0.3), 0.5)) {
    upper.box(midX, FLOOR_Y, midZ - Math.min(1.8, spanZ * 0.3), Math.min(7.5, spanX * 0.45), 2.1, 0.5, P.sandstoneWarm);
  }
  for (const cx of [midX - 2, midX, midX + 2]) {
    if (insidePlan(frame, cx, midZ + 0.8, 0.4)) upper.box(cx, FLOOR_Y, midZ + 0.8, 1.1, 0.85, 0.65, P.oak);
  }

  return [
    {
      faces: ground.faces,
      labels: [
        { name: "Pergamonaltar", at: [midX + 1.2, 1.6, midZ] },
        { name: "Ischtar-Tor", at: [ishtarX, 2.2, midZ] },
        { name: "Markttor von Milet", at: [miletX, 2.0, midZ] },
      ],
    },
    {
      faces: upper.faces,
      labels: [{ name: "Museum für Islamische Kunst (Mschatta-Fassade)", at: [midX, 1.5, midZ] }],
    },
  ];
}

export const PERGAMONMUSEUM_LANDMARK: MapLandmark = {
  top: 31 / CITY_UNIT,
  draw: drawPergamonmuseum,
  plan(_map, b) {
    const { u } = orientedBox(b.rings[0] ?? []);
    return {
      floors: [
        [room("reception", "Ehrenhof-Foyer", 2), room("gallery", "Pergamonsaal", 3), room("gallery", "Vorderasiatisches Museum", 3)],
        [room("gallery", "Islamische Kunst", 3), room("gallery", "Antikensammlung", 2)],
      ],
      spare: roomCycle([["gallery", "Hellenistischer Saal"], ["gallery", "Babylonische Prozessionsstraße"], ["gallery", "Skulpturengalerie"]]),
      storeys: 2,
      eave: metres(21.4),
      axis: u,
      hall: { width: 9.5, through: b.centre },
      finish: PERGAMONMUSEUM_FINISH,
      what: "Monumental three-wing classical museum housing the Pergamon Altar, Ishtar Gate and Market Gate of Miletus",
      fixtures: pergamonmuseumFixtures,
    };
  },
};
