// Pompeii AD 79 thermopolia, cauponae and tabernae interior builders (layout layer: zero three.js).
// Every fixture checks exact polygon containment (fitRoomRect) so zero vertices protrude past P-LOD room walls.
import type { MapBox as Rect } from "./city-map-buildings.ts";
import { clipRing, illuminated, ringArea, type CitySolids, type Point2 } from "../../../shared/layout/index.ts";
import type { HousePlan, HouseRoom } from "./ancient-house-plan.ts";
import { course, jar, shrine } from "./ancient-shop-kit.ts";
import { boxOf } from "./city-map-plane.ts";
import type { TabernaTrade } from "./pompeii-food-trade-data.ts";

const C = {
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

export interface RoomPlacement {
  readonly x: number;
  readonly z: number;
  readonly hw: number;
  readonly hd: number;
}

/** Finds an axis-aligned rectangle strictly inside `room.ring` (with trim clearance) and outside any `room.holes`. */
export function fitRoomRect(
  room: HouseRoom,
  hw: number,
  hd: number,
  xFracs: readonly number[] = [0.5, 0.25, 0.75, 0.1, 0.9],
  zFracs: readonly number[] = [0.2, 0.5, 0.8, 0.08, 0.92, 0.35, 0.65],
): RoomPlacement | undefined {
  const [l, r, n, f] = boxOf(room.ring);
  const pad = 0.035;
  const pw = hw + pad, pd = hd + pad;
  if (r - l < 2 * pw + 0.02 || f - n < 2 * pd + 0.02) return undefined;
  const wantArea = 4 * pw * pd;
  for (const j of zFracs) {
    for (const i of xFracs) {
      const x = l + pw + (r - l - 2 * pw) * i;
      const z = n + pd + (f - n - 2 * pd) * j;
      const bounds: Rect = [x - pw, x + pw, z - pd, z + pd];
      if (
        Math.abs(ringArea(clipRing(room.ring, bounds)) - wantArea) < 1e-4
        && !room.holes?.some((h) => ringArea(clipRing(h, bounds)) > 1e-4)
      ) {
        return { x, z, hw, hd };
      }
    }
  }
  return undefined;
}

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

/** Draws an AD 79 thermopolium or caupona sales room matching recorded counter shape and dolia count. */
export function drawThermopoliumRoom(m: CitySolids, plan: HousePlan, room: HouseRoom, detail: boolean): void {
  const counter = room.counter;
  if (!counter) return;
  const shape = counter.shape ?? (counter.straight ? "straight" : "L");
  const count = Math.max(1, counter.dolia);
  const block = (x: number, z: number, w: number, d: number, rich: boolean): void => {
    m.box(x, 0, z, w, 0.86, d, rich ? C.marbleAlt : C.red);
    m.box(x, 0.86, z, w + 0.03, 0.08, d + 0.03, C.marble);
  };

  let placedU = false;
  if (shape === "U") {
    // U-shaped counter (e.g. Thermopolium of Vetutius Placidus I.8.8-9 with 12 attested dolia).
    for (const s of [1, 0.86, 0.74, 0.62, 0.52]) {
      const hw = 1.95 * s, hd = 1.42 * s;
      const place = fitRoomRect(room, hw, hd, [0.5, 0.35, 0.65, 0.2, 0.8], [0.22, 0.35, 0.5, 0.65, 0.12]);
      if (!place) continue;
      placedU = true;
      const armT = 0.62 * s;
      const frontZ = place.z - hd + armT * 0.5;
      const sideLen = 2 * hd - armT;
      const sideZ = place.z + armT * 0.5;
      const leftX = place.x - hw + armT * 0.5;
      const rightX = place.x + hw - armT * 0.5;
      block(place.x, frontZ, 2 * hw, armT, true);
      block(leftX, sideZ, armT, sideLen, true);
      block(rightX, sideZ, armT, sideLen, true);
      if (!detail) return;
      drawMarbleFacade(m, place.x, frontZ - armT * 0.5, 2 * hw, true);
      // Place exact dolia count across front, left, and right arms (12 => 5 front + 4 left + 3 right).
      const nFront = Math.min(count, Math.max(2, Math.round(count * 0.42)));
      const rem = count - nFront;
      const nLeft = Math.ceil(rem / 2);
      const nRight = rem - nLeft;
      const doliumR = Math.min(0.18, armT * 0.34);
      for (let i = 0; i < nFront; i++) {
        const px = place.x - (hw - armT * 0.65) + (nFront > 1 ? ((2 * hw - armT * 1.3) * i) / (nFront - 1) : 0);
        drawDoliumMouth(m, px, 0.94, frontZ, doliumR);
      }
      for (let i = 0; i < nLeft; i++) {
        const pz = sideZ - sideLen * 0.38 + (nLeft > 1 ? (sideLen * 0.76 * i) / (nLeft - 1) : 0);
        drawDoliumMouth(m, leftX, 0.94, pz, doliumR);
      }
      for (let i = 0; i < nRight; i++) {
        const pz = sideZ - sideLen * 0.36 + (nRight > 1 ? (sideLen * 0.62 * i) / (nRight - 1) : 0);
        drawDoliumMouth(m, rightX, 0.94, pz, doliumR);
      }
      drawCounterHearth(m, rightX, place.z + hd - armT * 0.42, armT * 0.92, armT * 0.8, !!counter.boiler);
      drawSteppedShelf(m, leftX, place.z + hd - armT * 0.75, armT * 0.85);
      drawOilLamp(m, place.x - hw * 0.35, 0.94, frontZ);
      drawOilLamp(m, place.x + hw * 0.35, 0.94, frontZ);
      break;
    }
  }
  if (!placedU) {
    // L-shaped or straight counter scaled cleanly to fit any surveyed room polygon.
    let placed = false;
    const isStraight = shape === "straight";
    const wantW = Math.min(1.6, Math.max(0.85, 0.25 * count + 0.32));
    const wantD = isStraight ? 0.34 : Math.min(1.15, Math.max(0.76, 0.2 * count + 0.38));
    for (const s of [1, 0.84, 0.7, 0.56]) {
      const hw = wantW * s, hd = wantD * s;
      const place = fitRoomRect(room, hw, hd, [0.5, 0.3, 0.7, 0.15, 0.85], [0.18, 0.32, 0.5, 0.08, 0.75]);
      if (!place) continue;
      placed = true;
      const armT = Math.min(0.56, Math.max(0.38, 0.56 * s));
      const frontZ = isStraight ? place.z : place.z - hd + armT * 0.5;
      const rich = !!counter.boiler || count >= 4;
      block(place.x, frontZ, 2 * hw, armT, rich);
      const retX = place.x + hw - armT * 0.5;
      const retLen = Math.max(0.45, 2 * hd - armT);
      const retZ = place.z + armT * 0.5;
      if (!isStraight) block(retX, retZ, armT, retLen, rich);
      if (!detail) return;
      drawMarbleFacade(m, place.x, frontZ - armT * 0.5, 2 * hw, rich);
      const nFront = isStraight ? count : Math.max(1, Math.min(count - 1, Math.ceil(count * 0.6)));
      const nRet = count - nFront;
      const doliumR = Math.min(0.17, armT * 0.34, (2 * hw) / (Math.max(1, nFront) * 2.5));
      for (let i = 0; i < nFront; i++) {
        const span = Math.max(0.1, 2 * hw - (isStraight ? 0.42 : armT + 0.26));
        const startX = place.x - hw + 0.24;
        const px = nFront > 1 ? startX + (span * i) / (nFront - 1) : place.x - (isStraight ? 0 : armT * 0.25);
        drawDoliumMouth(m, px, 0.94, frontZ, doliumR);
      }
      for (let i = 0; i < nRet; i++) {
        const pz = retZ - retLen * 0.32 + (nRet > 1 ? (retLen * 0.64 * i) / (nRet - 1) : 0);
        drawDoliumMouth(m, retX, 0.94, pz, doliumR);
      }
      if (!isStraight && retLen >= 0.72) {
        if (counter.boiler) drawCounterHearth(m, retX, place.z + hd - armT * 0.32, armT * 0.9, Math.min(0.5, armT * 0.85), true);
        else drawSteppedShelf(m, retX, place.z + hd - 0.48, armT * 0.84);
      }
      drawOilLamp(m, place.x - hw * 0.45, 0.94, frontZ);
      break;
    }
    if (!placed) {
      // Narrow alley bar fallback: single side run keeping center aisle clear.
      for (const s of [1, 0.8, 0.62]) {
        const place = fitRoomRect(room, 0.26 * s, 0.72 * s, [0.92, 0.08, 0.5], [0.4, 0.6, 0.25]);
        if (!place) continue;
        block(place.x, place.z, 0.46 * s, 1.38 * s, false);
        if (!detail) return;
        const r = Math.min(0.15, (1.28 * s) / (count * 2.4));
        for (let i = 0; i < count; i++) {
          const pz = place.z + 1.15 * s * ((i + 0.5) / count - 0.5);
          drawDoliumMouth(m, place.x, 0.94, pz, r);
        }
        drawOilLamp(m, place.x, 0.94, place.z - 0.52 * s);
        break;
      }
    }
  }
  if (!detail) return;
  // Painted rear-wall lararium aedicula shrine (attested in Placidus, Asellina, and Pompeian bars).
  if (counter.lararium) {
    const sh = fitRoomRect(room, 0.56, 0.28, [0.5, 0.35, 0.65, 0.2, 0.8], [0.94, 0.86, 0.78]);
    if (sh) {
      m.box(sh.x, 0, sh.z, 1.04, 1.02, 0.46, C.stone);
      m.box(sh.x, 0.14, sh.z - 0.23, 0.86, 0.72, 0.02, plan.id === "r1-i8-p9" ? C.crimson : C.red);
      shrine(m, sh.x, 1.02, sh.z, 0.98);
    }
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

/** Draws trade-specific AD 79 taberna fittings (wine, fish, pottery, bread, cloth, provisions) + optional pergula stair. */
export function drawTabernaRoom(m: CitySolids, room: HouseRoom, trade: TabernaTrade, wallCap?: number): void {
  const area = Math.abs(ringArea(room.ring));
  const [l, r, n, f] = boxOf(room.ring);
  const rw = r - l, rd = f - n;

  // 1. Primary trade counter, scaled cleanly so even narrow 1.2 m Pompeian tabernae are furnished.
  for (const s of [1, 0.8, 0.64, 0.5]) {
    const p = fitRoomRect(room, 0.94 * s, 0.36 * s, [0.5, 0.35, 0.65, 0.2, 0.8], [0.24, 0.38, 0.55, 0.14]);
    if (!p) continue;
    const cw = 1.76 * s, cd = 0.62 * s;
    if (trade === "fish") {
      // Excavated sloping marble fish/garum counter (cetarium) with drainage trough.
      m.box(p.x, 0, p.z, cw, 0.74, cd, C.stone);
      m.box(p.x, 0.74, p.z, cw + 0.06, 0.09, cd + 0.06, C.marble);
      m.box(p.x, 0.835, p.z + cd * 0.2, cw - 0.18, 0.025, 0.13 * s, C.water);
      jar(m, p.x - cw * 0.35, 0.83, p.z - cd * 0.12, 0.095 * s, C.clay);
    } else {
      m.box(p.x, 0, p.z, cw, 0.76, cd, C.wood);
      m.box(p.x, 0.76, p.z, cw + 0.06, 0.07, cd + 0.06, C.oak);
      if (trade === "bread") {
        // Scored circular panis quadratus loaves along the bakery front counter.
        const loaves = Math.max(2, Math.round(cw / 0.44));
        for (let i = 0; i < loaves; i++) {
          const lx = p.x - cw * 0.34 + (loaves > 1 ? (cw * 0.68 * i) / (loaves - 1) : 0);
          course(m, lx, 0.83, p.z, 0.13 * s, 0.11 * s, 0.07, C.brick, 8);
        }
      } else if (trade === "wine") {
        jar(m, p.x - cw * 0.3, 0.83, p.z, 0.1 * s, C.clay);
        jar(m, p.x + cw * 0.26, 0.83, p.z, 0.085 * s, C.gold);
      } else if (trade === "cloth") {
        m.box(p.x - cw * 0.22, 0.83, p.z, 0.46 * s, 0.14, 0.34 * s, C.crimson);
        m.box(p.x + cw * 0.22, 0.83, p.z, 0.42 * s, 0.12, 0.32 * s, C.ochre);
      } else if (trade === "pottery") {
        for (const dx of [-0.32, 0, 0.32]) jar(m, p.x + dx * cw, 0.83, p.z, 0.085 * s, C.clay);
      } else {
        jar(m, p.x + cw * 0.3, 0.83, p.z, 0.11 * s, C.clay);
        m.box(p.x - cw * 0.24, 0.83, p.z, 0.44 * s, 0.14, 0.34 * s, C.linen);
      }
    }
    drawOilLamp(m, p.x - cw * 0.05, 0.83, p.z - cd * 0.22);
    break;
  }

  // 2. Wall-mounted timber pegmata shelving or wine amphora rack along the rear wall.
  for (const s of [1, 0.72]) {
    const rack = fitRoomRect(room, 0.9 * s, 0.26 * s, [0.5, 0.3, 0.7], [0.92, 0.82, 0.72]);
    if (!rack) continue;
    const sw = 1.68 * s;
    for (const sx of [-sw * 0.44, sw * 0.44]) m.box(rack.x + sx, 0, rack.z, 0.09, 1.55, 0.32 * s, C.timber);
    if (trade === "wine") {
      // Tiered wooden wine amphora rack holding Campanian Dressel 2-4 amphorae.
      for (const sy of [0.35, 0.92]) {
        m.box(rack.x, sy, rack.z, sw, 0.07, 0.36 * s, C.wood);
        for (let i = 0; i < 4; i++) {
          const ax = rack.x - sw * 0.36 + (sw * 0.72 * i) / 3;
          jar(m, ax, sy + 0.07, rack.z, 0.11 * s, i % 2 ? C.clay : C.brick);
        }
      }
    } else {
      for (const sy of [0.68, 1.18, 1.52]) {
        m.box(rack.x, sy, rack.z, sw, 0.06, 0.34 * s, C.wood);
        for (let i = 0; i < 3; i++) {
          const ix = rack.x - sw * 0.34 + (sw * 0.68 * i) / 2;
          if (trade === "cloth") m.box(ix, sy + 0.06, rack.z, 0.36 * s, 0.16, 0.26 * s, i === 1 ? C.linen : C.ochre);
          else jar(m, ix, sy + 0.06, rack.z, 0.095 * s, i % 2 ? C.clay : C.gold);
        }
      }
    }
    break;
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
