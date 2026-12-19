// Procedural AD 320 Roman urban fabric generator:
// 1) Explicit named courtyard domus parcels for all 6 senatorial/priestly domus households and tall street-fronting
//    insulae for all 10 insula households, guaranteed clear of monuments, roads, squares and the Tiber.
// 2) Dense, tight street-fronting insula ribbons (4 to 6 floors, 15 to 21 m eaves, 0.15 m party-wall spacing,
//    broken by narrow 3 m angiportus alleys) along every attested Subura, Velabrum, Quirinal, Campus and
//    Transtiberim street, plus contiguous multi-lot city blocks behind them.
// 3) Courtyard domus (2 storeys, central peristyle/atrium hole) on Oppian, Caelian, Aventine, Carinae and Quirinal.
// 4) Mediterranean pines/cypresses, street fire braziers and stepping-stone crossings.
import type { CityProjection } from "@noopolis/model";
import { footprintOverlap } from "../src/worlds/shared/layout/footprint-overlap.ts";
import { CITY_UNIT, WAY_BRIDGE, type FurnitureKind } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { pointInPolygon, type P } from "./city-map-geometry.ts";
import { courtyardRings, metres, rectRing, type RawBuilding } from "./city-map-bake-rome-monuments.ts";
import type { RawCover, RawWay } from "./city-map-bake-rome-streets.ts";

interface Zone {
  id: string;
  bounds: [s: number, w: number, n: number, e: number];
  bearingDeg: number;
  kind: "insula" | "domus" | "horrea";
}

interface HouseholdParcel {
  name: string;
  lat: number;
  lon: number;
  wM: number;
  dM: number;
  bearingDeg: number;
  kind: "domus" | "insula";
  heightM: number;
}

// Deterministic hash PRNG so the baked map is 100% reproducible.
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function boxOf(ring: readonly P[]): [number, number, number, number] {
  let l = Infinity, r = -Infinity, n = Infinity, f = -Infinity;
  for (const [x, z] of ring) {
    if (x < l) l = x; if (x > r) r = x;
    if (z < n) n = z; if (z > f) f = z;
  }
  return [l, r, n, f];
}

function distToSeg(p: P, a: P, b: P): number {
  const dx = b[0] - a[0], dz = b[1] - a[1], len2 = dx * dx + dz * dz;
  const t = len2 > 1e-9 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / len2)) : 0;
  return Math.hypot(p[0] - (a[0] + dx * t), p[1] - (a[1] + dz * t));
}

function nearWays(ring: readonly P[], ways: readonly RawWay[], padUnits: number): boolean {
  const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length;
  const cz = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  // Also test edge midpoints so long lots never intrude across narrow streets.
  const samples: P[] = [[cx, cz], ...ring];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
    samples.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
  }
  for (const w of ways) {
    const clear = metres((w.widthM ?? 7) * 0.5) + padUnits;
    for (let i = 0; i + 1 < w.points.length; i++) {
      const a = w.points[i]!, b = w.points[i + 1]!;
      for (const s of samples) if (distToSeg(s, a, b) < clear) return true;
    }
  }
  return false;
}

function inWater(ring: readonly P[], water: readonly P[][][]): boolean {
  const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length;
  const cz = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  for (const s of [[cx, cz] as P, ...ring]) {
    for (const rings of water) {
      const outer = rings[0];
      if (!outer || !pointInPolygon(s, outer)) continue;
      const onIsland = rings.slice(1).some((hole) => pointInPolygon(s, hole));
      if (!onIsland) return true;
    }
  }
  return false;
}

