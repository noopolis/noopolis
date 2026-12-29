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
import { CITY_UNIT, MAP_QUANTUM, WAY_BRIDGE, type FurnitureKind } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { pointInPolygon, type P } from "./city-map-geometry.ts";
import { courtyardRings, metres, rectRing, type RawBuilding } from "./city-map-bake-rome-monuments.ts";
import { HOUSEHOLD_PARCELS, ZONES_BASE, type HouseholdParcel, type Zone } from "./city-map-bake-rome-fabric-data.ts";
import type { RawCover, RawWay } from "./city-map-bake-rome-streets.ts";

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

export function nearWays(ring: readonly P[], ways: readonly RawWay[], padUnits: number): boolean {
  const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length;
  const cz = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  // Also test edge midpoints so long lots never intrude across narrow streets.
  const samples: P[] = [[cx, cz], ...ring];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
    samples.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
  }
  for (const w of ways) {
    const clear = metres((w.widthM ?? 7) * 0.5) + (w.alley ? Math.min(padUnits, metres(0.3)) : padUnits);
    for (let i = 0; i + 1 < w.points.length; i++) {
      const a = w.points[i]!, b = w.points[i + 1]!;
      for (const s of samples) if (distToSeg(s, a, b) < clear) return true;
    }
  }
  return false;
}

/** Whether a way runs through a lot, sampled along the way every half unit. */
function crossesPath(ring: readonly P[], ways: readonly RawWay[]): boolean {
  return ways.some((w) => w.points.some((a, i) => {
    const b = w.points[i + 1];
    if (!b) return false;
    const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 2));
    return Array.from({ length: steps + 1 }, (_, k): P => [a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps]).some((q) => pointInPolygon(q, ring));
  }));
}

