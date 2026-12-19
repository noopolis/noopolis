// Pompeii AD 79 thermopolia, cauponae and tabernae interior builders (layout layer: zero three.js).
// Every fixture checks exact polygon containment (fitRoomRect) so zero vertices protrude past P-LOD room walls.
import { illuminated, type CitySolids, type Point2 } from "../../../shared/layout/index.ts";
import type { HousePlan, HouseRoom } from "./ancient-house-plan.ts";
import { course, jar, shrine } from "./ancient-shop-kit.ts";
import { POMPEII_THERMOPOLIA_SPECS } from "./pompeii-food-trade-data.ts";
import { fitArms, fitRoomRect, reportFit, type FitArm, type FitReport } from "./pompeii-food-trade-fit.ts";

export const C = {
  red: "#b44129",
  redDark: "#812d23",
  marble: "#f4e3bf",
  marbleAlt: "#ddd4ba",
  marbleVein: "#b29479",
  marbleWarm: "#ac6d4c",
  marbleSlate: "#755e59",
  clay: "#b7653d",
  clayRim: "#e9ad74",
  clayDark: "#3e261c",
  wood: "#885034",
  timber: "#73432d",
  oak: "#b58555",
  gold: "#ebb86b",
  bronze: "#ae722f",
  tuff: "#aa8f73",
  stone: "#c9b191",
  basalt: "#716862",
  water: "#528987",
  linen: "#eee1c6",
  ochre: "#e2b474",
  crimson: "#9e3824",
  brick: "#ba6947",
} as const;

/** Small Roman bronze oil lamp (lucerna) with warm illuminated flame for night interiors. */
export function drawOilLamp(m: CitySolids, x: number, y: number, z: number): void {
  course(m, x, y, z, 0.08, 0.1, 0.05, C.bronze, 8);
  m.box(x, y + 0.05, z, 0.05, 0.09, 0.05, illuminated("#ffbf5a"));
}

/** Inset terracotta dolium rim and dark interior mouth sitting flush in a counter top. */
function drawDoliumMouth(m: CitySolids, x: number, y: number, z: number, r = 0.175): void {
  course(m, x, y, z, r, r * 0.92, 0.04, C.clay, 10);
  course(m, x, y + 0.04, z, r * 0.92, r * 0.72, 0.004, C.clayRim, 10);
  m.oval(x, y + 0.036, z, r * 0.72, r * 0.72, C.clayDark, 10);
}

/** Masonry boiling hearth / stove with glowing charcoal embers and bronze vessel (boiler). */
function drawCounterHearth(m: CitySolids, x: number, z: number, w: number, d: number, boiler: boolean): void {
  m.box(x, 0, z, w, 0.78, d, C.brick);
  m.box(x, 0.78, z, w + 0.03, 0.07, d + 0.03, C.tuff);
  m.oval(x, 0.86, z, Math.min(w, d) * 0.28, Math.min(w, d) * 0.28, illuminated("#f08a38"), 8);
  if (boiler) {
    course(m, x, 0.86, z, 0.17, 0.14, 0.24, C.bronze, 10);
    m.oval(x, 1.1, z, 0.13, 0.13, C.clayDark, 8);
  }
}

/** Polychrome marble crustae slabs decorating the street-facing front of a Pompeian thermopolium counter. */
function drawMarbleFacade(m: CitySolids, x: number, zFront: number, runW: number, rich: boolean): void {
  const panels = Math.max(2, Math.min(7, Math.floor(runW / 0.56)));
  const step = runW / panels;
  const tones = [C.marbleVein, C.marbleSlate, C.marbleWarm, C.marbleAlt];
  for (let i = 0; i < panels; i++) {
    const px = x - runW * 0.5 + step * (i + 0.5);
    m.box(px, 0.13, zFront - 0.012, step - 0.07, 0.58, 0.018, rich ? tones[i % tones.length]! : C.redDark);
  }
  for (const y of [0.09, 0.76]) m.box(x, y, zFront - 0.015, runW - 0.04, 0.035, 0.014, rich ? C.marble : C.gold);
}

