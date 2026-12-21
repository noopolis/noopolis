// Parsers and geometry helpers for baking Pompeii AD 79 from open PBMP / P-LOD (CC BY)
// and OpenStreetMap (ODbL) extracts into packages/registry/cities/pompeii/.
import { readFile } from "node:fs/promises";
import { insideRing, type CityProjection, type LatLon } from "@noopolis/model";
import type { BuildingUse, RoofShape, WayKind } from "../src/worlds/engines/street/layout/city-map-format.ts";

export type P = [number, number];

export interface PbmpEntity {
  id: string; label: string; desc: string; title: string; within: string;
  areaSqm: number; components: P[][]; ring: [number, number][]; // [lon, lat]
}

export interface OsmRawElement {
  type: "node" | "way" | "relation"; id: number; lat?: number; lon?: number;
  nodes?: number[]; members?: { type: string; ref: number; role: string }[]; tags?: Record<string, string>;
}

export interface OsmData {
  nodes: Map<number, [number, number]>; ways: Map<number, OsmRawElement>; elements: OsmRawElement[];
}

export interface BakedBuilding {
  rings: P[][]; use: BuildingUse; roof: RoofShape; heightDm: number; baseDm: number; year: number; name?: string;
}

export interface BakedWay {
  kind: WayKind; flags: number; layer: number; name?: string; widthDm: number; lanes: number; points: P[];
}

export const POMPEII_ORIGIN: LatLon = [40.75095, 14.4886];

export const REGIO_NAMES: Readonly<Record<string, { slug: string; name: string; district: string }>> = {
  r1: { slug: "regio-i", name: "Regio I (Via dell'Abbondanza)", district: "regio-i" },
  r2: { slug: "regio-ii", name: "Regio II (Amphitheatre & Vineyards)", district: "regio-ii" },
  r3: { slug: "regio-iii", name: "Regio III (Eastern Quarter)", district: "regio-ix" },
  r4: { slug: "regio-iv", name: "Regio IV (Porta Nola)", district: "regio-ix" },
  r5: { slug: "regio-v", name: "Regio V (Via di Nola North)", district: "regio-vi" },
  r6: { slug: "regio-vi", name: "Regio VI (Aristocratic Quarter)", district: "regio-vi" },
  r7: { slug: "regio-vii", name: "Regio VII (Forum & Baths)", district: "regio-vii" },
  r8: { slug: "regio-viii", name: "Regio VIII (Basilica & Theatres)", district: "regio-viii" },
  r9: { slug: "regio-ix", name: "Regio IX (Crossroads & Central Baths)", district: "regio-ix" },
};

