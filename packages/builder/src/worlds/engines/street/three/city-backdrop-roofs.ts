// Data-driven roof resolver and platform/mansard ("Berliner Dach") roof builder for real cities whose city.json
// declares `roofs` rules and per-typology roof styles. Cities without `roofs` rules (Amsterdam, Florence, Paris,
// Tokyo) bypass this module so their geometry remains byte-identical.
import type { RoofStyle } from "@noopolis/model";
import { inFootprint } from "../../../shared/layout/footprint-geometry.ts";
import type { Point2 } from "../../../shared/layout/street-paths-graph.ts";
import type { MapBuilding } from "../layout/city-map-data.ts";
import { typologyOf } from "../layout/city-map-homes.ts";
import { cityById, type City } from "../layout/city-registry.ts";
import { BERLIN_ROOF_SKIN, type CityRoofSkin } from "../layout/skin-berlin.ts";
import { rgb, wallLight, type BackdropSink, type Rgb } from "./city-backdrop-sink.ts";

/** A steep perimeter slope rising from `eave` to a flat top deck (`top`) behind it: Berliner Dach or hipped roof. */
export interface PlatformRoof {
  eave: number;
  top: number;
  inset: number;
  deck: Rgb;
  dormers: boolean;
  dormerWall: Rgb;
  dormerCap: Rgb;
  dormerGlass: Rgb;
}

export interface DataDrivenRoof {
  kind: "flat" | "gable" | "spire" | "platform";
  roof: Rgb;
  platform?: PlatformRoof;
  steep?: boolean;
}

interface CompiledRoofSkin {
  berlinerSlope: readonly Rgb[];
  berlinerDeck: readonly Rgb[];
  flat: readonly Rgb[];
  church: readonly Rgb[];
  civicPitched: readonly Rgb[];
  dormerWall: Rgb;
  dormerCap: Rgb;
  dormerGlass: Rgb;
}

const compileSkin = (skin: CityRoofSkin): CompiledRoofSkin => ({
  berlinerSlope: skin.berlinerSlope.map(rgb),
  berlinerDeck: skin.berlinerDeck.map(rgb),
  flat: skin.flat.map(rgb),
  church: skin.church.map(rgb),
  civicPitched: skin.civicPitched.map(rgb),
  dormerWall: rgb(skin.dormerWall),
  dormerCap: rgb(skin.dormerCap),
  dormerGlass: rgb(skin.dormerGlass),
});

const ROOF_SKINS: Readonly<Record<string, CompiledRoofSkin>> = {
  berlin: compileSkin(BERLIN_ROOF_SKIN),
};

const pick = (colors: readonly Rgb[], seed: number): Rgb => colors[seed % colors.length]!;
const POINTED = new Set(["pyramidal", "dome", "round"]);
const GABLED = new Set(["gabled", "gambrel", "skillion"]);

const ringArea = (ring: readonly Point2[]): number => {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i]!, q = ring[(i + 1) % ring.length]!;
    sum += p[0] * q[1] - q[0] * p[1];
  }
  return sum / 2;
};

function cityWithRoofs(cityId: string): City | undefined {
  try {
    const city = cityById(cityId);
    return city.definition.roofs ? city : undefined;
  } catch {
    return undefined;
  }
}

function resolveStyle(city: City, building: MapBuilding, outline: MapBuilding): RoofStyle | "spire" {
  const { roof } = building;
  if (roof !== "unknown") {
    if (roof === "flat") return "flat";
    if (POINTED.has(roof)) return "spire";
    if (roof === "mansard") return "berliner-dach";
    if (roof === "hipped") return "hipped";
    if (GABLED.has(roof)) return building.rings.length === 1 ? "gabled" : "hipped";
  }
  const rules = city.definition.roofs;
  if (!rules) return "flat";
  const year = outline.year >= 1200 ? outline.year : 0;
  if (rules.historicBefore !== undefined && rules.historicRoof && year > 0 && year < rules.historicBefore && building.use !== "church") {
    return rules.historicRoof;
  }
  if (rules.typologyUses?.includes(building.use)) {
    const typo = typologyOf(city, outline);
    if (typo?.roof) return typo.roof;
  }
  return rules.byUse?.[building.use] ?? "flat";
}