// All 16 named Roman households anchored explicitly: 6 courtyard senatorial/priestly domus + 10 street-front insulae.
const HOUSEHOLD_PARCELS: readonly HouseholdParcel[] = [
  // 6 Senatorial & Priestly Courtyard Domus (2 storeys, central peristyle/atrium courtyard hole, 9.2-10.6 m)
  { name: "Domus of the Valerii", lat: 41.8971, lon: 12.4851, wM: 30, dM: 25, bearingDeg: 32, kind: "domus", heightM: 10.2 },
  { name: "Domus of the Ceionii", lat: 41.8938, lon: 12.4816, wM: 28, dM: 24, bearingDeg: 22, kind: "domus", heightM: 9.8 },
  { name: "House of the Capitoline Priests", lat: 41.8973, lon: 12.4864, wM: 28, dM: 24, bearingDeg: 30, kind: "domus", heightM: 9.6 },
  { name: "Domus of the Aurelii", lat: 41.8907, lon: 12.4964, wM: 31, dM: 26, bearingDeg: 18, kind: "domus", heightM: 10.4 },
  { name: "Domus of the Anicii", lat: 41.8855, lon: 12.4930, wM: 30, dM: 25, bearingDeg: -6, kind: "domus", heightM: 10.2 },
  { name: "Domus of the Palatine Clerks", lat: 41.8899, lon: 12.4836, wM: 27, dM: 23, bearingDeg: 20, kind: "domus", heightM: 9.8 },
  // 10 Multi-storey Brick Insulae (4-6 floors, 16.5-20.5 m eaves)
  { name: "Insula Vici Iugarii", lat: 41.8907, lon: 12.4818, wM: 20, dM: 15, bearingDeg: 12, kind: "insula", heightM: 18.2 },
  { name: "Insula Argileti", lat: 41.8941, lon: 12.4882, wM: 20, dM: 16, bearingDeg: 22, kind: "insula", heightM: 19.6 },
  { name: "Insula Clivi Suburani", lat: 41.8953, lon: 12.4936, wM: 21, dM: 16, bearingDeg: 14, kind: "insula", heightM: 20.4 },
  { name: "Insula Vici Patricii", lat: 41.8962, lon: 12.4919, wM: 20, dM: 15, bearingDeg: 26, kind: "insula", heightM: 19.2 },
  { name: "Insula Vici Sandaliarii", lat: 41.8938, lon: 12.4916, wM: 19, dM: 15, bearingDeg: 18, kind: "insula", heightM: 18.8 },
  { name: "Insula Collis Oppii", lat: 41.8941, lon: 12.4964, wM: 20, dM: 16, bearingDeg: 18, kind: "insula", heightM: 18.4 },
  { name: "Insula Ludi Magni", lat: 41.8896, lon: 12.4966, wM: 20, dM: 15, bearingDeg: 12, kind: "insula", heightM: 17.6 },
  { name: "Insula Vici Tusci", lat: 41.8906, lon: 12.4827, wM: 19, dM: 15, bearingDeg: 18, kind: "insula", heightM: 18.6 },
  { name: "Insula Fori Boarii", lat: 41.8885, lon: 12.4826, wM: 20, dM: 15, bearingDeg: 10, kind: "insula", heightM: 17.4 },
  { name: "Insula Transtiberina", lat: 41.8895, lon: 12.4762, wM: 20, dM: 16, bearingDeg: -12, kind: "insula", heightM: 17.8 },
  { name: "Insula Portuensis", lat: 41.88615, lon: 12.47585, wM: 21, dM: 16, bearingDeg: -34, kind: "insula", heightM: 18.4 },
];