/** Stepped marble display rack at the inner end of a thermopolium counter. */
function drawSteppedShelf(m: CitySolids, x: number, z: number, w: number): void {
  for (let i = 0; i < 3; i++) {
    const y = 0.94 + i * 0.18;
    const dz = i * 0.18;
    m.box(x, 0.92, z + dz, w, y - 0.76, 0.18, C.red);
    m.box(x, y + 0.16, z + dz, w + 0.03, 0.04, 0.2, C.marble);
    jar(m, x - w * 0.22, y + 0.2, z + dz, 0.075, i % 2 ? C.clay : C.gold);
  }
}

/** Rim, marble facade and trim stand this far outside the counter body. */
const COUNTER_SKIN = 0.05;
const COUNTER_SCALES = [1, 0.92, 0.84, 0.76, 0.68, 0.6, 0.52, 0.44] as const;

interface CounterGeometry {
  readonly w: number;
  readonly d: number;
  readonly armT: number;
  readonly arms: readonly FitArm[];
}

/** U counter (Placidus, I.8.8-9): front run with two returns. Sizes scale together; arms are tested one by one. */
function uCounter(s: number): CounterGeometry {
  const w = 3.9 * s, d = 2.84 * s, armT = 0.62 * s;
  return { w, d, armT, arms: [
    { dx: 0, dz: 0, w, d: armT },
    { dx: 0, dz: armT, w: armT, d: d - armT },
    { dx: w - armT, dz: armT, w: armT, d: d - armT },
  ] };
}

/** L counter (front run plus one return) or straight run, sized from the recorded dolia count. */
function lCounter(count: number, straight: boolean, s: number): CounterGeometry {
  const w = 2 * Math.min(1.6, Math.max(0.85, 0.25 * count + 0.32)) * s;
  const armT = Math.min(0.56, Math.max(0.38, 0.56 * s));
  if (straight) return { w, d: armT, armT, arms: [{ dx: 0, dz: 0, w, d: armT }] };
  const d = 2 * Math.min(1.15, Math.max(0.76, 0.2 * count + 0.38)) * s;
  return { w, d, armT, arms: [{ dx: 0, dz: 0, w, d: armT }, { dx: w - armT, dz: armT, w: armT, d: Math.max(0.45, d - armT) }] };
}