// Attested Pompeii landmarks mapped from PBMP property ids to canonical names and heights (in decimetres).
export const PBMP_LANDMARKS: Readonly<Record<string, { name: string; use: BuildingUse; heightDm: number; roof: RoofShape }>> = {
  "r8-i2-p3": { name: "Western Municipal Hall", use: "civic", heightDm: 100, roof: "gabled" },
  "r8-i8-p10": { name: "Eastern Municipal Hall", use: "civic", heightDm: 100, roof: "gabled" },
  "r7-i7-p29": { name: "Forum Holitorium", use: "civic", heightDm: 100, roof: "gabled" },
  "r7-i8-p1": { name: "Forum of Pompeii", use: "civic", heightDm: 95, roof: "flat" },
  "r8-i1-p1": { name: "Basilica of Pompeii", use: "civic", heightDm: 135, roof: "gabled" },
  "r7-i7-p32": { name: "Temple of Apollo", use: "church", heightDm: 120, roof: "gabled" },
  "r7-i9-p1": { name: "Building of Eumachia", use: "civic", heightDm: 115, roof: "hipped" },
  "r7-i9-p8": { name: "Macellum", use: "civic", heightDm: 105, roof: "hipped" },
  "r7-i9-p2": { name: "Temple of the Genius Augusti", use: "church", heightDm: 95, roof: "gabled" },
  "r7-i9-p3": { name: "Sanctuary of the Public Lares", use: "church", heightDm: 95, roof: "gabled" },
  "r7-i4-p1": { name: "Temple of Fortuna Augusta", use: "church", heightDm: 105, roof: "gabled" },
  "r7-i1-p8": { name: "Stabian Baths", use: "civic", heightDm: 115, roof: "hipped" },
  "r7-i5-p2": { name: "Forum Baths", use: "civic", heightDm: 108, roof: "hipped" },
  "r2-i6-p1": { name: "Amphitheatre of Pompeii", use: "civic", heightDm: 155, roof: "flat" },
  "r2-i7-p9": { name: "Palaestra Grande", use: "civic", heightDm: 72, roof: "flat" },
  "r8-i7-p16": { name: "Quadriporticus of the Theatres", use: "civic", heightDm: 82, roof: "hipped" },
  "r8-i7-p28": { name: "Temple of Isis", use: "church", heightDm: 98, roof: "gabled" },
  "r8-i1-p3": { name: "Temple of Venus", use: "church", heightDm: 125, roof: "gabled" },
  "r8-i3-p32": { name: "Comitium", use: "civic", heightDm: 90, roof: "flat" },
  "r6-i12-p2": { name: "House of the Faun", use: "house", heightDm: 78, roof: "hipped" },
  "r6-i15-p1": { name: "House of the Vettii", use: "house", heightDm: 72, roof: "hipped" },
  "r1-i10-p4": { name: "House of the Menander", use: "house", heightDm: 74, roof: "hipped" },
  "r7-i1-p36": { name: "Bakery of Modestus", use: "works", heightDm: 64, roof: "gabled" },
  "r1-i6-p7": { name: "Fullonica of Stephanus", use: "works", heightDm: 68, roof: "gabled" },
  "r1-i8-p9": { name: "Thermopolium of Vetutius Placidus", use: "shop", heightDm: 62, roof: "gabled" },
  "r9-i11-p2": { name: "Caupona of Asellina", use: "shop", heightDm: 60, roof: "gabled" },
  "r9-i4-p5": { name: "Central Baths", use: "civic", heightDm: 96, roof: "flat" },
  "r8-i2-p23": { name: "Balneae et palaestra", use: "civic", heightDm: 92, roof: "hipped" },
  "r8-i7-p29": { name: "Area et porticus of Vibius Vinicus", use: "civic", heightDm: 78, roof: "gabled" },
  "r8-i7-p30": { name: "Triangular Forum", use: "civic", heightDm: 85, roof: "gabled" },
  "r5-i5-p3": { name: "House of the Gladiators", use: "civic", heightDm: 72, roof: "hipped" },
};

export const ONEWAY_STREETS = new Set([
  "Vicolo Storto", "Vicolo del Lupanare", "Vicolo del Balcone Pensile", "Vicolo del Panettiere",
  "Vicolo del Gallo", "Vicolo degli Scheletri", "Vicolo della Maschera", "Vicolo di Tesmo",
  "Vicolo di Modesto", "Vicolo del Fauno", "Vicolo del Labirinto", "Vicolo dei Vetti",
  "Vicolo di Cecilio Giocondo", "Vicolo del Menandro", "Vicolo del Citarista", "Vicolo di Eumachia",
  "Vicolo degli Augustali", "Vicolo di Narciso", "Vicolo delle Terme", "Vicolo della Fullonica",
  "Vicolo dei Soprastanti", "Vicolo del Conciapelle",
]);

export const PEDESTRIAN_STREETS = new Set([
  "Via del Foro", "Via Marina", "Piazzale dell'Anfiteatro", "Via dei Teatri",
  "Via del Tempio d'Iside", "Via delle Scuole", "Vicolo della Regina",
]);

export const MAIN_ARTERIES = new Set([
  "Via dell'Abbondanza", "Via Stabiana", "Via Nola", "Via della Fortuna",
  "Via delle Terme", "Via Consolare", "Via di Nocera", "Via Nocera",
  "Via del Vesuvio", "Via di Mercurio",
]);

/** Parses a Turtle double-quoted string literal for `predicate`, properly unescaping `\"`, `\\` and `\uXXXX`. */
export function parseTtlString(block: string, predicate: string): string {
  const escaped = predicate.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = block.match(new RegExp(`${escaped}\\s+"((?:\\\\.|[^"\\\\])*)"`));
  if (!match?.[1]) return "";
  try { return (JSON.parse(`"${match[1]}"`) as string).replace(/\s+/g, " ").trim(); }
  catch { return match[1].replace(/\\"/g, "\"").replace(/\\\\/g, "\\").replace(/\s+/g, " ").trim(); }
}

