// AD 79 fittings for Pompeii house-plot fullonicae and recorded-trade workshops. Emitted ONLY at
// detail=true (eye-level 3D and cutaways; zero far-face overhead). Pure layout geometry in local house metres.
import { illuminated, pointInRing, ringArea, type CitySolids, type Point2 } from "../../../shared/layout/index.ts";
import type { MapBuilding } from "./city-map-data.ts";
import { insidePoint } from "./city-map-plane.ts";
import type { HouseRoom } from "./ancient-house-plan.ts";
import { course, jar } from "./ancient-shop-kit.ts";
import { drawHousePlotBath, findRoomSpot, housePlotBathLabels, paveRoom } from "./pompeii-house-bath-fittings.ts";
import type { PompeiiHouse } from "./pompeii-house-plan.ts";
import { pompeiiWorkSpec, type CutawayLabelSpec, type PompeiiTradeKind, type PompeiiWorkSpec } from "./pompeii-work-registry.ts";

const coccio = "#b58670", brick = "#ba6947", brickDark = "#995641", basalt = "#716862";
const stone = "#c9b191", marble = "#f4e3bf", ivory = "#eee1c6", tuff = "#928374";
const wood = "#774529", timber = "#73432d", clay = "#b7653d", dark = "#382723";
const water = "#528987", waterWarm = "#689892", bronze = "#ae722f", red = "#9e3824", ochre = "#e4b45c";
const lead = "#746756", ember = illuminated("#eb8639");

function drawRinsingVats(m: CitySolids, x: number, z: number, s: number, count: number): void {
  const bw = 1.15 * s, bd = 1.05 * s, gap = 0.14 * s;
  const total = count * bw + (count - 1) * gap;
  for (let i = 0; i < count; i++) {
    const vx = x - total * 0.5 + bw * 0.5 + i * (bw + gap);
    const h = (0.48 + i * 0.12) * Math.max(0.75, s);
    // [excavated] Stepped waterproof pink cocciopesto rinsing basins (lacus) in series (general technique, Mau 1899 ch. XLVIII, Fig. 225; no Mau entry for this fullery).
    m.box(vx, 0.02, z, bw, h, bd, coccio);
    m.box(vx, 0.02 + h - 0.04, z, bw - 0.22 * s, 0.05, bd - 0.22 * s, water);
    if (i + 1 < count) m.box(vx + bw * 0.5 + gap * 0.5, 0.02 + h * 0.72, z, gap + 0.08 * s, 0.08, 0.22 * s, stone);
  }
}

function drawTreadingStalls(m: CitySolids, x: number, z: number, s: number, count: number): void {
  const sw = 0.82 * s, sd = 0.78 * s, gap = 0.12 * s;
  const total = count * sw + (count - 1) * gap;
  // [excavated] Low masonry treading stalls (saltus fullonici) with sunken terracotta tubs.
  m.box(x, 0.02, z - sd * 0.45, total + 0.16 * s, 0.72 * Math.max(0.7, s), 0.14 * s, coccio);
  for (let i = 0; i < count; i++) {
    const sx = x - total * 0.5 + sw * 0.5 + i * (sw + gap);
    m.box(sx - sw * 0.48, 0.02, z, 0.12 * s, 0.68 * Math.max(0.7, s), sd, tuff);
    if (i === count - 1) m.box(sx + sw * 0.48, 0.02, z, 0.12 * s, 0.68 * Math.max(0.7, s), sd, tuff);
    course(m, sx, 0.02, z + 0.06 * s, 0.26 * s, 0.29 * s, 0.34 * Math.max(0.7, s), clay, 10);
    m.oval(sx, 0.02 + 0.35 * Math.max(0.7, s), z + 0.06 * s, 0.22 * s, 0.22 * s, waterWarm, 10);
  }
}

function drawScrewPress(m: CitySolids, x: number, z: number, s: number): void {
  // [reconstructed] Vertical wooden screw cloth press (pressorium) and folded woollen togas (a press with two upright screws is painted in Mau 1899 ch. XLVIII, Fig. 227; its placement here is reconstructed).
  const h = 1.65 * Math.max(0.75, s);
  for (const dx of [-0.46 * s, 0.46 * s]) m.box(x + dx, 0.02, z, 0.12 * s, h, 0.14 * s, timber);
  m.box(x, 0.02 + h - 0.14, z, 1.12 * s, 0.16, 0.22 * s, wood);
  course(m, x, 0.02 + h * 0.44, z, 0.08 * s, 0.08 * s, h * 0.5, timber, 8);
  m.box(x, 0.02, z, 0.84 * s, 0.52, 0.64 * s, wood);
  m.box(x, 0.54, z, 0.68 * s, 0.18, 0.48 * s, ivory);
  m.box(x + 0.95 * s, 0.02, z, 0.72 * s, 0.74, 0.52 * s, wood);
  m.box(x + 0.95 * s, 0.76, z, 0.54 * s, 0.14, 0.38 * s, ivory);
}

