// Pompeii (AD 79) hinterland 3D structure builder for the single static horizon VBO:
// - Extra-mural gate roads and coastal/port connectors (zero dips, smooth gate join)
// - Varied Roman roadside necropolis tombs outside all 7 gates (schola, altar, aedicula, tholos, cippus)
// - Centuriated vineyard trellis rows filling empty land around the walls
// - Plausible Sarno River Port (Bottaro candidate, explicitly conjectural): sandy shore, stone quay,
//   timber jetties, arcaded horrea warehouses, amphorae/crate/sack cargo, harbor crane, and moored
//   Roman oneraria merchant ships and river barges in the Sarno channel
// - Avoids duplicating near-hinterland olive/cypress trees drawn by the instanced tree pipeline.
import type { WorkSteps } from "../../../core/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT, type CityHorizonFeaturesFile } from "../layout/city-map-format.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import {
  POMPEII_HINTERLAND_EXTRA_ROADS, POMPEII_HINTERLAND_NECROPOLES, POMPEII_INSTANCED_TREE_RADIUS,
  POMPEII_SARNO_PORT, inGateSurveyedZone, isPompeiiHinterlandLand, type HinterlandTombStyle,
} from "../layout/pompeii-hinterland.ts";
import {
  collectBoundaryExits, drawItem, drawRoad, pitchedRoof, rotBox, type RoadJoinContext,
} from "./city-backdrop-horizon-features.ts";
import { BackdropSink, rgb, type Rgb } from "./city-backdrop-sink.ts";

type HeightFn = (x: number, z: number) => number;

const TRAVERTINE: Rgb = rgb("#cfc4ad");
const STONE_DARK: Rgb = rgb("#9d917c");
const STUCCO: Rgb = rgb("#dfd5c0");
const MARBLE: Rgb = rgb("#e6dfd0");
const TERRACOTTA: Rgb = rgb("#a4593c");
const TERRACOTTA_DARK: Rgb = rgb("#8c4932");
const QUAY_PAVE: Rgb = rgb("#b6aa94");
const SHORE_SAND: Rgb = rgb("#c4b18e");
const TIMBER: Rgb = rgb("#6d4d32");
const TIMBER_DARK: Rgb = rgb("#4e3622");
const HULL_WOOD: Rgb = rgb("#5d3f28");
const DECK_WOOD: Rgb = rgb("#8c6945");
const SAIL_LINEN: Rgb = rgb("#e2d8c3");
const AMPHORA_CLAY: Rgb = rgb("#b56b45");
const SACK_LINEN: Rgb = rgb("#d4c6a8");
const CRATE_WOOD: Rgb = rgb("#94714c");
const VINE_DARK: Rgb = rgb("#456630");
const VINE_LIGHT: Rgb = rgb("#5a7c3d");
const OLIVE_FAR: Rgb = rgb("#667c49");
const CYPRESS_FAR: Rgb = rgb("#2b452f");

const TOMB_STYLES: readonly HinterlandTombStyle[] = ["altar", "aedicula", "schola", "tholos", "cippus"];
const ITEMS_PER_STEP = 140;

function hash01(seed: number): number {
  const s = Math.sin(seed * 91.37 + 17.13) * 43758.5453;
  return s - Math.floor(s);
}