export async function parsePbmpTtl(filePath: string): Promise<PbmpEntity[]> {
  const txt = await readFile(filePath, "utf8");
  const blocks = txt.split(/\n(?=p-lod:)/).filter((b) => b.startsWith("p-lod:"));
  const out: PbmpEntity[] = [];
  for (const b of blocks) {
    const id = b.match(/^p-lod:(\S+)/)?.[1] ?? "";
    const label = parseTtlString(b, "rdfs:label");
    const desc = parseTtlString(b, "p-lod:description");
    const title = parseTtlString(b, "p-lod:plod-english-title");
    const within = b.match(/p-lod:spatially-within p-lod:(\S+)/)?.[1] ?? "";
    const areaSqm = Number(b.match(/p-lod:surface-area ([0-9.e+-]+)/)?.[1] ?? 0);
    const geoBlock = b.match(/p-lod:geojson\s+([\s\S]*?)\s*(?:;|\.\s*$)/)?.[1];
    if (!geoBlock) continue;
    const components: P[][] = [];
    let best: [number, number][] | undefined, bestArea = 0;
    for (const m of geoBlock.matchAll(/"((?:\\.|[^"])*)"/g)) {
      if (!m[1]) continue;
      try {
        const g = (JSON.parse(JSON.parse(`"${m[1]}"`) as string) as { geometry?: { type?: string; coordinates?: unknown } }).geometry;
        if (!g?.coordinates) continue;
        const polys = g.type === "Polygon" ? [g.coordinates as number[][][]] : g.type === "MultiPolygon" ? (g.coordinates as number[][][][]) : [];
        for (const poly of polys) {
          const outer = poly[0];
          if (!outer || outer.length < 3) continue;
          const ring = outer.map((c): [number, number] => [c[0] ?? 0, c[1] ?? 0]);
          components.push(ring);
          const area = Math.abs(ringArea2(ring));
          if (area > bestArea) { best = ring; bestArea = area; }
        }
      } catch { /* skip malformed geometry */ }
    }
    if (best) out.push({ id, label, desc, title, within, areaSqm, components, ring: best });
  }
  return out;
}

export async function loadOsmRaw(filePath: string): Promise<OsmData> {
  const raw = JSON.parse(await readFile(filePath, "utf8")) as { elements: OsmRawElement[] };
  const nodes = new Map<number, [number, number]>();
  const ways = new Map<number, OsmRawElement>();
  for (const el of raw.elements) {
    if (el.type === "node" && el.lon !== undefined && el.lat !== undefined) nodes.set(el.id, [el.lon, el.lat]);
    else if (el.type === "way") ways.set(el.id, el);
  }
  return { nodes, ways, elements: raw.elements };
}

export function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function ringArea2(ring: readonly P[]): number {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return sum / 2;
}

function segHit(a: P, b: P, c: P, d: P): P | null {
  const r0 = b[0] - a[0], r1 = b[1] - a[1], s0 = d[0] - c[0], s1 = d[1] - c[1], den = r0 * s1 - r1 * s0;
  if (Math.abs(den) < 1e-10) return null;
  const q0 = c[0] - a[0], q1 = c[1] - a[1], t = (q0 * s1 - q1 * s0) / den, u = (q0 * r1 - q1 * r0) / den;
  return t > 1e-6 && t < 1 - 1e-6 && u > 1e-6 && u < 1 - 1e-6 ? [a[0] + t * r0, a[1] + t * r1] : null;
}

export function ensureCCW(ring: readonly P[]): P[] {
  let clean: P[] = [...ring];
  for (let changed = true; changed && clean.length >= 3;) {
    changed = false;
    clean = clean.filter((p, i) => {
      const prev = clean[(i - 1 + clean.length) % clean.length]!;
      const keep = Math.hypot(p[0] - prev[0], p[1] - prev[1]) > 0.05;
      if (!keep) changed = true;
      return keep;
    });
    for (let i = 0; i < clean.length && clean.length >= 3; i++) {
      const prev = clean[(i - 1 + clean.length) % clean.length]!, next = clean[(i + 1) % clean.length]!;
      if (Math.hypot(prev[0] - next[0], prev[1] - next[1]) <= 0.05) {
        clean.splice(i, 1); changed = true; break;
      }
    }
  }
  for (let pass = 0; pass < 4 && clean.length >= 4; pass++) {
    let fixed = false;
    for (let i = 0; i < clean.length && !fixed; i++) {
      const a = clean[i]!, b = clean[(i + 1) % clean.length]!;
      for (let j = i + 2; j < clean.length; j++) {
        if (i === 0 && j === clean.length - 1) continue;
        const hit = segHit(a, b, clean[j]!, clean[(j + 1) % clean.length]!);
        if (!hit) continue;
        const l1: P[] = [hit, ...clean.slice(i + 1, j + 1)];
        const l2: P[] = [hit, ...clean.slice(j + 1), ...clean.slice(0, i + 1)];
        clean = Math.abs(ringArea2(l1)) >= Math.abs(ringArea2(l2)) ? l1 : l2;
        fixed = true; break;
      }
    }
    if (!fixed) break;
  }
  if (clean.length < 3) return [];
  return ringArea2(clean) < 0 ? clean.reverse() : clean;
}