function drawDryingRacks(m: CitySolids, x: number, z: number, s: number, rows = 2): void {
  // [reconstructed] Timber drying poles (pergula racks) draped with woollen tunics and wicker bleaching cage.
  const span = 1.9 * s;
  for (let r = 0; r < rows; r++) {
    const rz = z + (r - (rows - 1) * 0.5) * 0.85 * s;
    for (const sx of [-1, 1] as const) m.box(x + sx * span * 0.48, 0.02, rz, 0.09 * s, 1.48, 0.09 * s, timber);
    m.box(x, 1.42, rz, span, 0.07, 0.07, wood);
    m.box(x - 0.26 * s, 0.74, rz, 0.58 * s, 0.68, 0.06, ivory);
    m.box(x + 0.34 * s, 0.78, rz, 0.48 * s, 0.64, 0.06, ochre);
  }
  course(m, x + span * 0.56, 0.02, z, 0.28 * s, 0.14 * s, 0.78, "#b58555", 8);
}

function drawFullonicaHouse(m: CitySolids, plan: PompeiiHouse, spec: PompeiiWorkSpec): void {
  const roomsByArea = [...plan.rooms].filter((r) => !r.upper).sort((a, b) => Math.abs(ringArea(b.ring)) - Math.abs(ringArea(a.ring)));
  const workRoom = (spec.workRooms?.map((id) => plan.rooms.find((r) => r.id === id)).find(Boolean)) ?? roomsByArea[0];
  const dryRoom = (spec.workRooms?.[1] ? plan.rooms.find((r) => r.id === spec.workRooms![1]) : undefined) ?? roomsByArea[1] ?? workRoom;
  const frontRoom = (spec.frontRooms?.map((id) => plan.rooms.find((r) => r.id === id)).find(Boolean))
    ?? plan.rooms.find((r) => r.use === "taberna") ?? roomsByArea.at(-1) ?? workRoom;

  if (workRoom) {
    m.tag(plan.id + "/work/fullonica-lacus");
    paveRoom(m, workRoom, 0.018, coccio);
    const vatSpot = findRoomSpot(workRoom, 1.85, 0.72);
    if (vatSpot) drawRinsingVats(m, vatSpot.x, vatSpot.z - 0.45 * vatSpot.s, vatSpot.s, 3);
    m.tag(plan.id + "/work/fullonica-saltus");
    const saltSpot = findRoomSpot(workRoom, 1.65, 0.55);
    if (saltSpot) {
      const sz = vatSpot && Math.abs(saltSpot.z - vatSpot.z) < 0.7 ? saltSpot.z + 0.85 * saltSpot.s : saltSpot.z;
      const clampedZ = pointInRing([saltSpot.x, sz], workRoom.ring) ? sz : saltSpot.z;
      drawTreadingStalls(m, saltSpot.x, clampedZ, saltSpot.s, plan.id === "r1-i6-p7" || plan.id === "r6-i8-p21" ? 5 : 3);
      jar(m, saltSpot.x - 1.2 * saltSpot.s, 0.02, clampedZ, 0.18 * saltSpot.s, clay);
    }
  }
  // Stephanus converted atrium (space e): raised cocciopesto washing vat rim around central impluvium.
  if (plan.id === "r1-i6-p7") {
    const atr = plan.rooms.find((r) => r.id === "e");
    if (atr) {
      m.tag(plan.id + "/work/fullonica-atrium-vat");
      paveRoom(m, atr, 0.018, coccio);
      const sp = findRoomSpot(atr, 1.35, 1.55);
      if (sp) {
        m.box(sp.x, 0.02, sp.z, 2.3 * sp.s, 0.62, 2.7 * sp.s, coccio);
        m.box(sp.x, 0.56, sp.z, 1.85 * sp.s, 0.09, 2.25 * sp.s, water);
      }
    }
  }
  if (frontRoom) {
    m.tag(plan.id + "/work/fullonica-press");
    const pSpot = findRoomSpot(frontRoom, 1.2, 0.55);
    if (pSpot) drawScrewPress(m, pSpot.x, pSpot.z, pSpot.s);
  }
  if (dryRoom) {
    m.tag(plan.id + "/work/fullonica-drying");
    const dSpot = findRoomSpot(dryRoom, 1.35, 0.85);
    if (dSpot) drawDryingRacks(m, dSpot.x, dSpot.z, dSpot.s, 2);
  }
}

