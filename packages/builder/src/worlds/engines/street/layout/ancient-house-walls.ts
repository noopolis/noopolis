// Thick Roman masonry walls, cutaway wall caps, doorway jambs, lintel soffits, thresholds,
// and archaeologically varied Pompeian plaster/dado/masonry finishes for ancient-house-kit.
// Inner room faces stay at d = 0 (ROOM_FACE in a house that is not opened) and exterior outer faces stay at d = 0
// so every painting and inscription stays flush with zero floating offsets.
import { pointInRing, type CitySolids, type Material, type Point2 } from "../../../shared/layout/index.ts";
import type { HouseDoor, HousePlan, HouseRoom, RoomUse } from "./ancient-house-plan.ts";
import type { HouseDaylight } from "./ancient-house-lighting.ts";
import type { Point3 } from "./street-path-types.ts";

export interface ThickWallOptions {
  base: number;
  top: number;
  wallCap?: number | undefined;
  lintel?: number | undefined;
  exterior: boolean;
  trimOnly?: boolean;
  rich?: boolean;
  interiorDado?: boolean;
  plaster: string;
  materials?: Readonly<Record<string, Material>> | undefined;
  room?: HouseRoom | undefined;
  plan: HousePlan;
  daylight?: HouseDaylight | undefined;
  /** True when the house already has sculpted exterior entryPiers on its street doors. */
  hasEntryPiers?: boolean;
  /** True for Lupanar plots that must keep plain neutral lime plaster only. */
  plainOnly?: boolean;
}

const wood = "#73432d", darkWood = "#5e3623", ivory = "#f4e3bf", cream = "#e8d2ac";
const dark = "#382723", red = "#9e3824", capMasonry = "#8d806f", sillStone = "#928374";
const EXT_DADO = ["#9f4230", "#ad5136", "#8c392a", "#b06a52", "#958778", "#b98752"] as const;
const EXT_PLASTER = ["#dfd3ba", "#e5c290", "#d8c6a6", "#e2c496", "#d6b398", "#d9c29e"] as const;
const EXT_PLINTH = ["#928374", "#9e907a", "#a19581", "#8a7d69"] as const;
const RECEPTION_MID = ["#9a3a27", "#cca05c", "#dfd0b4", "#b44a32", "#453b34"] as const;
const CUBICULUM_MID = ["#d8b272", "#dfd3ba", "#c88d6e", "#d4b992"] as const;
const SERVICE_PLASTER = ["#d7c8ae", "#cfc0a4", "#d5c5a6", "#c9b898"] as const;

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Computes safe extrusion depth into the wall mass so caps and jambs never intrude into adjacent rooms or past the plot. */
function wallDepth(
  x: number, z: number, c: number, s: number, len: number,
  exterior: boolean, plan: HousePlan, room?: HouseRoom,
): number {
  // In ancient-house-kit, p(t, y, d) = [x + t*c - d*s, y, z + t*s + d*c].
  // Exterior walls extrude inward (+d, along [-s, c]); interior walls extrude outward (-d, along [s, -c]).
  if (exterior) return 0.24;
  const mx = x + c * (len * 0.5), mz = z + s * (len * 0.5);
  const nx = s, nz = -c; // outward from room interior into solid wall
  const maxD = 0.20, minD = 0.08;
  for (const probe of [0.09, 0.14, 0.20]) {
    const px = mx + nx * probe, pz = mz + nz * probe;
    if (!pointInRing([px, pz], plan.plot)) return Math.max(minD, probe - 0.03);
    for (const other of plan.rooms) {
      if (other === room || other.upper !== room?.upper) continue;
      if (pointInRing([px, pz], other.ring) && !other.holes?.some((h) => pointInRing([px, pz], h))) {
        return Math.max(minD, probe * 0.5);
      }
    }
  }
  return maxD;
}

// Rooms are planned to the middle of the walls between them and to the edge of the plot, so two paints would lie in one
// plane, and a room's would show through the front in the street. Each room's paint stands this far inside its own edge
// (metres): enough for the depth buffer to tell apart at 100 m, and too little to see. An opened house has no front.
const ROOM_FACE = 0.007;
// A few plans carry a room a little over the edge of the plot: its paint moves in until it stands behind the front.
function roomFace(x: number, z: number, c: number, s: number, len: number, plot: readonly Point2[]): number {
  const mx = x + c * len * 0.5, mz = z + s * len * 0.5;
  return [0, 0.03, 0.06, 0.09].map((over) => ROOM_FACE + over)
    .find((d) => pointInRing([mx - s * (d - 0.004), mz + c * (d - 0.004)], plot)) ?? ROOM_FACE;
}