function dpChain(pts: readonly P[], a: number, b: number, tol: number, out: P[]): void {
  const pa = pts[a]!, pb = pts[b]!, dx = pb[0] - pa[0], dz = pb[1] - pa[1], l2 = dx * dx + dz * dz;
  let bestD = -1, bestI = -1;
  for (let i = a + 1; i < b; i++) {
    const p = pts[i]!, t = l2 > 1e-12 ? Math.max(0, Math.min(1, ((p[0] - pa[0]) * dx + (p[1] - pa[1]) * dz) / l2)) : 0;
    const d = Math.hypot(p[0] - (pa[0] + dx * t), p[1] - (pa[1] + dz * t));
    if (d > bestD) { bestD = d; bestI = i; }
  }
  if (bestD > tol && bestI >= 0) { dpChain(pts, a, bestI, tol, out); dpChain(pts, bestI, b, tol, out); }
  else out.push(pa);
}

export function simplifyRing(ring: readonly P[], tolerance = 0.04): P[] {
  const clean = ensureCCW(ring);
  if (clean.length <= 4) return clean;
  let i0 = 0, i1 = 1, best = -1;
  for (let i = 0; i < clean.length; i++) {
    for (let j = i + 1; j < clean.length; j++) {
      const d = (clean[i]![0] - clean[j]![0]) ** 2 + (clean[i]![1] - clean[j]![1]) ** 2;
      if (d > best) { best = d; i0 = i; i1 = j; }
    }
  }
  const c1 = clean.slice(i0, i1 + 1), c2 = [...clean.slice(i1), ...clean.slice(0, i0 + 1)], out: P[] = [];
  dpChain(c1, 0, c1.length - 1, tolerance, out);
  dpChain(c2, 0, c2.length - 1, tolerance, out);
  return out.length >= 3 ? ensureCCW(out) : clean;
}

export function centroid(ring: readonly P[]): P {
  let x = 0, z = 0;
  for (const [px, pz] of ring) { x += px; z += pz; }
  return ring.length ? [x / ring.length, z / ring.length] : [0, 0];
}

export function projectLonLatRing(ring: readonly [number, number][], proj: CityProjection): P[] {
  return ring.map(([lon, lat]) => proj.point([lat, lon]));
}

export function pbmpUseAndHeight(entity: PbmpEntity): { use: BuildingUse; heightDm: number; roof: RoofShape } {
  const seed = hashStr(entity.id);
  const d = entity.desc.toLowerCase();
  if (d.includes("temple")) return { use: "church", heightDm: 90 + (seed % 25), roof: "gabled" };
  if (d.includes("public")) return { use: "civic", heightDm: 82 + (seed % 32), roof: "hipped" };
  if (d.includes("guild")) return { use: "civic", heightDm: 78 + (seed % 22), roof: "hipped" };
  if (d.includes("supply")) return { use: "works", heightDm: 65, roof: "flat" };
  if (d.includes("workshop")) return { use: "works", heightDm: 56 + (seed % 18), roof: "gabled" };
  if (d.includes("entertainment") || (d.includes("shop") && !d.includes("private"))) {
    return { use: "shop", heightDm: 52 + (seed % 20), roof: "gabled" };
  }
  // Private domus: 1 to 2 storeys (5.4 m to 7.8 m, taller for large aristocratic domus).
  const tall = entity.areaSqm > 420 ? 64 + (seed % 16) : 54 + (seed % 18);
  return { use: "house", heightDm: tall, roof: entity.areaSqm > 350 ? "hipped" : "gabled" };
}