function slopePalette(skin: CompiledRoofSkin, use: string): readonly Rgb[] {
  if (use === "church") return skin.church;
  if (use === "civic") return skin.civicPitched;
  return skin.berlinerSlope;
}

const dynamicRoofSkins = new Map<string, CompiledRoofSkin>();

function roofSkinFor(city: City): CompiledRoofSkin {
  const pal = city.definition.palette;
  if (pal) {
    const cached = dynamicRoofSkins.get(city.id);
    if (cached) return cached;
    const compiled = compileSkin({
      berlinerSlope: pal.roofs.pitched,
      berlinerDeck: pal.roofs.flat,
      flat: pal.roofs.flat,
      church: pal.roofs.temple ?? pal.roofs.pitched,
      civicPitched: pal.roofs.pitched,
      dormerWall: pal.walls.plaster[0]!,
      dormerCap: pal.roofs.pitched[0]!,
      dormerGlass: pal.detail.wood,
    });
    dynamicRoofSkins.set(city.id, compiled);
    return compiled;
  }
  return ROOF_SKINS[city.definition.skin] ?? ROOF_SKINS["berlin"]!;
}

/** Resolves a building's roof style and colours from `city.json` and skin palettes, or undefined for legacy cities. */
export function resolveDataDrivenRoof(
  cityId: string,
  building: MapBuilding,
  outline: MapBuilding,
  floor: number,
  top: number,
  size: number,
  seed: number,
): DataDrivenRoof | undefined {
  const city = cityWithRoofs(cityId);
  if (!city) return undefined;
  const skin = roofSkinFor(city);
  if (building.use === "houseboat") return { kind: "flat", roof: pick(skin.flat, seed >>> 5) };
  const height = top - floor;
  const style = resolveStyle(city, building, outline);
  const pitchedBlock = style === "berliner-dach" || style === "mansard" || style === "hipped";
  if (style === "flat" || ((height < 1.8 || size < 3.5) && !pitchedBlock)) {
    return { kind: "flat", roof: pick(skin.flat, seed >>> 5) };
  }
  const pitchedColor = pick(slopePalette(skin, building.use), seed >>> 5);
  if (style === "spire") {
    return { kind: "spire", roof: pitchedColor };
  }
  if (style === "gabled") {
    if (building.rings.length === 1 && size < 420) {
      return { kind: "gable", roof: pitchedColor, steep: building.use === "church" || outline !== building };
    }
    // Wide or courtyard-ring buildings with gabled style fall through to hipped platform.
  }
  if (style === "berliner-dach" || style === "mansard") {
    const rise = Math.min(1.4, Math.max(0.75, height * 0.24));
    const inset = Math.min(0.95, Math.max(0.55, rise * 0.65));
    const deck = pick(skin.berlinerDeck, seed >>> 7);
    return {
      kind: "platform",
      roof: pitchedColor,
      platform: {
        eave: top - rise,
        top,
        inset,
        deck,
        dormers: building.use === "house" || building.use === "shop",
        dormerWall: skin.dormerWall,
        dormerCap: skin.dormerCap,
        dormerGlass: skin.dormerGlass,
      },
    };
  }
  // Hipped roof on arbitrary footprints (including courtyard blocks and civic halls).
  const rise = Math.min(1.6, Math.max(0.7, height * 0.22));
  const inset = Math.min(1.6, Math.max(0.85, rise * 1.1));
  return {
    kind: "platform",
    roof: pitchedColor,
    platform: {
      eave: top - rise,
      top,
      inset,
      deck: pitchedColor,
      dormers: false,
      dormerWall: skin.dormerWall,
      dormerCap: skin.dormerCap,
      dormerGlass: skin.dormerGlass,
    },
  };
}

interface RingEdge {
  a: Point2;
  b: Point2;
  length: number;
  ux: number;
  uz: number;
  nx: number;
  nz: number;
  inset: number;
}