function drawRomanTomb(
  sink: BackdropSink, x: number, z: number, w: number, d: number, h: number, yaw: number, style: HinterlandTombStyle, sampleH: HeightFn,
): void {
  const y = GROUND_Y + sampleH(x, z);
  const sk = 1.2;
  if (style === "cippus") {
    rotBox(sink, x, z, y - sk, w * 0.6, d * 0.6, 0.35 + sk, yaw, STONE_DARK, TRAVERTINE);
    rotBox(sink, x, z, y + 0.35, w * 0.32, d * 0.24, h * 0.72, yaw, MARBLE, TRAVERTINE);
    return;
  }
  if (style === "schola") {
    rotBox(sink, x, z, y - sk, w * 1.1, d * 0.85, 0.32 + sk, yaw, STONE_DARK, TRAVERTINE);
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const bx = x - s * d * 0.22, bz = z + c * d * 0.22;
    rotBox(sink, bx, bz, y + 0.32, w * 0.96, d * 0.24, h * 0.42, yaw, STUCCO, TRAVERTINE);
    rotBox(sink, x, z, y + 0.32, w * 0.76, d * 0.42, 0.22, yaw, TRAVERTINE, TRAVERTINE);
    return;
  }
  if (style === "tholos") {
    const podH = h * 0.44;
    rotBox(sink, x, z, y - sk, w * 1.05, d * 1.05, podH + sk, yaw, STONE_DARK, TRAVERTINE);
    rotBox(sink, x, z, y + podH, w * 0.72, d * 0.72, h * 0.38, yaw + Math.PI / 4, STUCCO, TRAVERTINE);
    rotBox(sink, x, z, y + podH + h * 0.38, w * 0.56, d * 0.56, h * 0.2, yaw, TERRACOTTA, TERRACOTTA_DARK);
    return;
  }
  if (style === "aedicula") {
    const podH = h * 0.36;
    rotBox(sink, x, z, y - sk, w * 1.08, d * 1.08, podH + sk, yaw, STONE_DARK, TRAVERTINE);
    rotBox(sink, x, z, y + podH, w * 0.84, d * 0.84, h * 0.46, yaw, STUCCO, TRAVERTINE);
    pitchedRoof(sink, x, z, y + podH + h * 0.46, w * 0.88, d * 0.88, h * 0.24, yaw, TERRACOTTA, STUCCO);
    return;
  }
  // Default "altar": stepped travertine plinth, stuccoed die, cornice cap, and marble top block.
  rotBox(sink, x, z, y - sk, w * 1.12, d * 1.12, h * 0.3 + sk, yaw, STONE_DARK, TRAVERTINE);
  rotBox(sink, x, z, y + h * 0.3, w * 0.82, d * 0.82, h * 0.48, yaw, STUCCO, TRAVERTINE);
  rotBox(sink, x, z, y + h * 0.78, w * 0.92, d * 0.92, h * 0.1, yaw, TRAVERTINE, TRAVERTINE);
  rotBox(sink, x, z, y + h * 0.88, w * 0.52, d * 0.46, h * 0.18, yaw, MARBLE, MARBLE);
}

function drawVineRow(sink: BackdropSink, x: number, z: number, w: number, d: number, h: number, yaw: number, sampleH: HeightFn): void {
  const y = GROUND_Y + sampleH(x, z);
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const shade = ((Math.round(x * 0.2 + z * 0.2) & 1) === 0) ? VINE_DARK : VINE_LIGHT;
  // Lower vine trellis hedge + slightly narrower sunlit upper canopy crest + timber end stakes.
  rotBox(sink, x, z, y - 0.25, w, d, h * 0.72 + 0.25, yaw, shade, VINE_LIGHT);
  rotBox(sink, x, z, y + h * 0.7, w * 0.96, d * 0.62, h * 0.34, yaw, VINE_LIGHT, VINE_LIGHT);
  for (const end of [-0.48, 0.48] as const) {
    rotBox(sink, x + c * w * end, z + s * w * end, y - 0.25, 0.28, 0.28, h * 1.08 + 0.25, yaw, TIMBER_DARK, TIMBER);
  }
}