// Builds continuous mitered fortification wall curtains along the city perimeter, breaking cleanly only at
// the 7 city gates and abutting the 12 wall towers with zero gaps between consecutive wall spans.
export function buildFortificationWalls(
  wallRing: readonly P[],
  gatePoints: readonly P[],
  towerCentres: readonly P[],
): BakedBuilding[] {
  const halfThick = 0.72; // ~3.45 m thick Campanian double-curtain agger wall
  // 1. Subdivide wallRing at ~4-unit steps so gate and tower clearances cut cleanly without long missing chords.
  const dense: P[] = [];
  for (let i = 0; i < wallRing.length; i++) {
    const a = wallRing[i]!, b = wallRing[(i + 1) % wallRing.length]!, steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4));
    for (let s = 0; s < steps; s++) { const t = s / steps; dense.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  const blocked = (p: P): boolean =>
    gatePoints.some((g) => Math.hypot(p[0] - g[0], p[1] - g[1]) < 3.4) ||
    towerCentres.some((t) => Math.hypot(p[0] - t[0], p[1] - t[1]) < 2.2);

  // 2. Collect continuous open runs of unblocked perimeter vertices (wrapping around index 0 seamlessly).
  const firstBlocked = dense.findIndex(blocked);
  const ordered = firstBlocked >= 0 ? [...dense.slice(firstBlocked), ...dense.slice(0, firstBlocked)] : dense;
  const runs: P[][] = [];
  let current: P[] = [];
  for (const pt of ordered) {
    if (blocked(pt)) { if (current.length >= 2) runs.push(current); current = []; }
    else current.push(pt);
  }
  if (current.length >= 2) runs.push(current);

  // 3. Emit continuous mitered ribbon polygons along each run (zero shrink, exact shared cross-section vertices).
  const walls: BakedBuilding[] = [];
  const miterOffset = (pts: readonly P[], idx: number): [P, P] => {
    const p = pts[idx]!, prev = idx > 0 ? pts[idx - 1]! : p, next = idx + 1 < pts.length ? pts[idx + 1]! : p;
    const segN = (a: P, b: P): P => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return l > 1e-6 ? [-(b[1] - a[1]) / l, (b[0] - a[0]) / l] : [0, 0]; };
    const n0 = idx > 0 ? segN(prev, p) : segN(p, next), n1 = idx + 1 < pts.length ? segN(p, next) : segN(prev, p);
    let mx = n0[0] + n1[0], mz = n0[1] + n1[1];
    const mLen = Math.hypot(mx, mz);
    if (mLen < 1e-4) { mx = n0[0]; mz = n0[1]; } else { mx /= mLen; mz /= mLen; }
    const scale = halfThick / Math.max(0.55, mx * n0[0] + mz * n0[1]);
    return [[p[0] - mx * scale, p[1] - mz * scale], [p[0] + mx * scale, p[1] + mz * scale]];
  };

  for (const run of runs) {
    const offsets = run.map((_, i) => miterOffset(run, i));
    // Emit joined non-overlapping quads sharing exact mitered cross-sections (0 gap, 0 overlap, convex quads).
    for (let i = 0; i + 1 < run.length; i++) {
      const [l0, r0] = offsets[i]!, [l1, r1] = offsets[i + 1]!, poly = ensureCCW([l0, l1, r1, r0]);
      if (poly.length >= 3 && Math.abs(ringArea2(poly)) > 0.2) {
        walls.push({ rings: [poly], use: "ruin", roof: "flat", heightDm: 78, baseDm: 0, year: 79 });
      }
    }
  }
  return walls;
}

