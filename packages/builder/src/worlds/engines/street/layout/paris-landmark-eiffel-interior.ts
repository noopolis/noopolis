// Visitable four-level interior program for Tour Eiffel: Esplanade (0 m), 1st floor (57.6 m),
// 2nd floor (115.7 m), and Summit (276.1 m), connected by multi-stop lifts with Simfile capacity.
import { citySolids, illuminated } from "../../../shared/layout/city-solids.ts";
import { inFootprint } from "../../../shared/layout/footprint-geometry.ts";
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/place-frame.ts";
import type { VerticalLink } from "../../../shared/layout/vertical-links.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { room } from "./city-map-rooms.ts";
import { EIFFEL_TOWER_LOOK as LOOK } from "./skin-paris-landmarks.ts";
import type { StreetRoom } from "./street-scene.ts";

const metres = (m: number): number => m / CITY_UNIT;

export const EIFFEL_FLOOR1_Y = metres(57.6);
export const EIFFEL_FLOOR2_Y = metres(115.7);
export const EIFFEL_SUMMIT_Y = metres(276.1);
export const EIFFEL_LIFT_SECONDS = 30;
export const EIFFEL_LIFT_CAPACITY = 12;

const FLOOR = 0.136;
const DARK_BRONZE = LOOK.slate;
const GLASS_FLOOR = "#7ea4b8";

const inside = (frame: PlaceFrame, x: number, z: number, pad = 0.2): boolean =>
  [[0, 0], [pad, 0], [-pad, 0], [0, pad], [0, -pad]].every(([dx, dz]) => inFootprint([x + dx!, z + dz!], frame.rings));

/** Four-level visitable interior: Esplanade, 1st floor (57.6 m), 2nd floor (115.7 m), Summit (276.1 m). */
export function eiffelFixtures(frame: PlaceFrame): FloorFixtures[] {
  const [z0, z1] = frame.layout.hall, [x0, x1] = frame.layout.hallRun;
  const midZ = (z0 + z1) / 2, cx = (x0 + x1) / 2;

  // Floor 0: Parvis / Esplanade under the arches (ticket counters, queue stanchions, pillar lift lobby).
  const f0 = citySolids();
  if (inside(frame, x0 + 2.4, midZ - 1.5, 0.4)) {
    f0.box(x0 + 2.4, FLOOR, midZ - 1.5, 2.6, 0.76, 0.56, LOOK.oak);
    f0.box(x0 + 2.4, FLOOR + 0.76, midZ - 1.5, 2.68, 0.06, 0.62, LOOK.stone);
    f0.box(x0 + 2.4, FLOOR + 1.2, midZ - 1.7, 1.6, 0.34, 0.06, illuminated(LOOK.lamp, true));
  }
  for (const side of [-1, 1]) {
    const qz = midZ + side * 1.3;
    for (let qx = x0 + 2; qx <= -1.4; qx += 1.2) {
      if (inside(frame, qx, qz, 0.15)) f0.box(qx, FLOOR, qz, 0.08, 0.62, 0.08, DARK_BRONZE);
    }
  }

  // Floor 1 (57.6 m): First Platform glass-floor walkway panels, perimeter iron balustrade, brasserie bar.
  const f1 = citySolids();
  for (let gx = -4.2; gx <= 4.2; gx += 1.4) {
    if (inside(frame, gx, midZ + 1.45, 0.35)) f1.box(gx, FLOOR, midZ + 1.45, 1.1, 0.04, 0.9, GLASS_FLOOR);
  }
  if (inside(frame, -2.8, midZ - 1.5, 0.45)) {
    f1.box(-2.8, FLOOR, midZ - 1.5, 2.4, 0.76, 0.56, LOOK.oak);
    f1.box(-2.8, FLOOR + 0.76, midZ - 1.5, 2.48, 0.06, 0.62, LOOK.marble);
  }

  // Floor 2 (115.7 m): Second Platform panoramic gallery, telescopes, Le Jules Verne dining counter.
  const f2 = citySolids();
  for (const sx of [-3.2, 0, 3.2]) {
    if (inside(frame, sx, midZ + 1.6, 0.25)) {
      f2.box(sx, FLOOR, midZ + 1.6, 0.14, 0.9, 0.14, DARK_BRONZE);
      f2.box(sx, FLOOR + 0.9, midZ + 1.65, 0.32, 0.14, 0.42, LOOK.gold);
    }
  }
  if (inside(frame, 2.8, midZ - 1.4, 0.45)) {
    f2.box(2.8, FLOOR, midZ - 1.4, 2.2, 0.74, 0.54, DARK_BRONZE);
    f2.box(2.8, FLOOR + 0.74, midZ - 1.4, 2.26, 0.05, 0.58, LOOK.gold);
  }

  // Floor 3 (276.1 m): Summit observation deck, Bar a Champagne, Gustave Eiffel's study vitrine.
  const f3 = citySolids();
  if (inside(frame, -2.4, midZ + 1.35, 0.45)) {
    f3.box(-2.4, FLOOR, midZ + 1.35, 2.0, 0.78, 0.52, LOOK.gold);
    f3.box(-2.4, FLOOR + 0.78, midZ + 1.35, 2.08, 0.06, 0.58, LOOK.marble);
  }
  if (inside(frame, 2.4, midZ - 1.35, 0.45)) {
    f3.box(2.4, FLOOR, midZ - 1.35, 1.6, 0.65, 0.85, LOOK.oak);
    f3.box(2.4, FLOOR + 0.65, midZ - 1.35, 0.35, 0.24, 0.35, illuminated(LOOK.lamp, true));
  }

  return [
    { faces: f0.faces, labels: [{ name: "Esplanade & Billetterie", at: [x0 + 2.4, 1.2, midZ - 1.2] }, { name: "Ascenseurs", at: [0, 1.4, midZ - 0.6] }] },
    { faces: f1.faces, labels: [{ name: "1er Etage (57 m)", at: [cx, 1.2, midZ + 1.4] }] },
    { faces: f2.faces, labels: [{ name: "2e Etage (115 m)", at: [cx, 1.2, midZ + 1.4] }] },
    { faces: f3.faces, labels: [{ name: "Sommet (276 m) & Bar a Champagne", at: [-2.4, 1.2, midZ + 1.3] }] },
  ];
}

export const EIFFEL_LIFTS: readonly VerticalLink[] = [
  { id: "tower-lift", kind: "lift", floors: [0, 1, 2, 3], at: [0, 0], rideSeconds: EIFFEL_LIFT_SECONDS, capacity: EIFFEL_LIFT_CAPACITY, allStops: true },
];

const SPARES: readonly (readonly (readonly [string, string])[])[] = [
  [["waiting", "Parvis Pilier Nord"], ["waiting", "Parvis Pilier Sud"], ["waiting", "File Ascenseurs"], ["reception", "Pilier Ouest"]],
  [["waiting", "Plancher de Verre"], ["waiting", "Galerie Ferrie"], ["waiting", "Pavillon Gustave Eiffel"], ["cafe", "Brasserie"]],
  [["waiting", "Galerie Panoramique"], ["waiting", "Vue Champ de Mars"], ["waiting", "Vue Trocadero"], ["cafe", "Bar Macarons"]],
  [["waiting", "Galerie Nord"], ["waiting", "Galerie Sud"], ["waiting", "Bureau de Gustave Eiffel"], ["waiting", "Belvedere 276 m"]],
];

export function eiffelSpareRoom(floor: number, slot: number): StreetRoom {
  const list = SPARES[Math.min(floor, SPARES.length - 1)]!;
  const [type, name] = list[slot % list.length]!;
  return room(type, name);
}