function drawRomanShip(
  sink: BackdropSink, x: number, z: number, len: number, beam: number, h: number, yaw: number, sampleH: HeightFn, hasMast: boolean,
): void {
  const wy = GROUND_Y + Math.max(0.2, sampleH(x, z)) + 0.06;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const pt = (lx: number, lz: number): [number, number] => [x + lx * c - lz * s, z + lx * s + lz * c];
  const deckY = wy + h * 0.44;
  // Dark waterline hull + warm timber upper hull + recessed planked deck.
  rotBox(sink, x, z, wy - 0.18, len * 0.62, beam * 0.96, h * 0.28 + 0.18, yaw, TIMBER_DARK, HULL_WOOD);
  rotBox(sink, x, z, wy + h * 0.26, len * 0.64, beam, h * 0.2, yaw, HULL_WOOD, DECK_WOOD);
  for (const side of [-1, 1] as const) {
    const [gx, gz] = pt(0, side * beam * 0.45);
    rotBox(sink, gx, gz, deckY, len * 0.62, Math.max(0.12, beam * 0.1), h * 0.14, yaw, HULL_WOOD, TIMBER);
  }
  // Tapered prow (+lx) with curved upright stempost and high stern (-lx) with aplustre.
  const [prowX, prowZ] = pt(len * 0.39, 0);
  rotBox(sink, prowX, prowZ, wy - 0.12, len * 0.24, beam * 0.62, h * 0.52 + 0.12, yaw, HULL_WOOD, DECK_WOOD);
  const [tipX, tipZ] = pt(len * 0.53, 0);
  rotBox(sink, tipX, tipZ, wy + 0.04, len * 0.14, beam * 0.24, h * 0.68, yaw, TIMBER_DARK, TIMBER);
  const [sternX, sternZ] = pt(-len * 0.38, 0);
  rotBox(sink, sternX, sternZ, wy - 0.12, len * 0.24, beam * 0.72, h * 0.62 + 0.12, yaw, HULL_WOOD, DECK_WOOD);
  const [tailX, tailZ] = pt(-len * 0.5, 0);
  rotBox(sink, tailX, tailZ, wy + h * 0.34, len * 0.1, beam * 0.28, h * 0.56, yaw, TIMBER_DARK, TIMBER);
  // Stern deckhouse with pitched linen awning + twin quarter steering oars.
  const [cabX, cabZ] = pt(-len * 0.21, 0);
  rotBox(sink, cabX, cabZ, deckY, len * 0.24, beam * 0.64, h * 0.38, yaw, TIMBER, DECK_WOOD);
  pitchedRoof(sink, cabX, cabZ, deckY + h * 0.38, len * 0.26, beam * 0.68, h * 0.2, yaw, SAIL_LINEN, SAIL_LINEN);
  for (const side of [-1, 1] as const) {
    const [oarX, oarZ] = pt(-len * 0.42, side * beam * 0.48);
    rotBox(sink, oarX, oarZ, wy + 0.08, len * 0.22, 0.12, 0.2, yaw + side * 0.22, TIMBER_DARK, TIMBER);
  }
  // True-scale amphorae & crate cargo stowed midships inside the gunwales.
  const [cgX, cgZ] = pt(len * 0.11, 0);
  rotBox(sink, cgX, cgZ, deckY, len * 0.18, beam * 0.42, h * 0.24, yaw, AMPHORA_CLAY, TERRACOTTA);
  const [crX, crZ] = pt(len * 0.22, beam * 0.1);
  rotBox(sink, crX, crZ, deckY, len * 0.1, beam * 0.26, h * 0.22, yaw + 0.08, CRATE_WOOD, TIMBER);
  if (hasMast) {
    const [mX, mZ] = pt(len * 0.03, 0);
    const mastH = Math.max(2.6, len * 0.56);
    rotBox(sink, mX, mZ, deckY, 0.2, 0.2, mastH, yaw, TIMBER_DARK, TIMBER);
    // Transverse yardarm + furled linen square sail lashed along it.
    rotBox(sink, mX, mZ, deckY + mastH * 0.78, 0.16, beam * 1.95, 0.16, yaw, TIMBER_DARK, TIMBER);
    rotBox(sink, mX, mZ, deckY + mastH * 0.75, 0.34, beam * 1.72, 0.32, yaw, SAIL_LINEN, SAIL_LINEN);
  }
}

function drawCargoCluster(sink: BackdropSink, x: number, z: number, baseY: number, yaw: number, variant: number, compact = false): void {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const pt = (lx: number, lz: number): [number, number] => [x + lx * c - lz * s, z + lx * s + lz * c];
  // True-scale Roman cargo (amphorae rack, strapped timber crates, linen sacks).
  // Compact mode arranges cargo lengthwise along narrow timber jetties so nothing overhangs the deck.
  const spreadX = compact ? 0.42 : 1.05, spreadZ = compact ? 0.95 : 0.45;
  rotBox(sink, x, z, baseY, 0.92, 0.62, 0.48, yaw, AMPHORA_CLAY, TERRACOTTA);
  for (const ax of [-0.28, 0, 0.28] as const) {
    const [nx, nz] = pt(ax, 0);
    rotBox(sink, nx, nz, baseY + 0.46, 0.16, 0.16, 0.18, yaw, AMPHORA_CLAY, AMPHORA_CLAY);
  }
  const [x1, z1] = pt(spreadX, spreadZ);
  rotBox(sink, x1, z1, baseY, 0.76, 0.64, 0.54, yaw + 0.12, CRATE_WOOD, TIMBER);
  const [x2, z2] = pt(-spreadX, -spreadZ);
  rotBox(sink, x2, z2, baseY, 0.88, 0.58, 0.36, yaw - 0.1, SACK_LINEN, SACK_LINEN);
  if (variant % 2 === 0) {
    const [x3, z3] = pt(compact ? -0.32 : 0.15, compact ? 1.55 : 0.82);
    rotBox(sink, x3, z3, baseY, 0.68, 0.48, 0.42, yaw, AMPHORA_CLAY, TERRACOTTA);
  }
}

