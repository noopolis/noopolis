// Bespoke interior fixtures for Imperial Rome's AD 320 landmarks: Senate curia benches and consul's dais,
// basilica colonnades and law tribunals, temple altars and cella colonnades, amphitheatre/circus arena rings,
// imperial bath pools, and Palatine peristyle fountains. Every fixture checks inFootprint so nothing spills outside walls.
import { citySolids, type CitySolids, type Material } from "../../../shared/layout/city-solids.ts";
import { inFootprint } from "../../../shared/layout/footprint-geometry.ts";
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/place-frame.ts";
import { lathe } from "./amsterdam-landmark-kit.ts";
import { ROME_BRICK_LOOK, ROME_MARBLE_LOOK, ROME_TRAVERTINE_LOOK } from "./skin-rome-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";

const FLOOR = 0.136;
type Rings = readonly (readonly Point2[])[];

function fitsBox(rings: Rings, x: number, z: number, w: number, d: number): boolean {
  const hw = w / 2 + 0.04, hd = d / 2 + 0.04;
  return [[0, 0], [-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].every(([dx = 0, dz = 0]) =>
    inFootprint([x + dx, z + dz], rings));
}

function putBox(m: CitySolids, rings: Rings, x: number, y: number, z: number, w: number, h: number, d: number, color: Material): void {
  if (fitsBox(rings, x, z, w, d)) m.box(x, y, z, w, h, d, color);
}

function paveHall(m: CitySolids, frame: PlaceFrame, step: number, slabs: readonly Material[]): void {
  const [z0, z1] = frame.layout.hall, [x0, x1] = frame.layout.hallRun;
  for (let x = x0; x < x1 - 0.2; x += step) {
    for (let z = z0 + 0.08, k = 0; z < z1 - 0.2; z += step, k++) {
      const w = Math.min(step - 0.04, x1 - x), d = Math.min(step - 0.04, z1 - 0.08 - z);
      if (w > 0.2 && d > 0.2 && fitsBox(frame.rings, x + w / 2, z + d / 2, w, d)) {
        m.face([[x, FLOOR, z], [x + w, FLOOR, z], [x + w, FLOOR, z + d], [x, FLOOR, z + d]],
          slabs[(k + Math.round(Math.abs(x))) % slabs.length]!);
      }
    }
  }
}

/** Curia Julia interior: opus sectile central aisle flanked by tiered senatorial marble benches and the Consul's dais. */
export function curiaFixtures(frame: PlaceFrame): FloorFixtures[] {
  const L = ROME_MARBLE_LOOK, [z0, z1] = frame.layout.hall, [x0, x1] = frame.layout.hallRun;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, span = Math.max(1.8, x1 - x0 - 1.6), halfZ = Math.max(0.9, (z1 - z0) * 0.44);
  const m = citySolids();
  paveHall(m, frame, 1.1, [L.marble, L.trim]);
  for (const side of [-1, 1] as const) {
    for (let t = 0; t < 3; t++) {
      const bz = cz + side * (halfZ * 0.45 + t * 0.36);
      putBox(m, frame.rings, cx, FLOOR, bz, span * 0.72, 0.22 + t * 0.2, 0.34, t % 2 ? L.marble : L.stone);
    }
  }
  const daisX = x1 - Math.min(1.8, span * 0.18);
  putBox(m, frame.rings, daisX, FLOOR, cz, 1.4, 0.48, Math.min(2.6, halfZ * 1.1), L.marble);
  putBox(m, frame.rings, daisX - 1.1, FLOOR, cz, 0.55, 0.9, 0.55, L.gold);
  return [{
    faces: m.faces,
    labels: [
      { name: "Senatorial Benches", at: [cx, 0.9, cz] },
      { name: "Altar of Victory", at: [daisX - 1.1, 1.3, cz] },
    ],
  }];
}

/** Roman Basilica interior (Basilica Julia, Aemilia, Ulpia, Maxentius, Tabularium): double marble colonnades & tribunal. */
export function basilicaFixtures(frame: PlaceFrame): FloorFixtures[] {
  const L = ROME_MARBLE_LOOK, [z0, z1] = frame.layout.hall, [x0, x1] = frame.layout.hallRun;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, spanX = Math.max(2.4, x1 - x0 - 1.6), spanZ = Math.max(1.6, z1 - z0);
  const m = citySolids();
  paveHall(m, frame, 1.4, [L.marble, L.stone]);
  const cols = Math.max(3, Math.min(10, Math.round(spanX / 3.0)));
  for (let i = 0; i < cols; i++) {
    const x = x0 + 0.9 + ((x1 - x0 - 1.8) * i) / Math.max(1, cols - 1);
    for (const z of [z0 + 0.35, z1 - 0.35]) {
      putBox(m, frame.rings, x, FLOOR, z, 0.48, 0.2, 0.48, L.stone);
      putBox(m, frame.rings, x, FLOOR + 0.2, z, 0.34, 2.5, 0.34, L.marble);
    }
  }
  const tx = x1 - Math.min(2.2, spanX * 0.16);
  putBox(m, frame.rings, tx, FLOOR, cz, 1.8, 0.48, Math.min(3.4, spanZ * 0.52), L.marble);
  putBox(m, frame.rings, tx - 0.25, FLOOR + 0.48, cz, 0.48, 0.42, 1.2, "#7a5236");
  return [{
    faces: m.faces,
    labels: [
      { name: "Marble Nave", at: [cx, 0.8, cz] },
      { name: "Praetor's Tribunal", at: [tx, 1.2, cz] },
    ],
  }];
}

/** Roman Temple interior: marble cella pavement, cult statue pedestal and sacrificial altar. */
export function templeFixtures(frame: PlaceFrame): FloorFixtures[] {
  const L = ROME_MARBLE_LOOK, [z0, z1] = frame.layout.hall, [x0, x1] = frame.layout.hallRun;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, spanX = Math.max(2, x1 - x0 - 1.2);
  const m = citySolids();
  paveHall(m, frame, 1.2, [L.marble, L.trim]);
  const statX = x0 + Math.min(2.4, spanX * 0.25);
  putBox(m, frame.rings, statX, FLOOR, cz, 1.6, 0.72, 2.0, L.marble);
  putBox(m, frame.rings, statX, FLOOR + 0.72, cz, 0.65, 1.7, 0.65, L.gold);
  const altX = cx + spanX * 0.16;
  putBox(m, frame.rings, altX, FLOOR, cz, 0.95, 0.78, 0.95, L.stone);
  putBox(m, frame.rings, altX, FLOOR + 0.78, cz, 1.1, 0.12, 1.1, L.marble);
  return [{
    faces: m.faces,
    labels: [
      { name: "Cult Statue", at: [statX, 2.2, cz] },
      { name: "Sanctuary Altar", at: [altX, 1.2, cz] },
    ],
  }];
}

/** Spectacle venue interior (Colosseum, Circus Maximus, Theatre of Marcellus): sand arena floor & podium wall. */
export function arenaFixtures(frame: PlaceFrame): FloorFixtures[] {
  const L = ROME_TRAVERTINE_LOOK, [z0, z1] = frame.layout.hall, [x0, x1] = frame.layout.hallRun;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, spanX = Math.max(3, x1 - x0 - 2.0), spanZ = Math.max(2, z1 - z0);
  const m = citySolids();
  paveHall(m, frame, 1.8, [L.sand, L.sand]);
  for (const z of [z0 + 0.35, z1 - 0.35]) putBox(m, frame.rings, cx, FLOOR, z, spanX * 0.8, 0.7, 0.45, L.marble);
  putBox(m, frame.rings, cx, FLOOR, cz, Math.min(3.5, spanX * 0.18), 0.12, Math.min(1.4, spanZ * 0.22), L.stone);
  return [{
    faces: m.faces,
    labels: [
      { name: "Sand Arena", at: [cx, 0.6, cz] },
      { name: "Senatorial Podium", at: [cx, 1.0, z0 + 0.5] },
    ],
  }];
}

/** Imperial Thermae & Palatine Palace interior: marble thermal plunge pool / impluvium and peristyle columns. */
export function thermaeFixtures(frame: PlaceFrame): FloorFixtures[] {
  const L = ROME_BRICK_LOOK, M = ROME_MARBLE_LOOK, [z0, z1] = frame.layout.hall, [x0, x1] = frame.layout.hallRun;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, spanX = Math.max(3, x1 - x0 - 2.0), spanZ = Math.max(2, z1 - z0);
  const m = citySolids();
  paveHall(m, frame, 1.5, [M.marble, M.trim]);
  const pw = Math.min(7.5, spanX * 0.45), pd = Math.min(4.8, spanZ * 0.52);
  putBox(m, frame.rings, cx, FLOOR, cz, pw, 0.24, pd, M.marble);
  if (fitsBox(frame.rings, cx, cz, pw - 0.4, pd - 0.4)) {
    m.ground(cx, cz, pw - 0.4, pd - 0.4, FLOOR + 0.25, L.water);
  }
  if (fitsBox(frame.rings, cx, cz, 1.6, 1.6)) {
    lathe(m, cx, cz, [[0.55, FLOOR + 0.24], [0.22, FLOOR + 0.9], [0.45, FLOOR + 1.05], [0.1, FLOOR + 1.4]], 8, M.marble);
  }
  for (const sx of [-1, 1] as const) {
    for (const sz of [-1, 1] as const) {
      putBox(m, frame.rings, cx + sx * (pw * 0.5 + 0.5), FLOOR, cz + sz * (pd * 0.5 + 0.4), 0.45, 2.6, 0.45, M.marble);
    }
  }
  return [{
    faces: m.faces,
    labels: [
      { name: "Marble Basin", at: [cx, 1.5, cz] },
      { name: "Peristyle Colonnade", at: [cx - pw * 0.4, 1.1, z0 + 0.4] },
    ],
  }];
}