/** Draws an AD 79 thermopolium or caupona sales room matching recorded counter shape and dolia count. */
export function drawThermopoliumRoom(m: CitySolids, plan: HousePlan, room: HouseRoom, detail: boolean, report?: FitReport): void {
  const counter = room.counter;
  if (!counter) return;
  const shape = counter.shape ?? (counter.straight ? "straight" : "L");
  const count = Math.max(1, counter.dolia);
  const attested = POMPEII_THERMOPOLIA_SPECS[plan.id]?.attested ?? false;
  const block = (x: number, z: number, w: number, d: number, rich: boolean): void => {
    m.box(x, 0, z, w, 0.86, d, rich ? C.marbleAlt : C.red);
    m.box(x, 0.86, z, w + 0.03, 0.08, d + 0.03, C.marble);
  };
  const fitGeometry = (make: (s: number) => CounterGeometry, xs: readonly number[], zs: readonly number[]) => {
    for (const s of COUNTER_SCALES) {
      const g = make(s);
      const hit = fitArms(room, g.w, g.d, g.arms, xs, zs, COUNTER_SKIN);
      if (hit) return { g, s, x0: hit.x0, z0: hit.z0 };
    }
    return undefined;
  };

  let drawn = 0;
  let kept = false;
  let scale = 1;
  const u = shape === "U" ? fitGeometry(uCounter, [0.5, 0.35, 0.65, 0.2, 0.8], [0.22, 0.35, 0.5, 0.65, 0.12]) : undefined;
  if (u) {
    // U-shaped counter (Thermopolium of Vetutius Placidus I.8.8-9, 12 recorded dolia).
    const { g, x0, z0 } = u;
    const cx = x0 + g.w / 2, hw = g.w / 2, armT = g.armT;
    const frontZ = z0 + armT * 0.5, sideLen = g.d - armT, sideZ = z0 + armT + sideLen / 2;
    const leftX = x0 + armT * 0.5, rightX = x0 + g.w - armT * 0.5;
    kept = true;
    scale = u.s;
    block(cx, frontZ, g.w, armT, true);
    block(leftX, sideZ, armT, sideLen, true);
    block(rightX, sideZ, armT, sideLen, true);
    if (detail) {
      drawMarbleFacade(m, cx, frontZ - armT * 0.5, g.w, true);
      // The recorded count is split across the front run and both returns (12 => 5 front + 4 left + 3 right).
      const nFront = Math.min(count, Math.max(2, Math.round(count * 0.42)));
      const nLeft = Math.ceil((count - nFront) / 2), nRight = count - nFront - nLeft;
      const r = Math.min(0.18, armT * 0.34);
      for (let i = 0; i < nFront; i++, drawn++) {
        drawDoliumMouth(m, cx - (hw - armT * 0.65) + (nFront > 1 ? ((g.w - armT * 1.3) * i) / (nFront - 1) : 0), 0.94, frontZ, r);
      }
      for (let i = 0; i < nLeft; i++, drawn++) {
        drawDoliumMouth(m, leftX, 0.94, sideZ - sideLen * 0.38 + (nLeft > 1 ? (sideLen * 0.76 * i) / (nLeft - 1) : 0), r);
      }
      for (let i = 0; i < nRight; i++, drawn++) {
        drawDoliumMouth(m, rightX, 0.94, sideZ - sideLen * 0.36 + (nRight > 1 ? (sideLen * 0.62 * i) / (nRight - 1) : 0), r);
      }
      drawCounterHearth(m, rightX, z0 + g.d - armT * 0.42, armT * 0.92, armT * 0.8, !!counter.boiler);
      drawSteppedShelf(m, leftX, z0 + g.d - armT * 0.75, armT * 0.85);
      drawOilLamp(m, cx - hw * 0.35, 0.94, frontZ);
      drawOilLamp(m, cx + hw * 0.35, 0.94, frontZ);
    }
  } else {
    const isStraight = shape === "straight";
    const l = fitGeometry((s) => lCounter(count, isStraight, s), [0.5, 0.3, 0.7, 0.15, 0.85], [0.18, 0.32, 0.5, 0.08, 0.75]);
    if (l) {
      const { g, x0, z0 } = l;
      const armT = g.armT, hw = g.w / 2;
      const cx = x0 + hw, frontZ = z0 + armT * 0.5, retX = x0 + g.w - armT * 0.5;
      const retLen = Math.max(0.45, g.d - armT), retZ = z0 + armT + retLen / 2;
      const rich = !!counter.boiler || count >= 4;
      kept = shape !== "U";
      scale = l.s;
      block(cx, frontZ, g.w, armT, rich);
      if (!isStraight) block(retX, retZ, armT, retLen, rich);
      if (detail) {
        drawMarbleFacade(m, cx, frontZ - armT * 0.5, g.w, rich);
        const nFront = isStraight ? count : Math.max(1, Math.min(count - 1, Math.ceil(count * 0.6)));
        const nRet = count - nFront;
        const r = Math.min(0.17, armT * 0.34, g.w / (Math.max(1, nFront) * 2.5));
        const span = Math.max(0.1, g.w - (isStraight ? 0.42 : armT + 0.26));
        for (let i = 0; i < nFront; i++, drawn++) {
          drawDoliumMouth(m, nFront > 1 ? x0 + 0.24 + (span * i) / (nFront - 1) : cx - (isStraight ? 0 : armT * 0.25), 0.94, frontZ, r);
        }
        for (let i = 0; i < nRet; i++, drawn++) {
          drawDoliumMouth(m, retX, 0.94, retZ - retLen * 0.32 + (nRet > 1 ? (retLen * 0.64 * i) / (nRet - 1) : 0), r);
        }
        if (!isStraight && retLen >= 0.72) {
          if (counter.boiler) drawCounterHearth(m, retX, z0 + g.d - armT * 0.32, armT * 0.9, Math.min(0.5, armT * 0.85), true);
          else drawSteppedShelf(m, retX, z0 + g.d - 0.48, armT * 0.84);
        }
        drawOilLamp(m, cx - hw * 0.45, 0.94, frontZ);
      }
    } else {
      // Room too small for the recorded shape at any scale: one side run keeps the recorded dolia, and the miss is reported.
      for (const s of [1, 0.8, 0.62]) {
        const place = fitRoomRect(room, 0.26 * s, 0.72 * s, [0.92, 0.08, 0.5], [0.4, 0.6, 0.25]);
        if (!place) continue;
        scale = s;
        block(place.x, place.z, 0.46 * s, 1.38 * s, false);
        if (detail) {
          const r = Math.min(0.15, (1.28 * s) / (count * 2.4));
          for (let i = 0; i < count; i++, drawn++) drawDoliumMouth(m, place.x, 0.94, place.z + 1.15 * s * ((i + 0.5) / count - 0.5), r);
          drawOilLamp(m, place.x, 0.94, place.z - 0.52 * s);
        }
        break;
      }
    }
  }
  reportFit(report, room, "counter", attested, 1, kept ? 1 : 0, scale);
  if (!detail) return;
  reportFit(report, room, "dolia", attested, count, drawn, scale);
  // Painted rear-wall lararium aedicula shrine (attested in Placidus, Asellina, and Pompeian bars).
  if (counter.lararium) {
    const sh = fitRoomRect(room, 0.56, 0.28, [0.5, 0.35, 0.65, 0.2, 0.8], [0.94, 0.86, 0.78]);
    if (sh) {
      m.box(sh.x, 0, sh.z, 1.04, 1.02, 0.46, C.stone);
      m.box(sh.x, 0.14, sh.z - 0.23, 0.86, 0.72, 0.02, plan.id === "r1-i8-p9" ? C.crimson : C.red);
      shrine(m, sh.x, 1.02, sh.z, 0.98);
    }
    reportFit(report, room, "lararium", false, 1, sh ? 1 : 0, 1);
  }
  // Storage amphorae tucked into rear corner.
  const amp = fitRoomRect(room, 0.24, 0.24, [0.12, 0.88, 0.25, 0.75], [0.85, 0.75, 0.92]);
  if (amp) jar(m, amp.x, 0, amp.z, 0.17, C.clay);
}