interface RoomWallColors {
  socle: string;
  dado: string;
  fillet: string;
  mid: string;
  upper: string;
  hasTripartite: boolean;
}

function roomWallPalette(plan: HousePlan, room: HouseRoom | undefined, fallbackPlaster: string, plainOnly: boolean): RoomWallColors {
  if (plainOnly) {
    return { socle: "#7b6f5d", dado: "#d5c5a6", fillet: "#dfd3ba", mid: "#dfd3ba", upper: "#dfd3ba", hasTripartite: false };
  }
  const use: RoomUse = room?.use ?? "room";
  const h = hashStr(`${plan.id}/${room?.id ?? "0"}`);
  if (use === "atrium" || use === "tablinum" || use === "triclinium" || use === "ala" || use === "fauces") {
    const mid = RECEPTION_MID[h % RECEPTION_MID.length]!;
    const dado = mid === "#453b34" ? "#632b21" : mid === "#9a3a27" ? "#453831" : "#9e3824";
    return { socle: dark, dado, fillet: ivory, mid, upper: "#e4d6bc", hasTripartite: true };
  }
  if (use === "cubiculum") {
    const mid = CUBICULUM_MID[h % CUBICULUM_MID.length]!;
    const dado = h % 3 === 0 ? "#8c392a" : "#9e3824";
    return { socle: dark, dado, fillet: cream, mid, upper: "#e2d4ba", hasTripartite: true };
  }
  if (use === "peristyle" || use === "garden") {
    return { socle: dark, dado: "#964133", fillet: cream, mid: "#e2d4ba", upper: "#e2d4ba", hasTripartite: false };
  }
  if (use === "kitchen" || use === "bakery") {
    return { socle: "#574b42", dado: "#96634e", fillet: "#cfc0a4", mid: "#cfc0a4", upper: "#c9b898", hasTripartite: false };
  }
  if (use === "taberna" || use === "shop") {
    // Keep waterproof red-ochre lower dado on shops/thermopolia (attested & guarded by pilot tests).
    return { socle: dark, dado: red, fillet: cream, mid: SERVICE_PLASTER[h % SERVICE_PLASTER.length]!, upper: fallbackPlaster, hasTripartite: false };
  }
  return { socle: "#5c4f44", dado: "#a8563c", fillet: cream, mid: SERVICE_PLASTER[h % SERVICE_PLASTER.length]!, upper: SERVICE_PLASTER[h % SERVICE_PLASTER.length]!, hasTripartite: false };
}

