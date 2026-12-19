// AD 79 bath fittings for house-plot public and private balnea in Pompeii: Suburban Baths (VII.16.a,
// reconstructed with plain neutral plaster and zero erotic art), Sarno Baths (VIII.2.17-21), Republican
// Baths (VIII.5.36), and attested private domus balnea (Julia Felix, Menander, Cryptoporticus, Silver
// Wedding, Labyrinth). Emitted only at detail=true.
import {
  clipRing, earClip, illuminated, pointInRing, ringArea,
  type CitySolids, type Point2, type Point3,
} from "../../../shared/layout/index.ts";
import type { MapBox as Rect } from "./city-map-buildings.ts";
import { boxOf, insidePoint } from "./city-map-plane.ts";
import type { HouseRoom } from "./ancient-house-plan.ts";
import { course } from "./ancient-shop-kit.ts";
import type { CutawayLabelSpec } from "./pompeii-house-cutaway.ts";
import type { PompeiiHouse } from "./pompeii-house-plan.ts";
import type { PompeiiWorkSpec } from "./pompeii-work-registry.ts";

const coccio = "#b58670", brick = "#ba6947", brickDark = "#995641";
const stone = "#c9b191", marble = "#f4e3bf", bronze = "#ae722f";
const water = "#528987", waterWarm = "#689892", ember = illuminated("#eb8639");

export interface RoomSpot { x: number; z: number; s: number }

export function findRoomSpot(
  room: HouseRoom,
  hw: number,
  hd: number,
  scales: readonly number[] = [1, 0.82, 0.65, 0.5, 0.36],
): RoomSpot | undefined {
  const [l, r, n, f] = boxOf(room.ring);
  for (const s of scales) {
    const w = hw * s, d = hd * s;
    if (r - l < 2 * w || f - n < 2 * d) continue;
    for (const i of [0.5, 0.28, 0.72, 0.14, 0.86, 0.04, 0.96]) {
      for (const j of [0.5, 0.28, 0.72, 0.14, 0.86, 0.04, 0.96]) {
        const x = l + w + (r - l - 2 * w) * i;
        const z = n + d + (f - n - 2 * d) * j;
        const bounds: Rect = [x - w, x + w, z - d, z + d];
        if (Math.abs(ringArea(clipRing(room.ring, bounds)) - 4 * w * d) < 0.002
          && !room.holes?.some((h) => ringArea(clipRing(h, bounds)) > 0.001)) {
          return { x, z, s };
        }
      }
    }
  }
  const [ix, iz] = insidePoint(room.ring);
  return pointInRing([ix, iz], room.ring) ? { x: ix, z: iz, s: 0.3 } : undefined;
}

export function paveRoom(m: CitySolids, room: HouseRoom, y: number, color: string): void {
  for (const tri of earClip(room.ring)) {
    m.face(tri.map(([x, z]): Point3 => [x, y, z]), color, 0.95);
  }
}