/** Draws the conjectural AD 79 Sarno River Port (Bottaro candidate) with shore, quay, jetties, horrea, cargo, and ships. */
function drawConjecturalSarnoPort(sink: BackdropSink, sampleH: HeightFn): void {
  const [px, pz] = POMPEII_SARNO_PORT.centre;
  const yaw = POMPEII_SARNO_PORT.yaw;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const pt = (lxM: number, lzM: number): [number, number] => [
    px + (lxM * c - lzM * s) / CITY_UNIT,
    pz + (lxM * s + lzM * c) / CITY_UNIT,
  ];
  const quayBaseY = GROUND_Y + sampleH(px, pz);

  // 1. Narrow sandy river foreshore embankment hugging the quay wall so jetties project cleanly into the Sarno.
  const [shX, shZ] = pt(0, 1.5);
  rotBox(sink, shX, shZ, quayBaseY - 1.4, 202 / CITY_UNIT, 16 / CITY_UNIT, 1.48, yaw, SHORE_SAND, SHORE_SAND);

  // 2. Paved ashlar stone quay embankment + travertine coping apron + dark stone mooring bollards.
  const [qX, qZ] = pt(0, -10);
  const qW = POMPEII_SARNO_PORT.quayLengthM / CITY_UNIT;
  const qD = POMPEII_SARNO_PORT.quayDepthM / CITY_UNIT;
  rotBox(sink, qX, qZ, quayBaseY - 1.4, qW, qD, 2.35, yaw, STONE_DARK, QUAY_PAVE);
  const [edgeX, edgeZ] = pt(0, 0.8);
  rotBox(sink, edgeX, edgeZ, quayBaseY + 0.85, qW, 1.4 / CITY_UNIT, 0.18, yaw, TRAVERTINE, TRAVERTINE);
  for (let bx = -80; bx <= 80; bx += 20) {
    const [mx, mz] = pt(bx, -0.5);
    rotBox(sink, mx, mz, quayBaseY + 0.95, 0.36, 0.36, 0.52, yaw, STONE_DARK, TRAVERTINE);
  }

  // 3. Three projecting timber jetties on dark pilings extending south into the navigable Sarno channel.
  for (const dxM of [-54, 0, 56]) {
    const [jx, jz] = pt(dxM, 19);
    rotBox(sink, jx, jz, quayBaseY + 0.18, 6.8 / CITY_UNIT, 38 / CITY_UNIT, 0.48, yaw, TIMBER, DECK_WOOD);
    for (const side of [-3.1, 3.1] as const) {
      const [sx, sz] = pt(dxM + side, 19);
      rotBox(sink, sx, sz, quayBaseY + 0.62, 0.22, 37.6 / CITY_UNIT, 0.16, yaw, TIMBER_DARK, TIMBER);
    }
    for (const pzM of [6, 16, 26, 35]) {
      for (const side of [-2.8, 2.8]) {
        const [plX, plZ] = pt(dxM + side, pzM);
        rotBox(sink, plX, plZ, quayBaseY - 1.4, 0.34, 0.34, 2.18, yaw, TIMBER_DARK, TIMBER_DARK);
      }
    }
    // Compact true-scale cargo seated strictly inside the jetty deck.
    const [jcX, jcZ] = pt(dxM, 16);
    drawCargoCluster(sink, jcX, jcZ, quayBaseY + 0.66, yaw, dxM === 0 ? 0 : 1, true);
  }

  // 4. Wooden Roman harbor loading crane (polyspastos derrick) on the central quay + west quay beacon tower.
  const [crX, crZ] = pt(10, -4);
  rotBox(sink, crX, crZ, quayBaseY + 0.95, 1.4, 1.4, 0.55, yaw, TIMBER_DARK, TIMBER);
  rotBox(sink, crX, crZ, quayBaseY + 1.5, 0.34, 0.34, 4.4, yaw, TIMBER_DARK, TIMBER);
  const [boomX, boomZ] = pt(10, 0.6);
  rotBox(sink, boomX, boomZ, quayBaseY + 5.1, 0.28, 4.2, 0.28, yaw, TIMBER, TIMBER);
  // Conjectural river-mouth stone watchtower / beacon at the west end of the Bottaro quay.
  const [twX, twZ] = pt(-84, -8);
  rotBox(sink, twX, twZ, quayBaseY - 0.8, 3.6, 3.6, 5.4, yaw, STONE_DARK, TRAVERTINE);
  rotBox(sink, twX, twZ, quayBaseY + 4.6, 2.7, 2.7, 2.4, yaw, STUCCO, TRAVERTINE);
  rotBox(sink, twX, twZ, quayBaseY + 7.0, 2.1, 2.1, 0.85, yaw, TERRACOTTA, TERRACOTTA_DARK);

  // 5. Five terracotta-roofed port horrea warehouses with front portico piers and loading bays.
  for (let i = 0; i < 5; i++) {
    const lxM = -70 + i * 35;
    const lzM = -39 - (i % 2) * 5;
    const [hx, hz] = pt(lxM, lzM);
    const hBase = GROUND_Y + sampleH(hx, hz);
    const hw = 25 / CITY_UNIT, hd = 14.5 / CITY_UNIT, hh = (7.4 + (i % 2) * 1.1) / CITY_UNIT;
    rotBox(sink, hx, hz, hBase - 1.2, hw + 0.4, hd + 0.4, 1.45, yaw, STONE_DARK, TRAVERTINE);
    rotBox(sink, hx, hz, hBase + 0.25, hw, hd, hh - 0.25, yaw, STUCCO, TERRACOTTA);
    pitchedRoof(sink, hx, hz, hBase + hh, hw, hd, 1.05, yaw, TERRACOTTA, STUCCO);
    // Front loading arcade porch + dark recessed warehouse doors facing the quay.
    const [arcX, arcZ] = pt(lxM, lzM + 8.5);
    rotBox(sink, arcX, arcZ, hBase + hh * 0.52, hw * 0.94, 1.6 / CITY_UNIT, 0.36, yaw, TERRACOTTA_DARK, TERRACOTTA);
    for (const doorM of [-6, 0, 6] as const) {
      const [dx, dz] = pt(lxM + doorM, lzM + 7.35);
      rotBox(sink, dx, dz, hBase + 0.25, 2.8 / CITY_UNIT, 0.32, hh * 0.46, yaw, TIMBER_DARK, TIMBER_DARK);
    }
    for (const colM of [-9, -3, 3, 9]) {
      const [cx, cz] = pt(lxM + colM, lzM + 8.8);
      rotBox(sink, cx, cz, hBase - 0.6, 0.38, 0.38, hh * 0.54 + 0.6, yaw, TRAVERTINE, TRAVERTINE);
    }
    // Cargo clusters stacked along the quay in front of each horreum.
    const [cgX, cgZ] = pt(lxM, -14);
    drawCargoCluster(sink, cgX, cgZ, quayBaseY + 0.95, yaw, i);
  }

  // 6. Moored Roman merchant ships (onerariae with masts/furled sails) and Sarno river lighters/barges.
  const vessels: readonly { lxM: number; lzM: number; lenM: number; beamM: number; hM: number; dyaw: number; mast: boolean }[] = [
    { lxM: -74, lzM: 46, lenM: 21, beamM: 6.4, hM: 3.6, dyaw: 0.08, mast: true },
    { lxM: -34, lzM: 54, lenM: 17, beamM: 5.4, hM: 2.9, dyaw: -0.07, mast: false },
    { lxM: 12, lzM: 48, lenM: 23, beamM: 6.8, hM: 3.8, dyaw: 0.10, mast: true },
    { lxM: 42, lzM: 58, lenM: 16, beamM: 5.2, hM: 2.8, dyaw: -0.09, mast: false },
    { lxM: 76, lzM: 46, lenM: 20, beamM: 6.2, hM: 3.5, dyaw: 0.06, mast: true },
    // One seagoing merchantman entering the Sarno river mouth from the Bay of Naples estuary.
    { lxM: -185, lzM: 88, lenM: 25, beamM: 7.4, hM: 4.1, dyaw: 0.16, mast: true },
  ];
  for (const v of vessels) {
    const [bx, bz] = pt(v.lxM, v.lzM);
    drawRomanShip(sink, bx, bz, v.lenM / CITY_UNIT, v.beamM / CITY_UNIT, v.hM / CITY_UNIT, yaw + v.dyaw, sampleH, v.mast);
  }

  // 7. Small Via Marina coastal beach landing (timber landing stage + 2 beached fishing skiffs on the AD 79 shore).
  const shoreX = -444, shoreZ = 398, shoreY = GROUND_Y + sampleH(shoreX, shoreZ);
  rotBox(sink, shoreX, shoreZ, shoreY - 0.6, 16 / CITY_UNIT, 5 / CITY_UNIT, 0.85, -0.35, TIMBER, DECK_WOOD);
  drawCargoCluster(sink, shoreX + 5, shoreZ - 4, shoreY + 0.1, -0.35, 0);
  drawRomanShip(sink, shoreX - 11, shoreZ + 6, 10 / CITY_UNIT, 3.2 / CITY_UNIT, 1.9 / CITY_UNIT, -0.3, sampleH, false);
  drawRomanShip(sink, shoreX - 16, shoreZ + 14, 9 / CITY_UNIT, 3.0 / CITY_UNIT, 1.8 / CITY_UNIT, -0.42, sampleH, false);
}