function drawTradeFixtures(m: CitySolids, plan: PompeiiHouse, spec: PompeiiWorkSpec): void {
  // For mixed domus + workshop lots, furnish ONLY non-domestic rooms (or declared workRooms) so domus rooms stay intact.
  const domestic = new Set(["atrium", "tablinum", "triclinium", "peristyle", "garden", "cubiculum", "ala", "kitchen", "latrine"]);
  const roomsByArea = [...plan.rooms].filter((r) => !r.upper).sort((a, b) => Math.abs(ringArea(b.ring)) - Math.abs(ringArea(a.ring)));
  const explicit = (spec.workRooms ?? []).map((id) => plan.rooms.find((r) => r.id === id)).filter((r): r is HouseRoom => !!r);
  const nonDom = roomsByArea.filter((r) => !domestic.has(r.use));
  const primary = explicit[0] ?? nonDom[0] ?? roomsByArea[0];
  const secondary = explicit[1] ?? nonDom[1] ?? roomsByArea[1];
  if (!primary) return;

  const k = spec.kind;
  m.tag(plan.id + "/work/" + k);

  if (k === "tannery") {
    // [excavated] Conceria (I.5.2, Mau 1899 ch. XLVIII): circular sunken masonry tanning vats in cocciopesto court.
    paveRoom(m, primary, 0.018, coccio);
    const sp = findRoomSpot(primary, 3.8, 3.0);
    if (sp) {
      const cols = sp.s >= 0.75 ? 5 : 3, rows = sp.s >= 0.75 ? 3 : 2;
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const vx = sp.x + (c - (cols - 1) * 0.5) * 1.35 * sp.s;
        const vz = sp.z + (r - (rows - 1) * 0.5) * 1.45 * sp.s;
        course(m, vx, 0.02, vz, 0.48 * sp.s, 0.48 * sp.s, 0.42, coccio, 10);
        m.oval(vx, 0.45, vz, 0.36 * sp.s, 0.36 * sp.s, "#6a4c3c", 10);
      }
    }
    if (secondary) {
      const ds = findRoomSpot(secondary, 1.8, 1.0);
      if (ds) {
        for (const dx of [-0.9 * ds.s, 0.9 * ds.s]) m.box(ds.x + dx, 0.02, ds.z, 0.14 * ds.s, 1.25, 0.14 * ds.s, timber);
        m.box(ds.x, 1.2, ds.z, 2.0 * ds.s, 0.09, 0.09, wood);
        m.box(ds.x - 0.35 * ds.s, 0.55, ds.z, 0.65 * ds.s, 0.65, 0.08, "#9c6d48");
        m.box(ds.x + 0.38 * ds.s, 0.58, ds.z, 0.6 * ds.s, 0.6, 0.08, "#825434");
      }
    }
    return;
  }

  if (k === "dyer") {
    // [excavated] Officina tinctoria: cylindrical brick furnaces with inset lead dye cauldrons (plumbei cortinae).
    paveRoom(m, primary, 0.018, coccio);
    const sp = findRoomSpot(primary, 1.65, 0.85);
    if (sp) {
      const n = sp.s >= 0.7 ? 3 : 2;
      for (let i = 0; i < n; i++) {
        const fx = sp.x + (i - (n - 1) * 0.5) * 1.1 * sp.s;
        course(m, fx, 0.02, sp.z - 0.25 * sp.s, 0.44 * sp.s, 0.42 * sp.s, 0.78, brick, 10);
        m.oval(fx, 0.81, sp.z - 0.25 * sp.s, 0.32 * sp.s, 0.32 * sp.s, lead, 10);
        m.oval(fx, 0.82, sp.z - 0.25 * sp.s, 0.24 * sp.s, 0.24 * sp.s, i % 2 ? red : ochre, 10);
        m.box(fx, 0.04, sp.z + 0.18 * sp.s, 0.24 * sp.s, 0.26, 0.12 * sp.s, dark);
      }
    }
    const ds = findRoomSpot(secondary ?? primary, 1.25, 0.55);
    if (ds) {
      for (const sx of [-0.95 * ds.s, 0.95 * ds.s]) m.box(ds.x + sx, 0.02, ds.z, 0.09 * ds.s, 1.38, 0.09 * ds.s, timber);
      m.box(ds.x, 1.34, ds.z, 2.0 * ds.s, 0.07, 0.07, wood);
      m.box(ds.x - 0.32 * ds.s, 0.68, ds.z, 0.52 * ds.s, 0.62, 0.06, red);
      m.box(ds.x + 0.34 * ds.s, 0.68, ds.z, 0.52 * ds.s, 0.62, 0.06, ochre);
    }
    return;
  }

  if (k === "smith") {
    const sp = findRoomSpot(primary, 1.6, 1.05);
    if (sp) {
      m.box(sp.x - 0.85 * sp.s, 0.02, sp.z - 0.25 * sp.s, 1.18 * sp.s, 0.82, 0.92 * sp.s, brick);
      m.oval(sp.x - 0.85 * sp.s, 0.85, sp.z - 0.25 * sp.s, 0.34 * sp.s, 0.28 * sp.s, ember, 10);
      course(m, sp.x + 0.15 * sp.s, 0.02, sp.z + 0.2 * sp.s, 0.24 * sp.s, 0.22 * sp.s, 0.56, timber, 10);
      m.box(sp.x + 0.15 * sp.s, 0.58, sp.z + 0.2 * sp.s, 0.44 * sp.s, 0.22, 0.22 * sp.s, basalt);
      m.box(sp.x + 0.95 * sp.s, 0.02, sp.z - 0.15 * sp.s, 0.72 * sp.s, 0.54, 0.58 * sp.s, stone);
      m.box(sp.x + 0.95 * sp.s, 0.52, sp.z - 0.15 * sp.s, 0.54 * sp.s, 0.05, 0.42 * sp.s, water);
    }
    return;
  }

  if (k === "oil-press") {
    // [excavated] Officina olearia (VII.4.24; olive press and crusher after Mau 1899 Figs. 166 and 186): basalt trapetum, torcularium beam press & oil dolia.
    paveRoom(m, primary, 0.018, coccio);
    const sp = findRoomSpot(primary, 1.95, 1.35);
    if (sp) {
      for (const dz of [-0.36 * sp.s, 0.36 * sp.s]) m.box(sp.x - 1.15 * sp.s, 0.02, sp.z + dz, 0.36 * sp.s, 1.28, 0.28 * sp.s, stone);
      m.box(sp.x - 0.1 * sp.s, 0.84, sp.z, 2.4 * sp.s, 0.2, 0.22 * sp.s, timber);
      course(m, sp.x + 0.45 * sp.s, 0.02, sp.z, 0.58 * sp.s, 0.55 * sp.s, 0.42, basalt, 12);
      course(m, sp.x + 0.45 * sp.s, 0.44, sp.z, 0.16 * sp.s, 0.14 * sp.s, 0.36, stone, 8);
      for (let i = 0; i < 3; i++) {
        const dx = sp.x + (i - 1) * 0.72 * sp.s, dz = sp.z + 0.92 * sp.s;
        course(m, dx, 0.02, dz, 0.24 * sp.s, 0.28 * sp.s, 0.42, clay, 10);
        m.oval(dx, 0.45, dz, 0.2 * sp.s, 0.2 * sp.s, "#9c8c42", 10);
      }
    }
    return;
  }

  if (k === "gem-cutter") {
    const sp = findRoomSpot(primary, 1.45, 0.85);
    if (sp) {
      m.box(sp.x - 0.35 * sp.s, 0.02, sp.z, 1.55 * sp.s, 0.76, 0.72 * sp.s, wood);
      m.box(sp.x - 0.35 * sp.s, 0.78, sp.z, 1.6 * sp.s, 0.06, 0.76 * sp.s, ivory);
      m.box(sp.x - 0.75 * sp.s, 0.84, sp.z, 0.1 * sp.s, 0.34, 0.38 * sp.s, timber);
      course(m, sp.x - 0.52 * sp.s, 0.84, sp.z, 0.14 * sp.s, 0.14 * sp.s, 0.12, basalt, 10);
      m.box(sp.x + 0.05 * sp.s, 0.84, sp.z, 0.42 * sp.s, 0.08, 0.36 * sp.s, clay);
      m.box(sp.x + 0.88 * sp.s, 0.02, sp.z, 0.48 * sp.s, 0.64, 0.48 * sp.s, bronze);
      m.oval(sp.x + 0.88 * sp.s, 0.68, sp.z, 0.18 * sp.s, 0.18 * sp.s, ember, 8);
    }
    return;
  }

  if (k === "lamp-maker") {
    const sp = findRoomSpot(primary, 1.85, 1.25);
    if (sp) {
      m.box(sp.x - 0.85 * sp.s, 0.02, sp.z - 0.25 * sp.s, 1.38 * sp.s, 0.92, 1.28 * sp.s, brick);
      course(m, sp.x - 0.85 * sp.s, 0.94, sp.z - 0.25 * sp.s, 0.64 * sp.s, 0.32 * sp.s, 0.56, brickDark, 10);
      m.box(sp.x - 0.85 * sp.s, 0.04, sp.z + 0.42 * sp.s, 0.42 * sp.s, 0.34, 0.16 * sp.s, dark);
      course(m, sp.x + 0.35 * sp.s, 0.02, sp.z + 0.2 * sp.s, 0.34 * sp.s, 0.34 * sp.s, 0.58, wood, 10);
      m.box(sp.x + 1.05 * sp.s, 0.02, sp.z - 0.25 * sp.s, 0.92 * sp.s, 0.82, 0.46 * sp.s, timber);
      for (let i = 0; i < 4; i++) jar(m, sp.x + (0.72 + i * 0.22) * sp.s, 0.84, sp.z - 0.25 * sp.s, 0.09 * sp.s, clay);
    }
    return;
  }

  if (k === "sculptor") {
    const sp = findRoomSpot(primary, 1.6, 1.05);
    if (sp) {
      m.box(sp.x - 0.72 * sp.s, 0.02, sp.z, 1.15 * sp.s, 0.72, 0.82 * sp.s, marble);
      m.box(sp.x + 0.52 * sp.s, 0.02, sp.z - 0.15 * sp.s, 1.28 * sp.s, 0.68, 0.68 * sp.s, timber);
      m.box(sp.x + 0.52 * sp.s, 0.70, sp.z - 0.15 * sp.s, 0.74 * sp.s, 0.48, 0.52 * sp.s, ivory);
      course(m, sp.x + 0.1 * sp.s, 0.02, sp.z + 0.62 * sp.s, 0.26 * sp.s, 0.26 * sp.s, 0.52, marble, 10);
    }
    return;
  }

  const sp = findRoomSpot(primary, 1.45, 0.85);
  if (!sp) return;
  if (k === "soap") {
    course(m, sp.x - 0.55 * sp.s, 0.02, sp.z, 0.48 * sp.s, 0.45 * sp.s, 0.76, brick, 10);
    m.oval(sp.x - 0.55 * sp.s, 0.79, sp.z, 0.34 * sp.s, 0.34 * sp.s, ivory, 10);
    m.box(sp.x + 0.58 * sp.s, 0.02, sp.z, 0.95 * sp.s, 0.52, 0.68 * sp.s, stone);
    jar(m, sp.x + 0.58 * sp.s, 0.54, sp.z, 0.14 * sp.s, clay);
    return;
  }
  if (k === "painter" || k === "scribe") {
    m.box(sp.x, 0.02, sp.z, 1.65 * sp.s, 0.74, 0.72 * sp.s, wood);
    const cols = k === "painter" ? [red, ochre, ivory] : [ivory, ivory, bronze];
    cols.forEach((col, i) => jar(m, sp.x + (i - 1) * 0.42 * sp.s, 0.76, sp.z, 0.11 * sp.s, col));
    return;
  }
  // General Roman craft officina: brick masonry hearth, heavy timber workbench, stone water trough.
  m.box(sp.x - 0.8 * sp.s, 0.02, sp.z - 0.2 * sp.s, 0.92 * sp.s, 0.68, 0.74 * sp.s, brick);
  m.oval(sp.x - 0.8 * sp.s, 0.71, sp.z - 0.2 * sp.s, 0.24 * sp.s, 0.2 * sp.s, ember, 8);
  m.box(sp.x + 0.35 * sp.s, 0.02, sp.z + 0.12 * sp.s, 1.38 * sp.s, 0.72, 0.68 * sp.s, wood);
  m.box(sp.x + 0.85 * sp.s, 0.02, sp.z - 0.36 * sp.s, 0.62 * sp.s, 0.48, 0.48 * sp.s, stone);
  m.box(sp.x + 0.85 * sp.s, 0.46, sp.z - 0.36 * sp.s, 0.46 * sp.s, 0.04, 0.34 * sp.s, water);
}