function buildRingEdges(
  ring: readonly Point2[],
  area: number,
  ri: number,
  coveredOuter: Uint8Array | undefined,
  platform: PlatformRoof,
): RingEdge[] {
  const edges: RingEdge[] = [];
  const baseInset = ri === 0 ? platform.inset : platform.inset * 0.52;
  const sign = (area >= 0 ? 1 : -1) * (ri === 0 ? 1 : -1);
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
    const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
    const ux = length > 1e-6 ? dx / length : 1, uz = length > 1e-6 ? dz / length : 0;
    const nx = uz * sign, nz = -ux * sign;
    const isCovered = ri === 0 && coveredOuter ? coveredOuter[i] === 1 : false;
    edges.push({ a, b, length, ux, uz, nx, nz, inset: isCovered ? 0 : baseInset });
  }
  return edges;
}

function insetRing(
  ring: readonly Point2[],
  edges: readonly RingEdge[],
  origArea: number,
  rings: readonly (readonly Point2[])[],
  ri: number,
  scale: number,
): Point2[] | null {
  const n = edges.length;
  if (n < 3) return null;
  const checkInside = rings.length > 1 || n > 4;
  const out: Point2[] = [];
  for (let i = 0; i < n; i++) {
    const prev = edges[(i - 1 + n) % n]!, curr = edges[i]!;
    const d0 = prev.inset * scale, d1 = curr.inset * scale;
    if (d0 === 0 && d1 === 0) {
      out.push(curr.a);
      continue;
    }
    const in0x = -prev.nx, in0z = -prev.nz, in1x = -curr.nx, in1z = -curr.nz;
    const det = in0x * in1z - in0z * in1x;
    let dx: number, dz: number;
    if (Math.abs(det) > 0.14) {
      dx = (d0 * in1z - d1 * in0z) / det;
      dz = (in0x * d1 - in1x * d0) / det;
      const maxMiter = Math.max(d0, d1) * 1.65, mag = Math.hypot(dx, dz);
      if (mag > maxMiter && mag > 1e-6) {
        dx = (dx / mag) * maxMiter;
        dz = (dz / mag) * maxMiter;
      }
    } else {
      dx = (in0x * d0 + in1x * d1) * 0.5;
      dz = (in0z * d0 + in1z * d1) * 0.5;
    }
    const q: Point2 = [curr.a[0] + dx, curr.a[1] + dz];
    if (checkInside && !inFootprint(q, rings)) return null;
    out.push(q);
  }
  void ring;
  const nextArea = Math.abs(ringArea(out));
  if (ri === 0 && (nextArea < origArea * 0.08 || nextArea >= origArea * 1.001)) return null;
  if (ri > 0 && nextArea <= origArea * 0.999) return null;
  for (let i = 0; i < n; i++) {
    const e = edges[i]!, qa = out[i]!, qb = out[(i + 1) % n]!;
    if (e.length < 0.05) continue;
    const dot = (qb[0] - qa[0]) * e.ux + (qb[1] - qa[1]) * e.uz;
    if (dot <= 0.02) return null;
  }
  return out;
}

function drawDormers(sink: BackdropSink, e: RingEdge, platform: PlatformRoof, inset: number): void {
  const rise = platform.top - platform.eave;
  const count = Math.min(3, Math.max(1, Math.floor(e.length / 5.2)));
  const step = e.length / count;
  const dw = Math.min(0.62, step * 0.26), halfW = dw / 2;
  const dh = Math.min(0.68, rise * 0.56);
  const y0 = platform.eave + rise * 0.16, y1 = y0 + dh;
  const frontIn = inset * 0.24, backIn = Math.min(inset * 0.92, frontIn + dh * (inset / Math.max(0.2, rise)) + 0.12);
  const faceLight = wallLight(e.nx, e.nz);
  const pt = (along: number, depthIn: number, y: number): readonly [number, number, number] => [
    e.a[0] + e.ux * along - e.nx * depthIn,
    y,
    e.a[1] + e.uz * along - e.nz * depthIn,
  ];
  for (let k = 0; k < count; k++) {
    const mid = (k + 0.5) * step;
    if (mid - halfW < 0.45 || mid + halfW > e.length - 0.45) continue;
    const fl0 = pt(mid - halfW, frontIn, y0), fr0 = pt(mid + halfW, frontIn, y0);
    const fl1 = pt(mid - halfW, frontIn, y1), fr1 = pt(mid + halfW, frontIn, y1);
    const bl1 = pt(mid - halfW, backIn, y1 + 0.04), br1 = pt(mid + halfW, backIn, y1 + 0.04);
    // Lean 4-triangle Berliner Schleppgaube: front window quad and overhanging zinc cap.
    sink.triangle(fl0, fr0, fr1, platform.dormerGlass, faceLight);
    sink.triangle(fl0, fr1, fl1, platform.dormerGlass, faceLight);
    sink.triangle(fl1, fr1, br1, platform.dormerCap, 0.96);
    sink.triangle(fl1, br1, bl1, platform.dormerCap, 0.96);
  }
}