/** Adds near-hinterland vineyard trellis blocks in the agricultural apron around Pompeii's walls. */
function drawNearHinterlandVineyards(sink: BackdropSink, map: CityMap, sampleH: HeightFn): void {
  const blocks: readonly { readonly at: readonly [number, number]; readonly rows: number; readonly lenM: number; readonly yaw: number }[] = [
    // South plain between Porta di Stabia / Porta Nocera and the Sarno River.
    { at: [-38, 225], rows: 5, lenM: 78, yaw: 0.20 },
    { at: [85, 215], rows: 5, lenM: 72, yaw: 0.18 },
    { at: [-140, 295], rows: 5, lenM: 74, yaw: 0.16 },
    { at: [75, 295], rows: 5, lenM: 82, yaw: 0.18 },
    { at: [-140, 415], rows: 5, lenM: 74, yaw: 0.14 },
    { at: [145, 390], rows: 5, lenM: 80, yaw: 0.22 },
    // East plain outside Porta Nocera & Porta Sarno.
    { at: [315, -15], rows: 5, lenM: 74, yaw: 0.22 },
    { at: [345, -75], rows: 5, lenM: 76, yaw: 0.24 },
    { at: [360, 145], rows: 5, lenM: 76, yaw: 0.22 },
    // North & NW slopes outside Porta Nola, Porta Vesuvio & Porta di Ercolano.
    { at: [45, -235], rows: 5, lenM: 80, yaw: 0.24 },
    { at: [-150, -245], rows: 5, lenM: 76, yaw: 0.22 },
    { at: [-335, -12], rows: 5, lenM: 68, yaw: 0.18 },
    { at: [-365, -175], rows: 4, lenM: 70, yaw: 0.20 },
    // West / SW terrace outside Porta Marina.
    { at: [-355, 220], rows: 4, lenM: 68, yaw: 0.16 },
  ];
  for (const blk of blocks) {
    const ca = Math.cos(blk.yaw), sa = Math.sin(blk.yaw);
    const spacingU = 13 / CITY_UNIT;
    for (let k = 0; k < blk.rows; k++) {
      const off = (k - (blk.rows - 1) * 0.5) * spacingU;
      const rx = blk.at[0] - sa * off, rz = blk.at[1] + ca * off;
      if (!isPompeiiHinterlandLand(map, rx, rz, 10)) continue;
      drawVineRow(sink, rx, rz, blk.lenM / CITY_UNIT, 3.0 / CITY_UNIT, 2.2 / CITY_UNIT, blk.yaw, sampleH);
    }
  }
}