/** Emits AD 79 fullonica, recorded-trade workshop, or house-plot bath fittings into `m` when detail=true. */
export function drawPompeiiWorkAndBathFittings(m: CitySolids, plan: PompeiiHouse, b?: MapBuilding): void {
  const spec = pompeiiWorkSpec(plan, b);
  if (!spec) return;
  if (spec.kind === "fullonica") { drawFullonicaHouse(m, plan, spec); return; }
  if (spec.kind === "suburban-baths" || spec.kind === "sarno-baths" || spec.kind === "republican-baths" || spec.kind === "private-bath") {
    drawHousePlotBath(m, plan, spec);
    return;
  }
  drawTradeFixtures(m, plan, spec);
}

const TRADE_LABEL: Readonly<Record<PompeiiTradeKind, string>> = {
  fullonica: "Fulling & Rinsing Vats",
  tannery: "Tanning Vats (Conceria)",
  dyer: "Dye Furnaces (Tinctoria)",
  smith: "Forge & Anvil",
  "gem-cutter": "Lapidary & Mould Bench",
  "lamp-maker": "Pottery & Lamp Kiln",
  "oil-press": "Olive Press (Torcularium)",
  sculptor: "Marble Carving Workshop",
  painter: "Sign-Painters' Officina (Reconstructed)",
  soap: "Soap-Boiling Cauldrons",
  scribe: "Officina Libraria (Reconstructed)",
  carpenter: "Carpentry Workshop",
  craft: "Craft Officina",
  "suburban-baths": "Suburban Baths (Reconstructed)",
  "sarno-baths": "Sarno Baths Suite",
  "republican-baths": "Republican Baths Suite",
  "private-bath": "Private Balneum",
};