/** Draws interior or exterior house walls with physically credible thickness, cutaway caps, doorway jambs, lintel soffits, and plaster/masonry variation. */
export function drawThickWalls(
  m: CitySolids,
  ring: Point2[],
  id: string,
  openings: HouseDoor[],
  opts: ThickWallOptions,
): void {
  const { base, top, exterior, trimOnly = false, rich = false, interiorDado = false, plan, room, daylight } = opts;
  const ornate = !exterior && rich;
  const wallTop = !exterior && opts.wallCap !== undefined ? Math.min(top, opts.wallCap) : top;
  const houseHash = hashStr(plan.id);
  const extPlinth = EXT_PLINTH[houseHash % EXT_PLINTH.length]!;
  const extDado = opts.plainOnly ? "#b59d82" : EXT_DADO[houseHash % EXT_DADO.length]!;
  const extDadoH = base + 0.88;
  const extUpperBase = opts.plainOnly ? "#dfd3ba" : (opts.plaster || EXT_PLASTER[houseHash % EXT_PLASTER.length]!);
  const roomColors = !exterior ? roomWallPalette(plan, room, opts.plaster, !!opts.plainOnly) : undefined;
  const needCap = !trimOnly && !exterior && (opts.wallCap !== undefined || room?.unroofed || (wallTop - base <= 0.45));
  const extCap = !trimOnly && exterior && opts.wallCap !== undefined;

  ring.forEach(([x, z], i) => {
    const [u, v] = ring[(i + 1) % ring.length]!, len = Math.hypot(u - x, v - z);
    if (len < 0.005) return;
    const c = (u - x) / len, s = (v - z) / len;
    const p = (t: number, y: number, d = 0): Point3 => [x + t * c - d * s, y, z + t * s + d * c];
    const key = trimOnly ? id : id + "/wall/" + i;
    const depthTag = id + "/depth/" + i;
    const explicit = opts.materials?.[key];
    const paint = explicit ?? (exterior ? extUpperBase : opts.plaster);
    const thick = wallDepth(x, z, c, s, len, exterior, plan, room);
    const dBack = exterior ? thick : -thick;
    const inset = exterior || opts.wallCap !== undefined ? 0 : roomFace(x, z, c, s, len, plan.plot);
    // At a corner that points into the room both faces reach on to meet.
    const [q, r] = ring[(i + ring.length - 1) % ring.length]!, [e, f] = ring[(i + 2) % ring.length]!;
    const start = (x - q) * s - (z - r) * c < 0 ? inset : 0, end = c * (f - v) - s * (e - u) < 0 ? inset : 0;

    const shadeOf = (y0: number, y1: number): number => {
      if (exterior || !daylight || !room) return 0.91 + 0.08 * s;
      return daylight.wallShade(room.id, s, (y0 + y1) * 0.5, base, wallTop);
    };

    const band = (a: number, b: number, y: number, h: number, color: Material, out = 0): void => {
      const hi = Math.min(h, wallTop), d = inset + out;
      const l = a === 0 ? -start : a, n = b === len ? len + end : b;
      if (hi > y && b > a) m.face([p(l, y, d), p(n, y, d), p(n, hi, d), p(l, hi, d)], color, shadeOf(y, hi));
    };

    const topCap = (a: number, b: number): void => {
      if (b - a < 0.01) return;
      m.tag(depthTag);
      const capShade = exterior || !daylight || !room ? 0.86 : Math.max(0.54, daylight.room(room.id) * 0.88);
      if (exterior) {
        m.face([p(a, wallTop, 0), p(b, wallTop, 0), p(b, wallTop, dBack), p(a, wallTop, dBack)], capMasonry, capShade);
      } else {
        m.face([p(a, wallTop, dBack), p(b, wallTop, dBack), p(b, wallTop, 0), p(a, wallTop, 0)], capMasonry, capShade);
      }
      m.tag(key);
    };

    const jambsAndSoffit = (a: number, b: number, lintel: number): void => {
      const hi = Math.min(lintel, wallTop);
      if (hi <= base + 0.1 || b - a < 0.1) return;
      m.tag(depthTag);
      const jColor: Material = exterior ? (opts.hasEntryPiers ? extPlinth : sillStone) : (roomColors?.dado ?? paint);
      const jUpper: Material = exterior ? paint : (roomColors?.mid ?? paint);
      const jSplit = Math.min(hi, base + 0.92);
      const jShade = exterior ? 0.78 : Math.max(0.42, (daylight && room ? daylight.room(room.id) : 0.75) * 0.76);
      const drawJamb = (t: number, flip: boolean): void => {
        const q = (y0: number, y1: number, col: Material): void => {
          if (y1 <= y0) return;
          const pts: Point3[] = flip
            ? [p(t, y0, dBack), p(t, y0, 0), p(t, y1, 0), p(t, y1, dBack)]
            : [p(t, y0, 0), p(t, y0, dBack), p(t, y1, dBack), p(t, y1, 0)];
          m.face(pts, col, jShade);
        };
        q(base, jSplit, jColor);
        if (hi > jSplit) q(jSplit, hi, jUpper);
      };
      drawJamb(a, exterior);
      drawJamb(b, !exterior);
      // Lintel soffit (underside across the wall depth).
      const soffitPts: Point3[] = exterior
        ? [p(a, hi, 0), p(b, hi, 0), p(b, hi, dBack), p(a, hi, dBack)]
        : [p(a, hi, dBack), p(b, hi, dBack), p(b, hi, 0), p(a, hi, 0)];
      m.face(soffitPts, darkWood, jShade * 0.85);
      // Stone threshold strip across doorway thickness.
      const sillY = base + (exterior ? 0.022 : 0.016);
      const sillPts: Point3[] = exterior
        ? [p(a, sillY, dBack), p(b, sillY, dBack), p(b, sillY, 0), p(a, sillY, 0)]
        : [p(a, sillY, 0), p(b, sillY, 0), p(b, sillY, dBack), p(a, sillY, dBack)];
      m.face(sillPts, sillStone, jShade * 1.05);
      // Exterior timber lintel face trim on houses without full entryPiers.
      if (exterior && !opts.hasEntryPiers && hi + 0.14 <= wallTop) {
        m.face([p(a - 0.08, hi, -0.018), p(b + 0.08, hi, -0.018), p(b + 0.08, hi + 0.14, -0.018), p(a - 0.08, hi + 0.14, -0.018)], wood, 0.84);
      }
      m.tag(key);
    };

    const solid = (a: number, b: number): void => {
      if (b - a < 0.001) return;
      m.tag(key);
      if (trimOnly) {
        band(a, b, base + 0.84, base + 0.89, cream, -0.006);
        band(a, b, wallTop - 0.25, wallTop, wood, -0.018);
      } else if (exterior) {
        if (!base) band(a, b, base - 6.5, base + 0.22, extPlinth);
        band(a, b, base + (base ? 0 : 0.22), extDadoH, extDado);
        band(a, b, extDadoH, wallTop, paint);
      } else if (ornate && !explicit) {
        band(a, b, base, base + 0.15, dark);
        band(a, b, base + 0.15, base + 0.85, "#632b21");
        band(a, b, base + 0.85, base + 0.91, ivory);
        band(a, b, base + 0.91, base + 2.99, red);
        band(a, b, base + 2.99, wallTop, paint);
        if (wallTop > base + 3.22) band(a, b, base + 3.1, base + 3.21, wood, 0.008);
        const bays = Math.max(1, Math.round((b - a) / 1.52));
        for (let j = 0; j < bays && b - a > 0.64; j++) {
          const left = a + (b - a) * j / bays + 0.12, right = a + (b - a) * (j + 1) / bays - 0.12;
          band(left, right, base + 1.04, base + 2.84, "#e4b45c", 0.007);
          band(left + 0.033, right - 0.033, base + 1.08, base + 2.8, j % 2 ? "#c47437" : "#973322", 0.013);
          band(left - 0.1, left - 0.056, base + 0.91, base + 2.99, dark, 0.009);
        }
      } else if (!exterior && interiorDado && !explicit && roomColors && wallTop > base + 0.96) {
        band(a, b, base, base + 0.12, roomColors.socle);
        band(a, b, base + 0.12, base + 0.92, roomColors.dado);
        band(a, b, base + 0.92, base + 0.96, roomColors.fillet);
        if (roomColors.hasTripartite && wallTop > base + 2.68) {
          band(a, b, base + 0.96, base + 2.68, roomColors.mid);
          band(a, b, base + 2.68, base + 2.73, roomColors.fillet);
          band(a, b, base + 2.73, wallTop, roomColors.upper);
        } else {
          band(a, b, base + 0.96, wallTop, roomColors.mid);
        }
      } else {
        band(a, b, base, wallTop, paint);
      }
      if (needCap || extCap) topCap(a, b);
    };

    const cuts: [number, number][] = [];
    for (const [, , px, pz, w] of openings) {
      const t = (px - x) * c + (pz - z) * s, d = (pz - z) * c - (px - x) * s;
      if (Math.abs(d) > w / 2 + 0.18) continue;
      const half = Math.sqrt((w / 2 + 0.18) ** 2 - d * d);
      const a = Math.max(0, t - half), b = Math.min(len, t + half);
      if (a < b) cuts.push([a, b]);
    }
    let from = 0;
    for (const [a, b] of cuts.sort((l, r) => l[0] - r[0])) {
      if (b <= from) continue;
      solid(from, a);
      const cA = Math.max(a, from);
      if (!trimOnly) {
        const lintel = base + (exterior ? 2.72 : (opts.lintel ?? 2.56));
        m.tag(key);
        if (exterior && !base) band(cA, b, -6.5, 0, extPlinth);
        band(cA, b, lintel, wallTop, exterior ? paint : (roomColors?.upper ?? paint));
        if (!exterior && lintel + 0.14 <= wallTop) band(cA, b, lintel, lintel + 0.14, wood, 0.012);
        jambsAndSoffit(cA, b, lintel);
        if (needCap || extCap) topCap(cA, b);
      }
      from = b;
    }
    solid(from, len);
  });
}