export function inWater(ring: readonly P[], water: readonly P[][][]): boolean {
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

/** What a later district adds on top of the base city: its monuments, covers and streets. */
export interface DistrictObstacles {
  monuments: readonly RawBuilding[];
  covers: readonly RawCover[];
  ways: readonly RawWay[];
  /** The fabric zones this district lays, in the order the generator consumes them. */
  zones: readonly Zone[];
  /** Named household parcels the district places before its street ribbons. */
  households?: readonly HouseholdParcel[];
  /** Base monuments (by mapped name) the district replaces: they leave the obstacle lists. */
  replaces?: ReadonlySet<string>;
  /** Also keeps lots off narrow paths that would pass between a lot's corners. */
  narrowPaths?: boolean;
  /** Measures its lots on the grid the map is stored in, so two lots that touch do not overlap once they are rounded. */
  gridded?: boolean;
  /** Ground where the plain houses of the base city stood for a district not yet drawn: they make room for its own blocks. */
  clears?: readonly P[];
  /** The city outline this district may build in when it reaches past the earlier one. */
  outline?: readonly P[];
}

type Placed = { rings: P[][]; box: [number, number, number, number] };
const plazasOf = (covers: readonly RawCover[]): Placed[] =>
  covers.filter((c) => c.kind === "square" || c.kind === "garden" || (c.kind === "grass" && c.quirinal)).map((c) => ({ rings: c.rings, box: boxOf(c.rings[0]!) }));

/**
 * Generates dense street-fronting Roman insulae, aristocratic courtyard domus and anchored households.
 * `monuments`, `covers` and `ways` are the base city's. The base fabric is placed against them alone so its
 * buildings keep their exact order and indices (the tint and window hashes key on them). The `district` then lays
 * its own fabric; a base building that stands across the district's monuments, covers or streets is kept in its
 * slot but marked `superseded` (the bake draws nothing for it), so no later building changes index.
 */
export function buildUrbanFabric(
  proj: CityProjection,
  outline: readonly P[],
  monuments: readonly RawBuilding[],
  covers: readonly RawCover[],
  ways: readonly RawWay[],
  water: readonly P[][][],
  districts: readonly DistrictObstacles[] = [],
): RawBuilding[] {
  const rand = rng(320_0753);
  let placed: Placed[] = monuments.map((m) => ({ rings: m.rings, box: boxOf(m.rings[0]!) }));
  const monumentBoxes: Placed[] = [...placed];
  let plazas = plazasOf(covers);
  let wayList: readonly RawWay[] = ways;
  let within = outline;
  let paths: readonly RawWay[] = [];
  let gridded = false;
  const stored = (rings: P[][]): P[][] => (gridded ? rings.map((ring) => ring.map(([x, z]): P => [Math.round(x * MAP_QUANTUM) / MAP_QUANTUM, Math.round(z * MAP_QUANTUM) / MAP_QUANTUM])) : rings);
  const out: RawBuilding[] = [];
  let stage = -1;

  const hitsAny = (rings: P[][], list: readonly { rings: P[][]; box: [number, number, number, number] }[], pad: number): boolean => {
    const [l, r, n, f] = boxOf(rings[0]!);
    for (const item of list) {
      if (l - pad > item.box[1] || r + pad < item.box[0] || n - pad > item.box[3] || f + pad < item.box[2]) continue;
      if (footprintOverlap(stored(rings), stored(item.rings)) > 0.0005) return true;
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
    if (!outer.every((pt) => pointInPolygon(pt, within))) return false;
    if (inWater(outer, water)) return false;
    if (nearWays(outer, wayList, metres(wayPadM)) || crossesPath(outer, paths)) return false;
    if (hitsAny(rings, plazas, 0)) return false;
    if (hitsAny(rings, placed, metres(0.12))) return false;
    if (monumentPadM > 0) {
      const [l, r, n, f] = boxOf(outer);
      const cx = (l + r) / 2, cz = (n + f) / 2;
      const buffered: P[][] = [rectRing(cx, cz, (r - l) * CITY_UNIT + monumentPadM, (f - n) * CITY_UNIT + monumentPadM, 0)];
      if (hitsAny(buffered, monumentBoxes, 0)) return false;
    }
    placed.push({ rings, box: boxOf(outer) });
    out.push({ rings, use, roof, heightM: Math.round(heightM * 10) / 10, year: 320, ...(name && { name }), ...(stage >= 0 && { stage }) });
    return true;
  };

  // Phase 1: Place the explicit named Roman household parcels first (zero chance of collision or missing domus).
  const placeHouseholds = (list: readonly HouseholdParcel[]): void => {
    for (const hp of list) {
      const [cx, cz] = proj.project(hp.lat, hp.lon);
      const rings = hp.kind === "domus"
        ? courtyardRings(cx, cz, hp.wM, hp.dM, 6.4, hp.bearingDeg)
        : [rectRing(cx, cz, hp.wM, hp.dM, hp.bearingDeg)];
      const roof: RawBuilding["roof"] = hp.kind === "domus" ? "hipped" : "flat";
      let ok = tryPlace(rings, "house", roof, hp.heightM, 1.0, 0.8, hp.name);
      if (!ok) {
        // Spiral micro-search within 22 m (90 m in a later district) if a street alignment shifted slightly.
        for (let rad = 3; rad <= (stage >= 0 ? 90 : 22) && !ok; rad += 3) {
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
  };
  placeHouseholds(HOUSEHOLD_PARCELS);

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

  // Base city: households, street ribbons, then the zones that existed before any district.
  placeWayRibbons(ways);
  placeZoneBlocks(ZONES_BASE);

  // Each district in turn: its obstacles join, buildings across them are superseded in place, then its own fabric.
  for (const [index, district] of districts.entries()) {
    stage = index;
    within = district.outline ?? within;
    const districtMonuments = district.monuments.map((m) => ({ rings: m.rings, box: boxOf(m.rings[0]!) }));
    const districtPlazas = plazasOf(district.covers);
    out.forEach((b, i) => {
      const outer = b.rings[0]!;
      if (hitsAny(b.rings, districtMonuments, metres(1.2)) || hitsAny(b.rings, districtPlazas, 0) ||
        nearWays(outer, district.ways, metres(1.1)) || (district.clears && !b.name && pointInPolygon(outer[0]!, district.clears))) out[i] = { ...b, superseded: true };
    });
    const superseded = new Set(out.filter((b) => b.superseded).map((b) => b.rings));
    const replaced = new Set(monuments.filter((m) => m.name && district.replaces?.has(m.name)).map((m) => m.rings));
    placed = placed.filter((p) => !superseded.has(p.rings) && !replaced.has(p.rings));
    monumentBoxes.splice(0, monumentBoxes.length, ...monumentBoxes.filter((p) => !replaced.has(p.rings)));
    placed.push(...districtMonuments);
    monumentBoxes.push(...districtMonuments);
    plazas = [...plazas, ...districtPlazas];
    wayList = [...wayList, ...district.ways];
    paths = district.narrowPaths ? district.ways : [];
    gridded = district.gridded ?? false;
    placeHouseholds(district.households ?? []);
    placeWayRibbons(district.ways);
    placeZoneBlocks(district.zones);
  }
  return out;
}

/** Generates stone pines and cypress trees in imperial gardens, groves and along the Tiber, clear of buildings and ways. */
export function buildTrees(
  outline: readonly P[],
  buildings: readonly RawBuilding[],
  covers: readonly RawCover[],
  ways: readonly RawWay[],
  water: readonly P[][][],
  /** The outline the Esquiline Part B gardens grow in. */
  eastOutline: readonly P[] = outline,
  /** The outline the Quirinal gardens grow in. */
  northOutline: readonly P[] = eastOutline,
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
        if (!pointInPolygon(pt, area.rings[0]!) || !pointInPolygon(pt, area.quirinal ? northOutline : area.esquilineB ? eastOutline : outline)) continue;
        if (area.ghost || inBuilding(pt) || inWater([pt], water) || nearWays([pt], ways, 1.4)) continue;
        trees.push(pt);
      }
    }
  }
  return trees;
}

/** Places torches (street lamps), stone bollards and stepping-stone crossings along the major Roman roads, the torches `kerbM`
 *  from the roadway. A torch that finds no room at its place (`stands`) moves to the kerb, across the street or a few metres along it. */
export function buildFurniture(ways: readonly RawWay[], kerbM = 1.2, stands: (at: P) => boolean = () => true): { kind: FurnitureKind; at: P }[] {
  const out: { kind: FurnitureKind; at: P }[] = [];
  for (const way of ways) {
    if ((way.kind !== "main" && way.kind !== "street") || (way.flags ?? 0) & WAY_BRIDGE) continue;
    const kerbs = [kerbM, 0.7].map((kerb) => metres((way.widthM ?? 8) * 0.5 + kerb));
    for (let i = 0; i + 1 < way.points.length; i++) {
      const a = way.points[i]!, b = way.points[i + 1]!, dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
      if (len < 6) continue;
      const nx = -dz / len, nz = dx / len;
      const spacing = way.kind === "main" ? 18 : 26;
      const count = Math.max(1, Math.floor(len / spacing));
      for (let k = 1; k <= count; k++) {
        const t = k / (count + 1), side = k % 2 === 0 ? 1 : -1;
        const spots = [0, 1.5, -1.5, 3, -3, 5, -5].map((along) => t + along / len).filter((s) => s > 0 && s < 1)
          .flatMap((s) => [side, -side].flatMap((lr) => kerbs.map((offset): P => [a[0] + dx * s + nx * offset * lr, a[1] + dz * s + nz * offset * lr])));
        const at = spots.find(stands);
        if (at) out.push({ kind: "lamp", at });
      }
      if (way.kind === "main" && len > 20) {
        out.push({ kind: "crossing", at: [a[0] + dx * 0.5, a[1] + dz * 0.5] });
      }
    }
  }
  return out;
}
