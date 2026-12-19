// Pompeii AD 79 taberna and back-store interior builders (layout layer: zero three.js).
// A taberna front room holds a trade counter and a wall rack; both are fitted whole inside the P-LOD room polygon,
// turned a quarter turn in narrow rooms, scaled down only as a last resort and always reported through `report`.
import { ringArea, type CitySolids } from "../../../shared/layout/index.ts";
import type { HouseRoom } from "./ancient-house-plan.ts";
import { course, jar } from "./ancient-shop-kit.ts";
import { boxOf } from "./city-map-plane.ts";
import type { TabernaTrade } from "./pompeii-food-trade-data.ts";
import { C, drawOilLamp } from "./pompeii-food-trade-kit.ts";
import { fitRoomRect, reportFit, type FitReport, type RoomPlacement } from "./pompeii-food-trade-fit.ts";

const SCALES = [1, 0.8, 0.64, 0.5, 0.42] as const;

interface Turned { readonly p: RoomPlacement; readonly rot: boolean; readonly s: number }

/** Fits a `len` x `wid` fixture (half-sizes) at the largest scale, upright first and then turned a quarter turn. */
function fitTurned(
  room: HouseRoom, len: number, wid: number, uFr: readonly number[], vFr: readonly number[], scales: readonly number[],
): Turned | undefined {
  for (const s of scales) {
    const upright = fitRoomRect(room, len * s, wid * s, uFr, vFr);
    if (upright) return { p: upright, rot: false, s };
    const turned = fitRoomRect(room, wid * s, len * s, vFr, uFr);
    if (turned) return { p: turned, rot: true, s };
  }
  return undefined;
}

/** Local frame of a turned fixture: `u` runs along its length, `v` across it. */
function frameOf(m: CitySolids, t: Turned): {
  box(u: number, y: number, v: number, w: number, h: number, d: number, paint: string): void;
  at(u: number, v: number): [number, number];
} {
  const at = (u: number, v: number): [number, number] => (t.rot ? [t.p.x + v, t.p.z + u] : [t.p.x + u, t.p.z + v]);
  return {
    at,
    box: (u, y, v, w, h, d, paint) => {
      const [x, z] = at(u, v);
      m.box(x, y, z, t.rot ? d : w, h, t.rot ? w : d, paint);
    },
  };
}