/** Draws a Berliner Dach or hipped platform roof with party-wall continuity and optional street dormers. */
export function drawPlatformRoof<S extends { building: MapBuilding; top: number; group: number; wall: Rgb; roof: Rgb; platform?: PlatformRoof }>(
  sink: BackdropSink,
  shell: S,
  coveredOuter?: Uint8Array,
): void {
  const platform = shell.platform;
  if (!platform) return;
  const rings = shell.building.rings;
  const ringAreas = rings.map(ringArea);
  const allEdges = rings.map((ring, ri) => buildRingEdges(ring, ringAreas[ri]!, ri, coveredOuter, platform));
  let chosenScale = 0;
  let insetRings: Point2[][] | null = null;
  for (const scale of [1, 0.6, 0.35]) {
    const candidate: Point2[][] = [];
    let ok = true;
    for (let ri = 0; ri < rings.length; ri++) {
      const next = insetRing(rings[ri]!, allEdges[ri]!, Math.abs(ringAreas[ri]!), rings, ri, scale);
      if (!next) {
        ok = false;
        break;
      }
      candidate.push(next);
    }
    if (ok && candidate.length === rings.length) {
      chosenScale = scale;
      insetRings = candidate;
      break;
    }
  }
  // Watertight fallback for narrow slivers where insetting folds: close vertical band and cap flat.
  if (!insetRings) {
    for (const edges of allEdges) {
      for (const e of edges) {
        const light = wallLight(e.nx, e.nz) * 0.92;
        const a0 = [e.a[0], platform.eave, e.a[1]] as const, b0 = [e.b[0], platform.eave, e.b[1]] as const;
        const b1 = [e.b[0], platform.top, e.b[1]] as const, a1 = [e.a[0], platform.top, e.a[1]] as const;
        sink.triangle(a0, b0, b1, shell.wall, light);
        sink.triangle(a0, b1, a1, shell.wall, light);
      }
    }
    sink.polygon(rings, platform.top, platform.deck);
    return;
  }
  const allowDormers = platform.dormers && Math.abs(ringAreas[0] ?? 0) >= 16;
  for (let ri = 0; ri < allEdges.length; ri++) {
    const edges = allEdges[ri]!, inner = insetRings[ri]!;
    for (let i = 0; i < edges.length; i++) {
      const e = edges[i]!, qa = inner[i]!, qb = inner[(i + 1) % inner.length]!;
      const a0 = [e.a[0], platform.eave, e.a[1]] as const, b0 = [e.b[0], platform.eave, e.b[1]] as const;
      const b1 = [qb[0], platform.top, qb[1]] as const, a1 = [qa[0], platform.top, qa[1]] as const;
      if (e.inset > 0) {
        const light = 0.92 * wallLight(e.nx, e.nz);
        sink.triangle(a0, b0, b1, shell.roof, light);
        sink.triangle(a0, b1, a1, shell.roof, light);
        if (allowDormers && ri === 0 && e.length >= 3.6) {
          drawDormers(sink, e, platform, e.inset * chosenScale);
        }
      } else {
        const light = 0.9 * wallLight(e.nx, e.nz);
        sink.triangle(a0, b0, b1, shell.wall, light);
        sink.triangle(a0, b1, a1, shell.wall, light);
      }
    }
  }
  if (insetRings.length === 1 && insetRings[0]!.length === 4) {
    const [p0, p1, p2, p3] = insetRings[0]!;
    const a = [p0![0], platform.top, p0![1]] as const, b = [p1![0], platform.top, p1![1]] as const;
    const c = [p2![0], platform.top, p2![1]] as const, d = [p3![0], platform.top, p3![1]] as const;
    sink.triangle(a, b, c, platform.deck, 1);
    sink.triangle(a, c, d, platform.deck, 1);
  } else {
    sink.polygon(insetRings, platform.top, platform.deck);
  }
}