/** Returns period cutaway room labels for fullonicae, workshops and house-plot baths. */
export function pompeiiWorkLabels(plan: PompeiiHouse, b?: MapBuilding): CutawayLabelSpec[] | undefined {
  const spec = pompeiiWorkSpec(plan, b);
  if (!spec) return undefined;
  const at = (r: HouseRoom): Point2 => insidePoint(r.ring);
  const roomsByArea = [...plan.rooms].filter((r) => !r.upper).sort((a, b2) => Math.abs(ringArea(b2.ring)) - Math.abs(ringArea(a.ring)));
  if (spec.kind === "fullonica") {
    const out: CutawayLabelSpec[] = [];
    const work = (spec.workRooms?.map((id) => plan.rooms.find((r) => r.id === id)).find(Boolean)) ?? roomsByArea[0];
    const dry = (spec.workRooms?.[1] ? plan.rooms.find((r) => r.id === spec.workRooms![1]) : undefined) ?? roomsByArea[1];
    const front = (spec.frontRooms?.map((id) => plan.rooms.find((r) => r.id === id)).find(Boolean)) ?? plan.rooms.find((r) => r.use === "taberna");
    if (work) out.push({ name: "Lacus & Saltus (Fulling Vats)", local: at(work) });
    if (plan.id === "r1-i6-p7") {
      const atr = plan.rooms.find((r) => r.id === "e");
      if (atr) out.push({ name: "Atrium Washing Basin", local: at(atr) });
    }
    if (dry && dry !== work) out.push({ name: "Drying Space (Pergula)", local: at(dry) });
    if (front && front !== work && front !== dry) out.push({ name: "Cloth Press (Pressorium)", local: at(front) });
    return out;
  }
  if (spec.kind === "suburban-baths" || spec.kind === "sarno-baths" || spec.kind === "republican-baths" || spec.kind === "private-bath") {
    return housePlotBathLabels(plan, spec);
  }
  const explicit = spec.workRooms?.[0] ? plan.rooms.find((r) => r.id === spec.workRooms![0]) : undefined;
  const primary = explicit ?? roomsByArea.find((r) => r.use === "taberna" || r.use === "store") ?? roomsByArea[0];
  const label = spec.reconstructed && !TRADE_LABEL[spec.kind].includes("Reconstructed") ? `${TRADE_LABEL[spec.kind]} (Reconstructed)` : TRADE_LABEL[spec.kind];
  return primary ? [{ name: label, local: at(primary) }] : undefined;
}