const URBAN_ZONES: readonly Zone[] = [
  // Subura & Argiletum dense 4-6 storey brick insulae (Regio IV).
  { id: "subura-core", bounds: [41.8931, 12.4875, 41.8979, 12.4959], bearingDeg: 18, kind: "insula" },
  { id: "subura-east", bounds: [41.8934, 12.4956, 41.8978, 12.4984], bearingDeg: 10, kind: "domus" },
  // Quirinal / North Imperial Fora flanks.
  { id: "quirinal", bounds: [41.8957, 12.4808, 41.8980, 12.4879], bearingDeg: 32, kind: "insula" },
  // Campus Martius south of Via Lata, down to the left bank of the Tiber.
  { id: "campus", bounds: [41.8915, 12.4715, 41.8978, 12.4818], bearingDeg: -20, kind: "insula" },
  // Central & Western Campus Martius dense insulae around Stadium, Baths, Via Recta, Via Tecta and Via Lata.
  { id: "campus-central-west", bounds: [41.8950, 12.4648, 41.9016, 12.4730], bearingDeg: -18, kind: "insula" },
  { id: "campus-north-lata", bounds: [41.8978, 12.4730, 41.9052, 12.4822], bearingDeg: 10, kind: "insula" },
  { id: "campus-north-maus", bounds: [41.9046, 12.4750, 41.9114, 12.4815], bearingDeg: 14, kind: "insula" },
  // Eastern Via Lata / Quirinal slope domus & insulae north of Forum of Trajan.
  { id: "via-lata-east", bounds: [41.8978, 12.4816, 41.9065, 12.4900], bearingDeg: 14, kind: "domus" },
  // Vatican western bank opposite Campus Martius bend (north of Casa della Farnesina & Horti Getae).
  { id: "vatican-bank", bounds: [41.8950, 12.4622, 41.9022, 12.4660], bearingDeg: -14, kind: "insula" },
  // Velabrum & Forum Boarium shops and river horrea.
  { id: "velabrum", bounds: [41.8893, 12.4810, 41.8917, 12.4846], bearingDeg: 16, kind: "insula" },
  { id: "portus", bounds: [41.8858, 12.4798, 41.8887, 12.4825], bearingDeg: 8, kind: "horrea" },
  // Oppian / Carinae slopes north & east of Colosseum.
  { id: "oppian", bounds: [41.8900, 12.4935, 41.8937, 12.4984], bearingDeg: 18, kind: "domus" },
  // Caelian Hill aristocratic domus south of Colosseum & along Arcus Neroniani.
  { id: "caelian", bounds: [41.8836, 12.4904, 41.8895, 12.4984], bearingDeg: -6, kind: "domus" },
  // Aventine northern slope aristocratic domus overlooking Circus Maximus (kept in original PRNG slot).
  { id: "aventine", bounds: [41.8835, 12.4800, 41.8863, 12.4890], bearingDeg: 30, kind: "domus" },
  // Transtiberim (Regio XIV): intra-mural working-class insulae and Via Portuensis riverfront horrea (clear of Tiber Island).
  { id: "transtiberim-north", bounds: [41.8892, 12.4675, 41.8919, 12.4755], bearingDeg: -12, kind: "insula" },
  { id: "transtiberim-central", bounds: [41.8862, 12.4685, 41.8895, 12.4785], bearingDeg: -12, kind: "insula" },
  { id: "transtiberim-portuensis", bounds: [41.8842, 12.4735, 41.8870, 12.4782], bearingDeg: -34, kind: "horrea" },
  // Aventine southern crest, Lesser Aventine, Emporium insulae & Testaccio horrea (appended after Transtiberim).
  { id: "aventine-greater-south", bounds: [41.8818, 12.4796, 41.8838, 12.4875], bearingDeg: 22, kind: "domus" },
  { id: "aventine-lesser", bounds: [41.8776, 12.4824, 41.8826, 12.4906], bearingDeg: -26, kind: "domus" },
  { id: "aventine-emporium-insulae", bounds: [41.8772, 12.4765, 41.8834, 12.4812], bearingDeg: -22, kind: "insula" },
  { id: "aventine-testaccio-horrea", bounds: [41.8758, 12.4718, 41.8788, 12.4788], bearingDeg: -34, kind: "horrea" },
];

