// Interior floor fixtures for Classical Athens bespoke landmarks (plan coordinates about origin,
// heights above the floor): Parthenon cella & golden Athena Parthenos, Tholos prytaneis couches & hearth,
// New Bouleuterion & Pnyx speaker's bema and council benches, Agora stoas and Enneakrounos spring basin.
import { citySolids, type CitySolids } from "../../../shared/layout/city-solids.ts";
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/place-frame.ts";
import { m2u } from "./athens-landmark-kit.ts";
import { ATHENS_LOOK } from "./skin-athens-landmarks.ts";
import type { Point3 } from "./street-path-types.ts";

function buildFloor(
  frame: PlaceFrame,
  draw: (m: CitySolids, spanX: number, spanZ: number, labels: { name: string; at: Point3 }[]) => void,
): FloorFixtures[] {
  const m = citySolids(), labels: { name: string; at: Point3 }[] = [];
  const ring = frame.rings[0] ?? [];
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [x, z] of ring) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  const spanX = Number.isFinite(maxX - minX) ? maxX - minX : 8;
  const spanZ = Number.isFinite(maxZ - minZ) ? maxZ - minZ : 6;
  draw(m, spanX, spanZ, labels);
  return [{ faces: m.faces, labels }];
}

/** Parthenon interior: double-tier inner Doric colonnade and the colossal gold-and-ivory Athena Parthenos statue. */
export function parthenonFixtures(frame: PlaceFrame): FloorFixtures[] {
  const L = ATHENS_LOOK;
  return buildFloor(frame, (m, spanX, spanZ, labels) => {
    m.box(spanX * 0.08, 0, 0, Math.min(spanX * 0.2, m2u(5.5)), m2u(0.32), Math.min(spanZ * 0.26, m2u(4.0)), L.water);
    m.box(-spanX * 0.08, 0, 0, Math.min(spanX * 0.14, m2u(3.8)), m2u(1.2), Math.min(spanZ * 0.24, m2u(3.8)), L.marbleShade);
    m.box(-spanX * 0.08, m2u(1.2), 0, m2u(1.5), m2u(4.2), m2u(1.3), L.gold);
    labels.push({ name: "Athena Parthenos", at: [-spanX * 0.08, m2u(5.8), 0] });
    for (const side of [-1, 1] as const) {
      for (let i = -2; i <= 2; i++) {
        m.box(i * spanX * 0.12, 0, side * spanZ * 0.28, m2u(0.65), m2u(4.4), m2u(0.65), L.marble);
      }
    }
  });
}

/** Tholos interior: central public hearth (Hestia) ringed by 6 columns and dining couches (klinai) of the 50 prytaneis. */
export function tholosFixtures(frame: PlaceFrame): FloorFixtures[] {
  const L = ATHENS_LOOK;
  return buildFloor(frame, (m, spanX, spanZ, labels) => {
    const rad = Math.min(spanX, spanZ) * 0.32;
    m.box(0, 0, 0, m2u(1.6), m2u(0.75), m2u(1.6), L.marbleShade);
    m.box(0, m2u(0.75), 0, m2u(0.9), m2u(0.3), m2u(0.9), L.redFrieze);
    labels.push({ name: "Hearth of Hestia", at: [0, m2u(1.6), 0] });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      m.box(Math.cos(a) * rad * 0.55, 0, Math.sin(a) * rad * 0.55, m2u(0.55), m2u(4.0), m2u(0.55), L.marble);
      m.box(Math.cos(a) * rad * 0.9, 0, Math.sin(a) * rad * 0.9, m2u(1.5), m2u(0.55), m2u(0.8), L.timber, a + Math.PI / 2);
    }
  });
}

/** New Bouleuterion & Pnyx interior: speaker's bema facing tiered wooden/stone council benches. */
export function assemblyFixtures(frame: PlaceFrame): FloorFixtures[] {
  const L = ATHENS_LOOK;
  return buildFloor(frame, (m, spanX, spanZ, labels) => {
    m.box(-spanX * 0.16, 0, 0, m2u(2.2), m2u(0.95), m2u(2.8), L.marble);
    labels.push({ name: "Bema", at: [-spanX * 0.16, m2u(1.6), 0] });
    for (let row = 0; row < 3; row++) {
      const rx = spanX * (0.04 + row * 0.1);
      m.box(rx, 0, 0, m2u(0.75), m2u(0.55 + row * 0.28), Math.min(spanZ * 0.55, m2u(8 + row * 2)), L.timber);
    }
  });
}

/** Classical Stoa, Fountain House & Palaistra interior: interior colonnade, stone benches or spring draw-basin. */
export function stoaFixtures(frame: PlaceFrame, basin = false): FloorFixtures[] {
  const L = ATHENS_LOOK;
  return buildFloor(frame, (m, spanX, spanZ, labels) => {
    if (basin) {
      m.box(0, 0, 0, spanX * 0.48, m2u(0.85), spanZ * 0.3, L.marbleShade);
      m.box(0, m2u(0.86), 0, spanX * 0.42, m2u(0.1), spanZ * 0.22, L.water);
      labels.push({ name: "Spring Basin", at: [0, m2u(1.5), 0] });
      return;
    }
    const cols = Math.max(3, Math.min(7, Math.floor(spanX / m2u(4.5))));
    for (let i = 0; i < cols; i++) {
      const px = -spanX * 0.34 + (i * spanX * 0.68) / Math.max(1, cols - 1);
      m.box(px, 0, 0, m2u(0.5), m2u(3.8), m2u(0.5), L.marble);
    }
    m.box(0, 0, spanZ * 0.24, spanX * 0.48, m2u(0.5), m2u(0.7), L.limestone);
  });
}