/** Draws trade-specific AD 79 taberna fittings (wine, fish, pottery, bread, cloth, provisions) + optional pergula stair. */
export function drawTabernaRoom(m: CitySolids, room: HouseRoom, trade: TabernaTrade, wallCap?: number, report?: FitReport): void {
  const area = Math.abs(ringArea(room.ring));
  const [l, r, n, f] = boxOf(room.ring);
  const rw = r - l, rd = f - n;

  // 1. Primary trade counter.
  const ct = fitTurned(room, 0.94, 0.36, [0.5, 0.35, 0.65, 0.2, 0.8], [0.24, 0.38, 0.55, 0.14], SCALES);
  reportFit(report, room, "counter-taberna", false, 1, ct ? 1 : 0, ct?.s ?? 1);
  if (ct) {
    const { s } = ct, fr = frameOf(m, ct), cw = 1.76 * s, cd = 0.62 * s;
    const jarAt = (u: number, v: number, y: number, rad: number, paint: string): void => {
      const [x, z] = fr.at(u, v);
      jar(m, x, y, z, rad, paint);
    };
    if (trade === "fish") {
      // Excavated sloping marble fish/garum counter (cetarium) with drainage trough.
      fr.box(0, 0, 0, cw, 0.74, cd, C.stone);
      fr.box(0, 0.74, 0, cw + 0.06, 0.09, cd + 0.06, C.marble);
      fr.box(0, 0.835, cd * 0.2, cw - 0.18, 0.025, 0.13 * s, C.water);
      jarAt(-cw * 0.35, -cd * 0.12, 0.83, 0.095 * s, C.clay);
    } else {
      fr.box(0, 0, 0, cw, 0.76, cd, C.wood);
      fr.box(0, 0.76, 0, cw + 0.06, 0.07, cd + 0.06, C.oak);
      if (trade === "bread") {
        // Scored circular panis quadratus loaves along the bakery front counter.
        const loaves = Math.max(2, Math.round(cw / 0.44));
        for (let i = 0; i < loaves; i++) {
          const [lx, lz] = fr.at(-cw * 0.34 + (loaves > 1 ? (cw * 0.68 * i) / (loaves - 1) : 0), 0);
          course(m, lx, 0.83, lz, 0.13 * s, 0.11 * s, 0.07, C.brick, 8);
        }
      } else if (trade === "wine") {
        jarAt(-cw * 0.3, 0, 0.83, 0.1 * s, C.clay);
        jarAt(cw * 0.26, 0, 0.83, 0.085 * s, C.gold);
      } else if (trade === "cloth") {
        fr.box(-cw * 0.22, 0.83, 0, 0.46 * s, 0.14, 0.34 * s, C.crimson);
        fr.box(cw * 0.22, 0.83, 0, 0.42 * s, 0.12, 0.32 * s, C.ochre);
      } else if (trade === "pottery") {
        for (const du of [-0.32, 0, 0.32]) jarAt(du * cw, 0, 0.83, 0.085 * s, C.clay);
      } else {
        jarAt(cw * 0.3, 0, 0.83, 0.11 * s, C.clay);
        fr.box(-cw * 0.24, 0.83, 0, 0.44 * s, 0.14, 0.34 * s, C.linen);
      }
    }
    const [lx, lz] = fr.at(-cw * 0.05, -cd * 0.22);
    drawOilLamp(m, lx, 0.83, lz);
  }

  // 2. Wall-mounted timber pegmata shelving or wine amphora rack, turned along a side wall in narrow rooms.
  const rk = fitTurned(room, 0.9, 0.26, [0.5, 0.3, 0.7], [0.92, 0.82, 0.72], [1, 0.72, 0.55, 0.42]);
  reportFit(report, room, "rack", false, 1, rk ? 1 : 0, rk?.s ?? 1);
  if (rk) {
    const { s } = rk, fr = frameOf(m, rk), sw = 1.68 * s;
    for (const su of [-sw * 0.44, sw * 0.44]) fr.box(su, 0, 0, 0.09, 1.55, 0.32 * s, C.timber);
    const shelf = (y: number, count: number, spread: number, item: (u: number, i: number) => void): void => {
      fr.box(0, y, 0, sw, 0.07, 0.36 * s, C.wood);
      for (let i = 0; i < count; i++) item(-sw * spread / 2 + (sw * spread * i) / (count - 1), i);
    };
    if (trade === "wine") {
      // Tiered wooden wine amphora rack holding Campanian Dressel 2-4 amphorae.
      for (const sy of [0.35, 0.92]) {
        shelf(sy, 4, 0.72, (u, i) => {
          const [x, z] = fr.at(u, 0);
          jar(m, x, sy + 0.07, z, 0.11 * s, i % 2 ? C.clay : C.brick);
        });
      }
    } else {
      for (const sy of [0.68, 1.18, 1.52]) {
        shelf(sy, 3, 0.68, (u, i) => {
          if (trade === "cloth") fr.box(u, sy + 0.06, 0, 0.36 * s, 0.16, 0.26 * s, i === 1 ? C.linen : C.ochre);
          else {
            const [x, z] = fr.at(u, 0);
            jar(m, x, sy + 0.06, z, 0.095 * s, i % 2 ? C.clay : C.gold);
          }
        });
      }
    }
  }

  // 3. Mezzanine (pergula) wooden stair on masonry base where room size supports an upper loft.
  if (area >= 14 && Math.min(rw, rd) >= 3.2) {
    const st = fitRoomRect(room, 0.42, 1.05, [0.92, 0.08], [0.78, 0.62, 0.85]);
    if (st) {
      m.box(st.x, 0, st.z - 0.78, 0.74, 0.32, 0.44, C.tuff);
      const maxH = wallCap !== undefined ? Math.min(2.3, wallCap - 0.45) : 2.55;
      const steps = 7;
      for (let i = 0; i < steps; i++) {
        const y = 0.32 + ((maxH - 0.32) * i) / steps;
        const sz = st.z - 0.5 + i * 0.22;
        m.box(st.x, y, sz, 0.68, 0.09, 0.24, C.timber);
        for (const sx of [-0.29, 0.29]) m.box(st.x + sx, Math.max(0, y - 0.28), sz, 0.08, 0.32, 0.24, C.wood);
      }
    }
  }
}

/** Back storage room (apotheca / back shop): amphorae, timber storage racks, crates, and masonry hearth. */
export function drawBackStoreRoom(m: CitySolids, room: HouseRoom): void {
  const p = fitRoomRect(room, 0.62, 0.26, [0.5, 0.2, 0.8], [0.88, 0.75, 0.2]);
  if (p) {
    m.box(p.x, 0, p.z, 1.12, 0.56, 0.42, C.wood);
    m.box(p.x, 0.56, p.z, 1.14, 0.06, 0.44, C.oak);
    jar(m, p.x - 0.3, 0.62, p.z, 0.11, C.clay);
    jar(m, p.x + 0.28, 0.62, p.z, 0.1, C.brick);
  }
  const c1 = fitRoomRect(room, 0.24, 0.24, [0.14, 0.86], [0.2, 0.8]);
  if (c1) jar(m, c1.x, 0, c1.z, 0.18, C.clay);
  const c2 = fitRoomRect(room, 0.24, 0.24, [0.86, 0.14], [0.8, 0.2]);
  if (c2 && (!c1 || Math.hypot(c2.x - c1.x, c2.z - c1.z) > 0.6)) jar(m, c2.x, 0, c2.z, 0.16, C.brick);
}