/** Generates dense street-fronting Roman insulae, aristocratic courtyard domus and anchored households. */
export function buildUrbanFabric(
  proj: CityProjection,
  outline: readonly P[],
  monuments: readonly RawBuilding[],
  covers: readonly RawCover[],
  ways: readonly RawWay[],
  water: readonly P[][][],
): RawBuilding[] {
  const rand = rng(320_0753);
  const placed: { rings: P[][]; box: [number, number, number, number] }[] =
    monuments.map((m) => ({ rings: m.rings, box: boxOf(m.rings[0]!) }));
  const monumentCount = placed.length;
  const plazas = covers.filter((c) => c.kind === "square" || c.kind === "garden").map((c) => ({ rings: c.rings, box: boxOf(c.rings[0]!) }));
  const out: RawBuilding[] = [];

  const hitsAny = (rings: P[][], list: readonly { rings: P[][]; box: [number, number, number, number] }[], pad: number): boolean => {
    const [l, r, n, f] = boxOf(rings[0]!);
    for (const item of list) {
      if (l - pad > item.box[1] || r + pad < item.box[0] || n - pad > item.box[3] || f + pad < item.box[2]) continue;
      if (footprintOverlap(rings, item.rings) > 0.0005) return true;
      for (const pt of rings[0]!) if (pointInPolygon(pt, item.rings[0]!)) return true;
      for (const pt of item.rings[0]!) if (pointInPolygon(pt, rings[0]!)) return true;
    }
    return false;
  };

  const tryPlace = (
    rings: P[][],
    use: RawBuilding["use"],
    roof: RawBuilding["roof"],
    heightM: number,
    wayPadM: number,
    monumentPadM: number,
    name?: string,
  ): boolean => {
    const outer = rings[0]!;
    if (!outer.every((pt) => pointInPolygon(pt, outline))) return false;
    if (inWater(outer, water)) return false;
    if (nearWays(outer, ways, metres(wayPadM))) return false;
    if (hitsAny(rings, plazas, 0)) return false;
    if (hitsAny(rings, placed, metres(0.12))) return false;
    if (monumentPadM > 0) {
      const [l, r, n, f] = boxOf(outer);
      const cx = (l + r) / 2, cz = (n + f) / 2;
      const buffered: P[][] = [rectRing(cx, cz, (r - l) * CITY_UNIT + monumentPadM, (f - n) * CITY_UNIT + monumentPadM, 0)];
      if (hitsAny(buffered, placed.slice(0, monumentCount), 0)) return false;
    }
    placed.push({ rings, box: boxOf(outer) });
    out.push({ rings, use, roof, heightM: Math.round(heightM * 10) / 10, year: 320, ...(name && { name }) });
    return true;
  };

  // Phase 1: Place all 16 explicit named Roman household parcels first (zero chance of collision or missing domus).
  for (const hp of HOUSEHOLD_PARCELS) {
    const [cx, cz] = proj.project(hp.lat, hp.lon);
    const rings = hp.kind === "domus"
      ? courtyardRings(cx, cz, hp.wM, hp.dM, 6.4, hp.bearingDeg)
      : [rectRing(cx, cz, hp.wM, hp.dM, hp.bearingDeg)];
    const roof: RawBuilding["roof"] = hp.kind === "domus" ? "hipped" : "flat";
    let ok = tryPlace(rings, "house", roof, hp.heightM, 1.0, 0.8, hp.name);
    if (!ok) {
      // Spiral micro-search within 22 m if a street alignment shifted slightly.
      for (let rad = 3; rad <= 22 && !ok; rad += 3) {
        for (let a = 0; a < 12 && !ok; a++) {
          const ang = (a * Math.PI * 2) / 12;
          const sx = cx + metres(rad * Math.cos(ang)), sz = cz + metres(rad * Math.sin(ang));
          const shifted = hp.kind === "domus"
            ? courtyardRings(sx, sz, hp.wM, hp.dM, 6.4, hp.bearingDeg)
            : [rectRing(sx, sz, hp.wM, hp.dM, hp.bearingDeg)];
          ok = tryPlace(shifted, "house", roof, hp.heightM, 0.9, 0.5, hp.name);
        }
      }
    }
    if (!ok) throw Error("Failed to place anchored Roman household parcel: " + hp.name);
  }

  // Phase 2 helper: Tight street-fronting insula/domus ribbons directly facing every attested Roman street.
  const placeWayRibbons = (list: readonly RawWay[]): void => {
    for (const way of list) {
      if (!way.fabric || (way.flags ?? 0) & WAY_BRIDGE) continue;
      const isDomusWay = way.fabric === "domus";
      const halfWayM = (way.widthM ?? 7.5) * 0.5;
      for (let i = 0; i + 1 < way.points.length; i++) {
        const a = way.points[i]!, b = way.points[i + 1]!;
        const dx = b[0] - a[0], dz = b[1] - a[1], segLenM = Math.hypot(dx, dz) * CITY_UNIT;
        if (segLenM < 18) continue;
        const ux = dx / (segLenM / CITY_UNIT), uz = dz / (segLenM / CITY_UNIT);
        const nx = -uz, nz = ux;
        const bearingDeg = (Math.atan2(uz, ux) * 180) / Math.PI;

        for (const side of [-1, 1] as const) {
          let cursorM = 7;
          let lotInBlock = 0;
          while (cursorM < segLenM - 12) {
            const wM = isDomusWay ? 26 + rand() * 6 : 19.5 + rand() * 6.5;
            const dM = isDomusWay ? 22 + rand() * 5 : 17.5 + rand() * 4.5;
            const alongM = cursorM + wM * 0.5;
            if (alongM + wM * 0.5 > segLenM - 5) break;
            const offsetM = halfWayM + 1.55 + dM * 0.5;
            const cx = a[0] + ux * metres(alongM) + nx * metres(offsetM * side);
            const cz = a[1] + uz * metres(alongM) + nz * metres(offsetM * side);
            if (isDomusWay && rand() < 0.78) {
              const rings = courtyardRings(cx, cz, wM, dM, 6.2 + rand() * 0.7, bearingDeg);
              tryPlace(rings, "house", "hipped", 9.0 + rand() * 2.2, 1.1, 1.0);
            } else {
              const rings = [rectRing(cx, cz, wM, dM, bearingDeg)];
              const use: RawBuilding["use"] = rand() < 0.28 ? "shop" : "house";
              const flat = rand() < 0.42;
              const heightM = flat ? 15.2 + rand() * 5.8 : 16.8 + rand() * 5.2;
              tryPlace(rings, use, flat ? "flat" : rand() < 0.55 ? "gabled" : "hipped", heightM, 1.1, 1.0);
            }
            lotInBlock++;
            const alleyGap = lotInBlock % (isDomusWay ? 2 : 3 + (Math.floor(rand() * 2))) === 0 ? 3.2 : 0.25;
            cursorM += wM + alleyGap;
          }
        }
      }
    }
  };

  // Phase 3 helper: Dense contiguous multi-lot city blocks filling zone interiors (minimal party-wall gap, narrow 3 m alleys).
  const placeZoneBlocks = (zones: readonly Zone[]): void => {
    for (const zone of zones) {
      const [x0, z1] = proj.project(zone.bounds[0], zone.bounds[1]);
      const [x1, z0] = proj.project(zone.bounds[2], zone.bounds[3]);
      const a = (zone.bearingDeg * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
      const cxZone = (x0 + x1) / 2, czZone = (z0 + z1) / 2;
      const spanU = Math.hypot(x1 - x0, z1 - z0) * 0.58;
      const spanV = spanU;

      const isDomus = zone.kind === "domus";
      const isHorrea = zone.kind === "horrea";
      const lotW = isDomus ? 28.0 : isHorrea ? 28.0 : 23.5;
      const lotD = isDomus ? 24.0 : isHorrea ? 22.0 : 20.5;
      const lotsPerBlockU = 2, lotsPerBlockV = 2;
      const partyGap = 0.25;
      const alleyGap = isDomus ? 3.6 : 3.0;
      const blockPitchU = lotsPerBlockU * lotW + (lotsPerBlockU - 1) * partyGap + alleyGap;
      const blockPitchV = lotsPerBlockV * lotD + (lotsPerBlockV - 1) * partyGap + alleyGap;

      for (let bu = -spanU; bu <= spanU; bu += metres(blockPitchU)) {
        for (let bv = -spanV; bv <= spanV; bv += metres(blockPitchV)) {
          for (let lu = 0; lu < lotsPerBlockU; lu++) {
            for (let lv = 0; lv < lotsPerBlockV; lv++) {
              const u = bu + metres(lu * (lotW + partyGap) + lotW * 0.5);
              const v = bv + metres(lv * (lotD + partyGap) + lotD * 0.5);
              const cx = cxZone + u * ca - v * sa;
              const cz = czZone + u * sa + v * ca;
              if (cx < x0 || cx > x1 || cz < z0 || cz > z1) continue;
              const wM = lotW - 0.1 - rand() * 0.6;
              const dM = lotD - 0.1 - rand() * 0.6;
              if (isDomus && rand() < 0.82) {
                const rings = courtyardRings(cx, cz, wM, dM, 6.2 + rand() * 0.7, zone.bearingDeg);
                tryPlace(rings, "house", "hipped", 8.8 + rand() * 2.4, 1.3, 1.2);
              } else if (isHorrea) {
                const rings = [rectRing(cx, cz, wM, dM, zone.bearingDeg)];
                tryPlace(rings, "works", "hipped", 13.5 + rand() * 3.0, 1.3, 1.2);
              } else {
                const rings = [rectRing(cx, cz, wM, dM, zone.bearingDeg)];
                const use: RawBuilding["use"] = rand() < 0.24 ? "shop" : "house";
                const flat = rand() < 0.4;
                const heightM = flat ? 15.0 + rand() * 6.0 : 16.5 + rand() * 5.4;
                tryPlace(rings, use, flat ? "flat" : rand() < 0.55 ? "gabled" : "hipped", heightM, 1.3, 1.2);
              }
            }
          }
        }
      }
    }
  };

  // Run base Rome + Campus Martius + Transtiberim first so their PRNG sequence is 100% invariant when districts are added.
  const baseZoneEnd = URBAN_ZONES.findIndex((z) => z.id === "aventine-greater-south");
  placeWayRibbons(ways.filter((w) => !w.deferred));
  placeZoneBlocks(baseZoneEnd < 0 ? URBAN_ZONES : URBAN_ZONES.slice(0, baseZoneEnd));
  placeWayRibbons(ways.filter((w) => w.deferred));
  if (baseZoneEnd >= 0) placeZoneBlocks(URBAN_ZONES.slice(baseZoneEnd));
  return out;
}

/** Generates stone pines and cypress trees in imperial gardens, groves and along the Tiber, clear of buildings and ways. */
export function buildTrees(
  outline: readonly P[],
  buildings: readonly RawBuilding[],
  covers: readonly RawCover[],
  ways: readonly RawWay[],
  water: readonly P[][][],
): P[] {
  const rand = rng(320_1337);
  const green = covers.filter((c) => c.kind === "garden" || c.kind === "trees");
  const bBoxes = buildings.map((b) => ({ ring: b.rings[0]!, box: boxOf(b.rings[0]!) }));
  const trees: P[] = [];
  const inBuilding = (pt: P): boolean =>
    bBoxes.some((b) => pt[0] >= b.box[0] - 1 && pt[0] <= b.box[1] + 1 && pt[1] >= b.box[2] - 1 && pt[1] <= b.box[3] + 1 && pointInPolygon(pt, b.ring));
  for (const area of green) {
    const [l, r, n, f] = boxOf(area.rings[0]!);
    const step = area.kind === "trees" ? 6.5 : 9.0;
    for (let x = l + 2; x < r - 2; x += step) {
      for (let z = n + 2; z < f - 2; z += step) {
        const pt: P = [x + (rand() - 0.5) * 3.2, z + (rand() - 0.5) * 3.2];
        if (!pointInPolygon(pt, area.rings[0]!) || !pointInPolygon(pt, outline)) continue;
        if (inBuilding(pt) || inWater([pt], water) || nearWays([pt], ways, 1.4)) continue;
        trees.push(pt);
      }
    }
  }
  return trees;
}

/** Places torches (street lamps), stone bollards and stepping-stone crossings along the major Roman roads. */
export function buildFurniture(ways: readonly RawWay[]): { kind: FurnitureKind; at: P }[] {
  const out: { kind: FurnitureKind; at: P }[] = [];
  for (const way of ways) {
    if ((way.kind !== "main" && way.kind !== "street") || (way.flags ?? 0) & WAY_BRIDGE) continue;
    const offset = metres((way.widthM ?? 8) * 0.5 + 1.2);
    for (let i = 0; i + 1 < way.points.length; i++) {
      const a = way.points[i]!, b = way.points[i + 1]!, dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
      if (len < 6) continue;
      const nx = -dz / len, nz = dx / len;
      const spacing = way.kind === "main" ? 18 : 26;
      const count = Math.max(1, Math.floor(len / spacing));
      for (let k = 1; k <= count; k++) {
        const t = k / (count + 1), side = k % 2 === 0 ? 1 : -1;
        out.push({ kind: "lamp", at: [a[0] + dx * t + nx * offset * side, a[1] + dz * t + nz * offset * side] });
      }
      if (way.kind === "main" && len > 20) {
        out.push({ kind: "crossing", at: [a[0] + dx * 0.5, a[1] + dz * 0.5] });
      }
    }
  }
  return out;
}