// Generates inferred insula parcels and projected alleys inside unexcavated northern/eastern regions
// (Regiones III, IV, V and northern IX) aligned to Pompeii's ~21 deg ancient urban grid.
export function buildUnexcavatedInfill(
  wallRing: readonly P[],
  existingBoxes: readonly (readonly [number, number, number, number])[],
  unexcavatedRegions: readonly (readonly P[])[],
): { buildings: BakedBuilding[]; ways: BakedWay[]; gardens: P[][] } {
  const buildings: BakedBuilding[] = [];
  const ways: BakedWay[] = [];
  const gardens: P[][] = [];
  // Pompeii's eastern grid axis: ~22.5 degrees counter-clockwise from east.
  const angle = -22.5 * (Math.PI / 180), ux = Math.cos(angle), uz = Math.sin(angle), vx = -uz, vz = ux;
  const toWorld = (u: number, v: number): P => [u * ux + v * vx, u * uz + v * vz];
  const insideUnexcavated = (p: P): boolean => insideRing(p, wallRing) && unexcavatedRegions.some((r) => insideRing(p, r));
  const hitsExisting = (box: readonly [number, number, number, number]): boolean =>
    existingBoxes.some((e) => box[0] < e[1] + 1.6 && box[1] > e[0] - 1.6 && box[2] < e[3] + 1.6 && box[3] > e[2] - 1.6);

  // Insula pitch: ~19 units E-W (~45 m) x ~28 units N-S (~67 m), with 2.4 unit (~5.8 m) streets.
  const pitchU = 20, pitchV = 28, streetW = 2.6;
  const minU = -140, maxU = 240, minV = -220, maxV = 120;

  for (let iu = Math.floor(minU / pitchU); iu <= Math.ceil(maxU / pitchU); iu++) {
    for (let iv = Math.floor(minV / pitchV); iv <= Math.ceil(maxV / pitchV); iv++) {
      const u0 = iu * pitchU + streetW / 2, u1 = (iu + 1) * pitchU - streetW / 2;
      const v0 = iv * pitchV + streetW / 2, v1 = (iv + 1) * pitchV - streetW / 2;
      const blockSeed = hashStr(`infill-${iu}-${iv}`);

      // Subdivide each insula into 2 x 3 courtyard domus / taberna lots (or a market garden in eastern Regio III).
      const cols = 2, rows = 3;
      const du = (u1 - u0) / cols, dv = (v1 - v0) / rows;
      let placedInBlock = false;
      for (let c = 0; c < cols; c++) {
        for (let r = 0; r < rows; r++) {
          const lu0 = u0 + c * du + 0.25, lu1 = u0 + (c + 1) * du - 0.25;
          const lv0 = v0 + r * dv + 0.25, lv1 = v0 + (r + 1) * dv - 0.25;
          const corners = [toWorld(lu0, lv0), toWorld(lu1, lv0), toWorld(lu1, lv1), toWorld(lu0, lv1)];
          const ctr = centroid(corners);
          // Keep generous margin inside walls for pomerium ring road.
          if (!corners.every(insideUnexcavated)) continue;
          const marginOk = [[-4.5, 0], [4.5, 0], [0, -4.5], [0, 4.5]].every(([dx, dz]) =>
            insideRing([ctr[0] + dx!, ctr[1] + dz!], wallRing));
          if (!marginOk) continue;
          let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
          for (const [px, pz] of corners) { x0 = Math.min(x0, px); x1 = Math.max(x1, px); z0 = Math.min(z0, pz); z1 = Math.max(z1, pz); }
          if (hitsExisting([x0, x1, z0, z1])) continue;
          placedInBlock = true;
          const lotSeed = hashStr(`lot-${iu}-${iv}-${c}-${r}`);
          // ~14% of eastern lots are Roman market gardens / vineyards (horti).
          if (iu > 4 && lotSeed % 7 === 0) { gardens.push(ensureCCW(corners)); continue; }
          const poly = ensureCCW(corners), isShop = r === 0 && lotSeed % 3 === 0;
          buildings.push({
            rings: [poly], use: isShop ? "shop" : lotSeed % 8 === 0 ? "works" : "house",
            roof: isShop ? "gabled" : "hipped", heightDm: isShop ? 54 + (lotSeed % 14) : 58 + (lotSeed % 18), baseDm: 0, year: 79,
          });
        }
      }
      if (placedInBlock) {
        const a = toWorld(iu * pitchU, iv * pitchV), b = toWorld(iu * pitchU, (iv + 1) * pitchV), cPt = toWorld((iu + 1) * pitchU, iv * pitchV);
        if (insideUnexcavated(a) && insideUnexcavated(b)) ways.push({ kind: "street", flags: (blockSeed % 2 ? 4 : 0) | 64 | 128, layer: 0, widthDm: 28, lanes: 1, points: [a, b] });
        if (insideUnexcavated(a) && insideUnexcavated(cPt)) ways.push({ kind: "street", flags: 64 | 128, layer: 0, widthDm: 30, lanes: 1, points: [a, cPt] });
      }
    }
  }
  return { buildings, ways, gardens };
}