export function drawHousePlotBath(m: CitySolids, plan: PompeiiHouse, spec: PompeiiWorkSpec): void {
  m.tag(plan.id + "/work/" + spec.kind);
  if (spec.kind === "suburban-baths") {
    // [reconstructed] Suburban Baths outside Porta Marina (r7-i16-pa): full AD 79 suite, neutral plaster only.
    const front = plan.rooms[0];
    const back = plan.rooms[1] ?? front;
    if (front) {
      paveRoom(m, front, 0.018, "#e5cfac");
      const sp = findRoomSpot(front, 8.5, 6.2, [1, 0.8, 0.65, 0.5]);
      if (sp) {
        const { x, z, s } = sp;
        // Apodyterium (plain neutral plaster locker shelves & marble benches; zero erotic panels).
        m.box(x - 5.4 * s, 0.02, z - 2.6 * s, 4.4 * s, 0.46, 0.54 * s, marble);
        m.box(x - 5.4 * s, 1.15, z - 2.9 * s, 4.4 * s, 0.52, 0.32 * s, stone);
        // Frigidarium cold plunge pool.
        course(m, x - 1.2 * s, 0.02, z - 2.2 * s, 2.2 * s, 2.2 * s, 0.52, marble, 16);
        m.oval(x - 1.2 * s, 0.55, z - 2.2 * s, 1.85 * s, 1.85 * s, water, 16);
        // Tepidarium with stone benches & bronze brazier.
        m.box(x + 3.2 * s, 0.02, z - 2.4 * s, 3.8 * s, 0.46, 0.52 * s, stone);
        m.box(x + 3.2 * s, 0.02, z - 1.2 * s, 0.85 * s, 0.58, 1.45 * s, bronze);
        m.oval(x + 3.2 * s, 0.62, z - 1.2 * s, 0.3 * s, 0.52 * s, ember, 10);
        // Caldarium with hot alveus tub & circular marble labrum.
        m.box(x + 3.6 * s, 0.02, z + 2.8 * s, 4.2 * s, 0.64, 2.4 * s, marble);
        m.box(x + 3.6 * s, 0.62, z + 2.8 * s, 3.6 * s, 0.06, 1.85 * s, waterWarm);
        course(m, x + 0.6 * s, 0.02, z + 2.8 * s, 0.45 * s, 0.72 * s, 0.85, marble, 14);
        m.oval(x + 0.6 * s, 0.88, z + 2.8 * s, 0.58 * s, 0.58 * s, water, 14);
        // Heated natatio swimming pool (characteristic feature of Pompeii's Suburban Baths).
        m.box(x - 4.2 * s, 0.02, z + 2.5 * s, 5.4 * s, 0.52, 3.4 * s, marble);
        m.box(x - 4.2 * s, 0.50, z + 2.5 * s, 4.6 * s, 0.06, 2.6 * s, waterWarm);
      }
    }
    if (back) {
      paveRoom(m, back, 0.018, coccio);
      const ps = findRoomSpot(back, 3.2, 2.2, [1, 0.8, 0.6]);
      if (ps) {
        m.box(ps.x - 1.2 * ps.s, 0.02, ps.z, 2.4 * ps.s, 1.05, 1.6 * ps.s, brick);
        course(m, ps.x - 1.6 * ps.s, 1.07, ps.z, 0.44 * ps.s, 0.44 * ps.s, 0.85, bronze, 10);
        course(m, ps.x - 0.7 * ps.s, 1.07, ps.z, 0.44 * ps.s, 0.44 * ps.s, 0.85, bronze, 10);
        for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
          m.box(ps.x + (0.8 + i * 0.75) * ps.s, 0.02, ps.z + (j - 0.5) * 0.85 * ps.s, 0.26 * ps.s, 0.55, 0.26 * ps.s, brickDark);
        }
      }
    }
    return;
  }

  // Sarno Baths, Republican Baths, and attested private domus balnea: place compact suite strictly in workRooms.
  const targets = (spec.workRooms ?? []).map((id) => plan.rooms.find((r) => r.id === id)).filter((r): r is HouseRoom => !!r);
  targets.forEach((rm, idx) => {
    paveRoom(m, rm, 0.018, idx === 0 ? marble : coccio);
    const sp = findRoomSpot(rm, 1.35, 1.15);
    if (!sp) return;
    if (idx % 4 === 0) {
      m.box(sp.x, 0.02, sp.z - 0.35 * sp.s, 2.1 * sp.s, 0.58, 1.15 * sp.s, marble);
      m.box(sp.x, 0.56, sp.z - 0.35 * sp.s, 1.7 * sp.s, 0.05, 0.82 * sp.s, waterWarm);
      course(m, sp.x, 0.02, sp.z + 0.62 * sp.s, 0.32 * sp.s, 0.46 * sp.s, 0.78, marble, 12);
      m.oval(sp.x, 0.81, sp.z + 0.62 * sp.s, 0.38 * sp.s, 0.38 * sp.s, water, 12);
    } else if (idx % 4 === 1) {
      course(m, sp.x - 0.25 * sp.s, 0.02, sp.z, 0.85 * sp.s, 0.85 * sp.s, 0.48, marble, 14);
      m.oval(sp.x - 0.25 * sp.s, 0.51, sp.z, 0.68 * sp.s, 0.68 * sp.s, water, 14);
      m.box(sp.x + 0.85 * sp.s, 0.02, sp.z, 0.46 * sp.s, 0.44, 1.4 * sp.s, stone);
    } else if (idx % 4 === 2) {
      m.box(sp.x, 0.02, sp.z - 0.55 * sp.s, 1.85 * sp.s, 0.44, 0.46 * sp.s, stone);
      m.box(sp.x, 0.02, sp.z + 0.35 * sp.s, 0.58 * sp.s, 0.56, 0.92 * sp.s, bronze);
      m.oval(sp.x, 0.6, sp.z + 0.35 * sp.s, 0.2 * sp.s, 0.32 * sp.s, ember, 8);
    } else {
      m.box(sp.x - 0.35 * sp.s, 0.02, sp.z, 1.1 * sp.s, 0.86, 0.95 * sp.s, brick);
      course(m, sp.x - 0.35 * sp.s, 0.88, sp.z, 0.36 * sp.s, 0.36 * sp.s, 0.68, bronze, 10);
      m.box(sp.x + 0.65 * sp.s, 0.02, sp.z, 0.26 * sp.s, 0.52, 0.26 * sp.s, brickDark);
    }
  });
}

export function housePlotBathLabels(plan: PompeiiHouse, spec: PompeiiWorkSpec): CutawayLabelSpec[] | undefined {
  const at = (r: HouseRoom): Point2 => insidePoint(r.ring);
  if (spec.kind === "suburban-baths") {
    const front = plan.rooms[0], back = plan.rooms[1];
    const out: CutawayLabelSpec[] = [];
    if (front) {
      const [l, r, n, f] = boxOf(front.ring);
      const cx = (l + r) * 0.5, cz = (n + f) * 0.5;
      out.push(
        { name: "Apodyterium (Reconstructed)", local: [cx - 4.5, cz - 2.4] },
        { name: "Frigidarium (Reconstructed)", local: [cx - 1.0, cz - 2.0] },
        { name: "Caldarium & Labrum (Reconstructed)", local: [cx + 3.2, cz + 2.4] },
        { name: "Heated Natatio (Reconstructed)", local: [cx - 3.8, cz + 2.4] },
      );
    }
    if (back) out.push({ name: "Praefurnium & Hypocaust (Reconstructed)", local: at(back) });
    return out;
  }
  const r0 = spec.workRooms?.[0] ? plan.rooms.find((r) => r.id === spec.workRooms![0]) : undefined;
  const r1 = spec.workRooms?.[1] ? plan.rooms.find((r) => r.id === spec.workRooms![1]) : undefined;
  const out: CutawayLabelSpec[] = [];
  if (r0) {
    out.push({
      name: spec.kind === "sarno-baths" ? "Sarno Caldarium & Labrum"
        : spec.kind === "republican-baths" ? "Republican Caldarium" : "Private Caldarium",
      local: at(r0),
    });
  }
  if (r1) {
    out.push({
      name: spec.kind === "sarno-baths" ? "Sarno Frigidarium"
        : spec.kind === "republican-baths" ? "Republican Frigidarium" : "Private Balneum",
      local: at(r1),
    });
  }
  return out.length ? out : undefined;
}
