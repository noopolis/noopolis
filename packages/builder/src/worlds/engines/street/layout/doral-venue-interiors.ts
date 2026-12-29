// Shared interior floor and fixture palette for Trump National Doral Miami, plus the clubhouse and hotel salons.
// The Legends Ballroom G20 plenary lives in doral-venue-plenary.ts.
import { citySolids, type CitySolids, inFootprint } from "../../../shared/layout/index.ts";
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/index.ts";

/** Shared floor height and colours for Doral interior fixtures. */
export const DORAL_FIXTURE = {
  FLOOR: 0.136,
  WALNUT: "#4d3220",
  TABLE_TOP: "#f0eadc",
  CARPET_GOLD: "#d6b35e",
  CARPET_NAVY: "#213654",
  CARPET_CREAM: "#efe8d8",
  CHAIR: "#e6dfd1",
} as const;

const { FLOOR, WALNUT, TABLE_TOP, CARPET_GOLD, CARPET_CREAM } = DORAL_FIXTURE;
const MARBLE_A = "#f4efe5";
const MARBLE_B = "#e4ddd0";

/** Draws a chequered marble floor over the part of a rectangle inside the footprint, whole tiles only. */
export function drawMarbleFloor(m: CitySolids, frame: PlaceFrame, x0: number, x1: number, z0: number, z1: number, step = 1.6): void {
  for (let x = x0; x < x1 - 0.1; x += step) {
    for (let z = z0 + 0.05, k = 0; z < z1 - 0.1; z += step, k++) {
      const xb = Math.min(x1, x + step - 0.02);
      const zb = Math.min(z1 - 0.05, z + step - 0.02);
      const corners: [number, number][] = [[x + 0.05, z + 0.05], [xb - 0.05, z + 0.05], [xb - 0.05, zb - 0.05], [x + 0.05, zb - 0.05]];
      if (corners.every((p) => inFootprint(p, frame.rings))) {
        m.face([[x, FLOOR, z], [xb, FLOOR, z], [xb, FLOOR, zb], [x, FLOOR, zb]], (k + Math.round(Math.abs(x))) % 2 === 0 ? MARBLE_A : MARBLE_B);
      }
    }
  }
}

/** Designed interior fixtures for the resort hotel block among the villa lodges. */
export function doralClubhouseFixtures(frame: PlaceFrame): FloorFixtures[] {
  const { layout } = frame;
  const [z0, z1] = layout.hall, [x0, x1] = layout.hallRun;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const spanX = Math.max(4, x1 - x0);

  const salon = citySolids();
  drawMarbleFloor(salon, frame, x0, x1, z0, z1, 1.4);
  for (const offset of [-spanX * 0.24, 0, spanX * 0.24]) {
    const tx = cx + offset;
    if (!inFootprint([tx, cz], frame.rings)) continue;
    salon.oval(tx, FLOOR + 0.008, cz, 1.25, 1.25, CARPET_GOLD, 20);
    salon.oval(tx, FLOOR + 0.012, cz, 1.12, 1.12, CARPET_CREAM, 20);
    salon.oval(tx, FLOOR + 0.45, cz, 0.72, 0.72, TABLE_TOP, 16);
    salon.box(tx, FLOOR, cz, 0.32, 0.45, 0.32, WALNUT);
  }

  return [
    { faces: [], labels: [{ name: "Hotel Lobby & Bilateral Lounge", at: [cx, 0.7, cz] }] },
    { faces: salon.faces, labels: [{ name: "Delegation Salon", at: [cx, 0.85, cz] }] },
  ];
}

/** Designed interior fixtures for the Main Clubhouse (Bossa Nova Lounge below, circular Crystal Ballroom above). */
export function doralMainClubhouseFixtures(frame: PlaceFrame): FloorFixtures[] {
  const { layout } = frame;
  const [z0, z1] = layout.hall, [x0, x1] = layout.hallRun;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const spanX = Math.max(4, x1 - x0);

  const lobby = citySolids();
  drawMarbleFloor(lobby, frame, x0, x1, z0, z1, 1.6);

  const crystal = citySolids();
  drawMarbleFloor(crystal, frame, x0, x1, z0, z1, 1.4);
  for (const offset of [-spanX * 0.22, 0, spanX * 0.22]) {
    const tx = cx + offset;
    if (!inFootprint([tx, cz], frame.rings)) continue;
    crystal.oval(tx, FLOOR + 0.008, cz, 1.35, 1.35, CARPET_GOLD, 20);
    crystal.oval(tx, FLOOR + 0.012, cz, 1.2, 1.2, CARPET_CREAM, 20);
    crystal.oval(tx, FLOOR + 0.45, cz, 0.78, 0.78, TABLE_TOP, 16);
    crystal.box(tx, FLOOR, cz, 0.34, 0.45, 0.34, WALNUT);
  }

  return [
    { faces: lobby.faces, labels: [{ name: "Clubhouse Lobby & Bossa Nova Lounge", at: [cx, 0.75, cz] }] },
    { faces: crystal.faces, labels: [{ name: "Crystal Ballroom & Terrace", at: [cx, 0.9, cz] }] },
  ];
}