/** Back dining room for cauponae, thermopolia and hospitia: wooden mensa tables, benches, stools, wine jars & lamp. */
export function drawTavernDining(m: CitySolids, room: HouseRoom): boolean {
  let placed = false;
  const slots = [
    fitRoomRect(room, 0.86, 0.68, [0.28, 0.5, 0.72], [0.35, 0.65, 0.5]),
    fitRoomRect(room, 0.86, 0.68, [0.76, 0.24], [0.68, 0.32]),
  ];
  const used: Point2[] = [];
  for (const p of slots) {
    if (!p || used.some(([ux, uz]) => Math.hypot(ux - p.x, uz - p.z) < 1.55)) continue;
    used.push([p.x, p.z]);
    placed = true;
    m.box(p.x, 0, p.z, 1.32, 0.72, 0.64, C.wood);
    m.box(p.x, 0.72, p.z, 1.38, 0.06, 0.7, C.oak);
    for (const dz of [-0.48, 0.48]) m.box(p.x, 0, p.z + dz, 1.18, 0.42, 0.28, C.timber);
    jar(m, p.x + 0.38, 0.78, p.z, 0.09, C.clay);
    drawOilLamp(m, p.x - 0.36, 0.78, p.z);
  }
  if (!placed) {
    const small = fitRoomRect(room, 0.56, 0.48, [0.5, 0.3, 0.7], [0.5, 0.35, 0.65]);
    if (small) {
      placed = true;
      m.box(small.x, 0, small.z, 0.96, 0.72, 0.52, C.wood);
      m.box(small.x, 0.72, small.z, 1.02, 0.06, 0.58, C.oak);
      for (const sx of [-0.34, 0.34]) m.box(small.x + sx, 0, small.z + 0.38, 0.28, 0.42, 0.28, C.timber);
      drawOilLamp(m, small.x, 0.78, small.z);
    }
  }
  const amp = fitRoomRect(room, 0.22, 0.22, [0.1, 0.9], [0.15, 0.85]);
  if (amp) jar(m, amp.x, 0, amp.z, 0.16, C.clay);
  return placed;
}