/** Builds Pompeii's full hinterland structures (roads, necropolises, vineyards, villas, conjectural Sarno port). */
export function* buildPompeiiHorizonStructuresInSteps(
  map: CityMap,
  features: CityHorizonFeaturesFile,
  sampleH: HeightFn,
  join?: RoadJoinContext,
): WorkSteps<Float32Array> {
  const sink = new BackdropSink(1 << 17);
  const exits = join ? collectBoundaryExits(join) : [];

  // 1. Extra-mural gate roads + conjectural Sarno port & coastal shore links.
  for (let i = 0; i < features.roads.length; i++) {
    drawRoad(sink, features.roads[i]!, sampleH, exits, join);
    if (i % 12 === 11) yield;
  }
  for (const extra of POMPEII_HINTERLAND_EXTRA_ROADS) {
    const encoded: number[] = [Math.round((extra.widthM / CITY_UNIT) * 10)];
    for (const [x, z] of extra.pts) encoded.push(x, z);
    drawRoad(sink, encoded, sampleH, exits);
  }
  yield;

  // 2. Baked distant villas, peristyles, vineyards, and far-foothill olive/cypress trees
  //    (skipping old blocky tombs/port/barges and near-field olive/cypress handled by the instanced tree pipeline).
  const items = features.items;
  let count = 0;
  for (let i = 0; i + 6 < items.length; i += 7) {
    const x = items[i]!, z = items[i + 1]!;
    const w = items[i + 2]! * 0.1, d = items[i + 3]! * 0.1, h = items[i + 4]! * 0.1;
    const yaw = items[i + 5]! * 0.01, kind = items[i + 6]!;
    if (kind === 2 || kind === 3 || kind === 4) continue;
    if ((kind === 6 || kind === 7) && Math.hypot(x, z) <= POMPEII_INSTANCED_TREE_RADIUS) continue;
    if (kind === 5) {
      drawVineRow(sink, x, z, w, d, h, yaw, sampleH);
    } else if (kind === 6) {
      // Distant Vesuvian foothill olive tree with multi-tiered crown silhouette.
      const y = GROUND_Y + sampleH(x, z);
      rotBox(sink, x, z, y - 0.4, w * 0.22, d * 0.22, h * 0.44 + 0.4, yaw, TIMBER_DARK, TIMBER);
      rotBox(sink, x, z, y + h * 0.36, w, d * 0.88, h * 0.46, yaw, OLIVE_FAR, OLIVE_FAR);
      rotBox(sink, x, z, y + h * 0.72, w * 0.68, d * 0.68, h * 0.28, yaw + 0.6, OLIVE_FAR, OLIVE_FAR);
    } else if (kind === 7) {
      // Distant columnar cypress with 3 tapered tiers.
      const y = GROUND_Y + sampleH(x, z);
      rotBox(sink, x, z, y - 0.4, w, d, h * 0.48 + 0.4, yaw, CYPRESS_FAR, CYPRESS_FAR);
      rotBox(sink, x, z, y + h * 0.46, w * 0.74, d * 0.74, h * 0.32, yaw + 0.4, CYPRESS_FAR, CYPRESS_FAR);
      rotBox(sink, x, z, y + h * 0.76, w * 0.42, d * 0.42, h * 0.24, yaw, CYPRESS_FAR, CYPRESS_FAR);
    } else {
      drawItem(sink, x, z, w, d, h, yaw, kind, sampleH);
    }
    if (++count % ITEMS_PER_STEP === 0) yield;
  }

  // 3. Varied Roman roadside necropolises outside all 7 city gates (strictly outside walls & surveyed zones).
  for (const corr of POMPEII_HINTERLAND_NECROPOLES) {
    const [ax, az] = corr.start, [bx, bz] = corr.end;
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz) || 1;
    const yaw = Math.atan2(dz, dx);
    const nx = -dz / len, nz = dx / len;
    const offU = corr.offsetM / CITY_UNIT;
    for (let i = 0; i < corr.count; i++) {
      const t = (i + 0.5) / corr.count;
      const side = i % 2 === 0 ? 1 : -1;
      const tx = ax + dx * t + nx * offU * side;
      const tz = az + dz * t + nz * offU * side;
      if (inGateSurveyedZone(tx, tz) || !isPompeiiHinterlandLand(map, tx, tz, 6)) continue;
      const r = hash01(corr.seed + i * 7);
      const style = TOMB_STYLES[(corr.seed + i) % TOMB_STYLES.length]!;
      drawRomanTomb(sink, tx, tz, (4.2 + r * 2.4) / CITY_UNIT, (3.6 + r * 2.0) / CITY_UNIT, (3.4 + r * 2.4) / CITY_UNIT, yaw, style, sampleH);
    }
  }
  yield;

  // 4. Near-hinterland vineyard trellis blocks filling empty land outside all sides of Pompeii.
  drawNearHinterlandVineyards(sink, map, sampleH);
  yield;

  // 5. Conjectural AD 79 Sarno River Port (Bottaro candidate) + Via Marina coastal shore landing.
  drawConjecturalSarnoPort(sink, sampleH);

  return sink.result();
}
