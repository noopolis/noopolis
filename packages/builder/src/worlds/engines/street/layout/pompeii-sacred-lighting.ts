// Typed period Roman sanctuary lighting objects and temple daylight-falloff tables (layout layer: zero three.js).
// Shared by Temple of Isis (VIII.7.28), Capitolium (VII.8.1) and Forum sanctuaries so evening renders show localized
// olive-oil lamplight and glowing brazier embers while daytime renders distinguish sunlit courts from shaded cellae.
import { ancientPaint, illuminated, type Material } from "../../../shared/layout/index.ts";
import { ball, limb, sculptTube, type StatueSink, type V3 } from "./pompeii-statue-geometry.ts";

const BRONZE = ancientPaint("bronze", "#8a6a3a");
const BRONZE_WARM = ancientPaint("bronze", "#a88244");
const ASH = ancientPaint("basalt", "#3b3632");
const LAMP_FLAME = illuminated("#ffbf5a");
const EMBER_GLOW = illuminated("#f08a38");

/** Daylight floor-shade factor per Temple of Isis space id: sunlit open courts bright, covered portico shaded, enclosed cella & wing dimmed. */
export const ISIS_ROOM_DAYLIGHT: Readonly<Record<string, number>> = {
  "space-12": 0.98, // East Sanctuary Court (open sky)
  "space-3c": 0.98, // West Sanctuary Court (open sky)
  "space-2": 0.85,  // Pronaos of Isis (open hexastyle/tetrastyle front)
  "space-1": 0.80,  // Temenos Portico (roofed colonnade)
  "space-6": 0.72,  // Ekklesiasterion (5 wide arches onto portico)
  "space-4": 0.68,  // Purgatorium (open-top basin enclosure)
  "space-3": 0.60,  // Cella of Isis (enclosed sanctuary; doorway spill added separately)
  "space-5": 0.60,  // Sacrarium (enclosed inner room)
  "space-8": 0.62,  // Priests' Triclinium
  "space-7": 0.58,  // Priests' Culina
  "space-9": 0.58,  // Priests' Stair Hall
  "space-10": 0.56, // Priests' Cubiculum
  "space-11": 0.56, // Priests' Service Room
  "space-13": 0.58, // South Service Corridor
  "space-14": 0.56, // Sacrarium Annex
};

/** Period Roman bronze tripod candelabrum (lampstand) with splayed claw feet, fluted shaft, oil lucerna and warm evening flame. */
export function drawBronzeCandelabrum(s: StatueSink, x: number, y: number, z: number, heightM = 1.28): void {
  const h = heightM;
  // Three splayed tripod legs meeting at a turned bronze collar.
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const fx = x + Math.cos(a) * 0.17, fz = z + Math.sin(a) * 0.17;
    limb(s, [fx, y + 0.015, fz], [x, y + 0.14, z], 0.022, 0.032, BRONZE, 6);
    ball(s, [fx, y + 0.02, fz], 0.028, 0.020, 0.028, BRONZE_WARM, 6);
  }
  // Slender turned bronze shaft rising to a circular drip dish.
  sculptTube(s, [
    [x, y + 0.12, z, 0.044],
    [x, y + 0.22, z, 0.028],
    [x, y + h * 0.55, z, 0.022],
    [x, y + h - 0.14, z, 0.020],
    [x, y + h - 0.09, z, 0.095],
    [x, y + h - 0.06, z, 0.105],
  ], BRONZE, 8, true, true, 0.96);
  // Bronze oil lamp (lucerna) bowl + projecting wick nozzle + localized illuminated flame.
  ball(s, [x, y + h - 0.03, z], 0.068, 0.036, 0.056, BRONZE_WARM, 8);
  limb(s, [x + 0.04, y + h - 0.03, z], [x + 0.105, y + h - 0.02, z], 0.024, 0.014, BRONZE_WARM, 6);
  ball(s, [x + 0.095, y + h + 0.035, z], 0.026, 0.052, 0.026, LAMP_FLAME, 6);
}

/** Period Roman bronze tripod brazier (foculus / thymiaterion) with splayed legs, stretcher ring, fire bowl and illuminated embers. */
export function drawTripodBrazierSculpted(s: StatueSink, x: number, y: number, z: number, heightM = 0.82): void {
  const rFoot = 0.24, rTop = 0.19;
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const ca = Math.cos(a), sa = Math.sin(a);
    limb(s, [x + ca * rFoot, y + 0.015, z + sa * rFoot], [x + ca * rTop, y + heightM - 0.12, z + sa * rTop], 0.024, 0.020, BRONZE, 6);
    ball(s, [x + ca * rFoot, y + 0.022, z + sa * rFoot], 0.032, 0.022, 0.032, BRONZE_WARM, 6);
  }
  // Horizontal bronze stretcher ring binding the tripod legs midway up.
  const midY = y + heightM * 0.42, midR = (rFoot + rTop) * 0.5;
  const ringPts: readonly (readonly [number, number, number, number])[] = Array.from({ length: 10 }, (_, i) => {
    const a = (i / 9) * Math.PI * 2;
    return [x + Math.cos(a) * midR, midY, z + Math.sin(a) * midR, 0.014];
  });
  sculptTube(s, ringPts, BRONZE, 5, false, false, 0.94);
  // Turned bronze fire basin, dark ash rim and glowing evening charcoal ember mound.
  sculptTube(s, [
    [x, y + heightM - 0.14, z, 0.14],
    [x, y + heightM - 0.06, z, 0.27],
    [x, y + heightM + 0.02, z, 0.29],
  ], BRONZE_WARM, 12, true, true, 0.98);
  ball(s, [x, y + heightM + 0.015, z], 0.23, 0.035, 0.23, ASH, 10);
  ball(s, [x, y + heightM + 0.035, z], 0.16, 0.042, 0.16, EMBER_GLOW, 8);
}

/** Emits a planar shaded daylight-spill quad on a horizontal floor in local sink metres (bright near open doorway, dimming inward). */
export function drawDoorwayDaylightSpill(
  s: StatueSink,
  uDoor: number,
  uInner: number,
  vHalf: number,
  yM: number,
  mat: Material,
  doorLight = 0.86,
  innerLight = 0.62,
): void {
  const p0: V3 = [uDoor, yM, -vHalf];
  const p1: V3 = [uDoor, yM, vHalf];
  const p2: V3 = [uInner, yM, vHalf * 1.18];
  const p3: V3 = [uInner, yM, -vHalf * 1.18];
  s.face([p0, p1, p2, p3], mat, 1, [doorLight, doorLight, innerLight, innerLight]);
}
