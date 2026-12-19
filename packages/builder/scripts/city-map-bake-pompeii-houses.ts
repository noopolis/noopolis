// Bake PBMP / P-LOD RDF (CC BY) citywide for Pompeii. Arguments are property.ttl and space.ttl.
// Match by the quantised parcel box, orient each plot to its real street door/fauces, and pre-bake
// inferred room roles, doors, nested holes, and court openings so city load does zero inference.
import { writeFile } from "node:fs/promises";
import { cityProjection, CITY_UNIT, MAP_QUANTUM } from "@noopolis/model";
import { ensureCCW, parsePbmpTtl, projectLonLatRing, simplifyRing, ringArea2, centroid, type P } from "./city-map-bake-pompeii-data.ts";
import { footprintOverlap, inFootprint, pointInRing, ringArea, type Point2 } from "../src/worlds/shared/layout/index.ts";
import { courtOpening, romanHousePlan, type HousePlan, type HouseRoom } from "../src/worlds/engines/street/layout/ancient-house-plan.ts";
import { inferRomanHouseRoles } from "../src/worlds/engines/street/layout/ancient-house-roles.ts";
import { orientRing } from "../src/worlds/engines/street/layout/city-map-clip.ts";
import { cityMap, type MapBuilding } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { mapLandmark } from "../src/worlds/engines/street/layout/city-map-landmarks.ts";
import { boxOf, nearestOnRing, projectOnSegment } from "../src/worlds/engines/street/layout/city-map-plane.ts";
import {
  encodeHouseKind, encodeHouseRole, POMPEII_ATTESTED_COURTS,
  POMPEII_EXPLICIT_DOORS, POMPEII_SPECIAL_USES, POMPEII_TETRASTYLE, POMPEII_UNROOFED,
} from "../src/worlds/engines/street/layout/pompeii-house-plan.ts";
import {
  POMPEII_BAKERY_SPECS, POMPEII_HOSPITIUM_IDS, POMPEII_SPACE_ALIASES, POMPEII_THERMOPOLIA_SPECS,
} from "../src/worlds/engines/street/layout/pompeii-food-trade-data.ts";

const [properties, spaces] = process.argv.slice(2);
if (!properties || !spaces) throw Error("Expected property.ttl and space.ttl");
const projection = cityProjection([40.75095, 14.4886]);
const map = cityMap("pompeii");
const plots = new Map(map.buildings.map(b => [b.box.join(), b]));
// Fixed local origins and street-front orientations (degrees) for pilot houses, service buildings, and door-fixed lots.
const fixed: Record<string, [number, number, number]> = {
  "r6-i8-p5": [-168.9691, 12.5066, -25],
  "r6-i12-p2": [-137.833, -9.478, -25.81],
  "r1-i6-p15": [27.1, 43.99, -32.15],
  "r7-i2-p33": [-105.47973, 24.40193, -15],
  "r7-i5-p17": [-150.692, 37.9522, -30],
  "r7-i12-p18": [-63.42945, 32.40507, -53],
  "r7-i12-p20": [-63.42945, 32.40507, -53],
  "r8-i2-p39": [-39.373, 123.155, 177.1],
  "r8-i2-p36": [-47.8, 121.3, 175.11],
};

const visibleBuildings = map.buildings.filter(b => !b.hidden && !b.outline && (b.rings[0]?.length ?? 0) >= 3);
const roads = map.ways.filter(w => ["main", "street", "pedestrian"].includes(w.kind))
  .flatMap(w => w.points.slice(1).map((b, i) => ({ a: w.points[i]!, b, kind: w.kind })));

function chooseFrontAngle(b: MapBuilding, rawRooms?: ReadonlyMap<string, P[]>): { deg: number; entryId: string | undefined } {
  const ring = b.rings[0]!;
  interface PlotEdge { a: P; b: P; mid: P; len: number; angle: number; cost: number; kind: string; dist: number; out: P; blocked: boolean }
  const edges: PlotEdge[] = [];
  for (let i = 0; i < ring.length; i++) {
    const [x, z] = ring[i]!, [u, v] = ring[(i + 1) % ring.length]!, len = Math.hypot(u - x, v - z);
    if (len < 0.35) continue;
    const mid: P = [(x + u) / 2, (z + v) / 2];
    let nx = (v - z) / len, nz = -(u - x) / len;
    if (pointInRing([mid[0] + nx * 0.05, mid[1] + nz * 0.05], ring)) { nx = -nx; nz = -nz; }
    const hitsBuilding = (dist: number): boolean => {
      const probe: P = [mid[0] + nx * dist, mid[1] + nz * dist];
      return visibleBuildings.some(o => o !== b
        && probe[0] >= o.box[0] && probe[0] <= o.box[1] && probe[1] >= o.box[2] && probe[1] <= o.box[3]
        && inFootprint(probe, o.rings));
    };
    const blocked = hitsBuilding(0.35) || hitsBuilding(0.8);
    let bestCost = Infinity, bestKind = "pedestrian", bestDist = Infinity;
    for (const r of roads) {
      const { at, distance } = projectOnSegment(mid, r.a, r.b);
      const facing = ((at[0] - mid[0]) * (v - z) - (at[1] - mid[1]) * (u - x)) / len;
      const kp = r.kind === "main" ? 0 : r.kind === "street" ? 1.4 : 2.8;
      const cost = distance + (distance - facing) * 2 + 0.75 / len + kp + (blocked ? 45 : 0);
      if (cost < bestCost) { bestCost = cost; bestKind = r.kind; bestDist = distance; }
    }
    edges.push({ a: [x, z], b: [u, v], mid, len, angle: Math.atan2(z - v, x - u) * 180 / Math.PI, cost: bestCost, kind: bestKind, dist: bestDist, out: [nx, nz], blocked });
  }
  const fallback = edges.slice().sort((a, b) => Number(a.blocked) - Number(b.blocked) || a.cost - b.cost)[0];
  if (!rawRooms || rawRooms.size === 0 || !edges.length) return { deg: fallback?.angle ?? 0, entryId: undefined };

  const roomList = [...rawRooms.entries()].map(([id, pts]) => {
    const areaM2 = Math.abs(ringArea(pts)) * CITY_UNIT ** 2;
    const bx = boxOf(pts), w = (bx[1] - bx[0]) * CITY_UNIT, d = (bx[3] - bx[2]) * CITY_UNIT;
    let minEdge = Infinity;
    for (const p of pts) { const dd = nearestOnRing(p, ring).distance * CITY_UNIT; if (dd < minEdge) minEdge = dd; }
    return { id, pts, areaM2, minDim: Math.min(w, d), maxDim: Math.max(w, d), c: centroid(pts), bx, perim: minEdge < 1.25 };
  });
  const perimRooms = roomList.filter(r => r.perim);
  const hasA = perimRooms.some(r => r.id === "a");
  const has1 = perimRooms.some(r => r.id === "1");
  const openEdges = edges.filter(e => !e.blocked);
  const openStreet = openEdges.filter(e => e.dist * CITY_UNIT < 18);
  const edgePool = openStreet.length ? openStreet : openEdges.length ? openEdges : edges;
  const touchesEdge = (r: typeof roomList[number], e: PlotEdge): boolean =>
    r.pts.some(p => projectOnSegment(p, e.a, e.b).distance * CITY_UNIT < 1.45);
  const adj = (a: typeof roomList[number], b: typeof roomList[number]): boolean => {
    if (b.bx[0] > a.bx[1] + 0.8 || b.bx[1] < a.bx[0] - 0.8 || b.bx[2] > a.bx[3] + 0.8 || b.bx[3] < a.bx[2] - 0.8) return false;
    return a.pts.some(p => nearestOnRing(p, b.pts).distance * CITY_UNIT < 1.35)
      || b.pts.some(p => nearestOnRing(p, a.pts).distance * CITY_UNIT < 1.35);
  };

  let bestScore = -Infinity, bestAngle = fallback?.angle ?? 0, bestEntry: string | undefined;
  for (const r of perimRooms) {
    const touched = edgePool.filter(e => touchesEdge(r, e));
    if (!touched.length) continue;
    const nbs = roomList.filter(o => o !== r && adj(r, o));
    const twoHop = new Set(nbs);
    for (const n of nbs) if (n.areaM2 <= 24) for (const m of roomList) if (m !== r && adj(n, m)) twoHop.add(m);
    for (const e of touched) {
      let s = 0;
      if (r.id === "a") s += r.areaM2 <= 35 ? 20 : 12;
      else if (r.id === "1") s += r.areaM2 <= 35 ? (hasA ? 14 : 19) : 10;
      else if (!hasA && !has1 && r.areaM2 <= 24 && r.minDim <= 3.6 && r.maxDim / Math.max(0.2, r.minDim) >= 1.5) s += 10;
      else if (r.areaM2 <= 22 && r.minDim <= 3.4) s += 3;
      else s -= 4;

      if (e.kind === "main") s += 9.5;
      else if (e.kind === "street") s += 2.0;
      s -= Math.min(6, e.dist * CITY_UNIT * 0.35);
      if (e.blocked) s -= 40;

      const inX = -e.out[0], inZ = -e.out[1];
      let hasInwardAtrium = false, opensGiantCourt = false;
      for (const h of twoHop) {
        const inward = ((h.c[0] - r.c[0]) * inX + (h.c[1] - r.c[1]) * inZ) * CITY_UNIT;
        if (inward > 1.0 && h.areaM2 >= 26 && h.areaM2 <= 210 && h.minDim >= 3.6) hasInwardAtrium = true;
        if (inward > 1.0 && h.areaM2 > 220 && nbs.includes(h)) opensGiantCourt = true;
      }
      if (hasInwardAtrium) s += 9.0;
      if (opensGiantCourt && !hasInwardAtrium) s -= 6.0;
      if (s > bestScore) { bestScore = s; bestAngle = e.angle; bestEntry = r.id; }
    }
  }
  return { deg: bestAngle, entryId: bestEntry };
}

// Preserves original P-LOD room vertex start order so housekit surface IDs (e.g. r6-i8-p5 wall/6) stay stable.
function simplifySpaceRing(ring: readonly P[], tolerance: number): P[] {
  const clean = ensureCCW(ring);
  if (clean.length <= 4) return clean;
  const out: P[] = [];
  for (let i = 0; i < clean.length; i++) {
    const prev = out.at(-1) ?? clean[clean.length - 1]!, curr = clean[i]!, next = clean[(i + 1) % clean.length]!;
    const dx = next[0] - prev[0], dz = next[1] - prev[1], len = Math.hypot(dx, dz);
    if (len < 1e-4) continue;
    const dist = Math.abs((curr[0] - prev[0]) * dz - (curr[1] - prev[1]) * dx) / len;
    if (dist >= tolerance || Math.hypot(curr[0] - prev[0], curr[1] - prev[1]) > 12) out.push(curr);
  }
  return out.length >= 3 ? ensureCCW(out) : clean;
}

const byProperty = new Map<string, Map<string, P[]>>();
for (const s of await parsePbmpTtl(spaces)) {
  const [id, rawLabel] = s.id.split("-space-");
  if (!id || !rawLabel || /via-|vicolo-/i.test(rawLabel)) continue;
  // The Lupanar stair room is numbered with .18 but stands in .20; multi-door food-trade complexes merge verified aliases.
  const alias = POMPEII_SPACE_ALIASES[id];
  const owner = id === "r7-i12-p18" && rawLabel === "g" ? "r7-i12-p20" : (alias?.host ?? id);
  const label = alias ? alias.prefix + rawLabel : rawLabel;
  const rooms = byProperty.get(owner) ?? new Map<string, P[]>();
  const ring = simplifySpaceRing(s.ring.map(([lon, lat]) => projection.project(lat, lon)), fixed[owner] ? 0.012 : 0.075);
  if (Math.abs(ringArea2(ring)) * CITY_UNIT ** 2 > 0.45) rooms.set(label, ring);
  byProperty.set(owner, rooms);
}

const matchSettledPlot = (ring: readonly P[], rawBox: readonly [number, number, number, number]): MapBuilding | undefined => {
  const area = ringArea(ring);
  let best: MapBuilding | undefined, bestIou = 0.5;
  for (const cand of map.buildings) {
    if (cand.hidden || cand.outline) continue;
    const cb = cand.box;
    if (cb[1] < rawBox[0] || cb[0] > rawBox[1] || cb[3] < rawBox[2] || cb[2] > rawBox[3]) continue;
    const inter = footprintOverlap([ring], cand.rings);
    const iou = inter / Math.max(1e-6, area + ringArea(cand.rings[0]!) - inter);
    if (iou > bestIou) { best = cand; bestIou = iou; }
  }
  return best;
};

function encodeBakedPlan(id: string, plan: HousePlan, spacesOut: Record<string, number[]>): Record<string, unknown> {
  if (POMPEII_EXPLICIT_DOORS[id]) return {};
  const labels = Object.keys(spacesOut);
  const idxById = new Map(labels.map((label, idx) => [label, idx]));
  const roomById = new Map(plan.rooms.map(r => [r.id, r]));
  let u = "";
  for (const label of labels) {
    const r = roomById.get(label);
    u += r ? encodeHouseRole(r) : "m";
  }
  const d: number[] = [];
  for (const [from, to, x, z, w] of plan.doors) {
    const fi = from === "street" ? -1 : idxById.get(from);
    const ti = to === "street" ? -1 : idxById.get(to);
    if (fi === undefined || ti === undefined) continue;
    d.push(fi, ti, Math.round(x * 100), Math.round(z * 100), Math.round(w * 100));
  }
  const h: number[] = [];
  for (const r of plan.rooms) {
    if (!r.holes?.length) continue;
    const oi = idxById.get(r.id);
    if (oi === undefined) continue;
    for (const hole of r.holes) {
      const inner = plan.rooms.find(other => other !== r && other.ring === hole);
      const ii = inner ? idxById.get(inner.id) : undefined;
      if (ii !== undefined) h.push(oi, ii);
    }
  }
  const c: number[] = [];
  const attested = POMPEII_ATTESTED_COURTS[id];
  for (const r of plan.rooms) {
    if (r.use !== "atrium" && r.use !== "peristyle" && r.use !== "garden") continue;
    if (r.use === "peristyle" && r.holes?.length) continue;
    const ri = idxById.get(r.id);
    if (ri === undefined) continue;
    const opening = attested?.[r.id] ?? courtOpening(r);
    if (opening) c.push(ri, Math.round(opening[0] * 100), Math.round(opening[1] * 100), Math.round(opening[2] * 100), Math.round(opening[3] * 100));
  }
  const k = encodeHouseKind(plan.planKind);
  return { ...(k && { k }), u, d, ...(h.length && { h }), ...(c.length && { c }) };
}

const NON_DOMUS_NAME = /bakery|fullonica|concer|thermopol|caupona|lupanar|pistrin|boulanger|albergo|hospitium|stabulum|macell/i;
const rows: string[] = [];
const seenKeys = new Set<string>();
let count = 0, named = 0, excavatedDomus = 0, reconstructedLots = 0;

for (const p of await parsePbmpTtl(properties)) {
  const rawMap = byProperty.get(p.id) ?? new Map<string, P[]>();
  // When a P-LOD property has multiple disconnected components (e.g. r6-i16-p15, r1-i9-p11), pick the one matching a settled plot and holding its spaces.
  let ring = simplifyRing(projectLonLatRing(p.ring, projection), 0.04);
  if (p.components.length > 1) {
    let bestScore = -1, bestIn = -1, bestArea = -1;
    for (const comp of p.components) {
      const cr = simplifyRing(projectLonLatRing(comp, projection), 0.04);
      const cBox = boxOf(cr.map(q => q.map(t => Math.round(t * MAP_QUANTUM) / MAP_QUANTUM) as P));
      const matched = (plots.get(cBox.join()) ?? matchSettledPlot(cr, cBox)) ? 1 : 0;
      let inside = 0;
      for (const pts of rawMap.values()) if (pointInRing(centroid(pts), cr)) inside++;
      const score = matched && (rawMap.size === 0 || inside > 0) ? 2 : inside > 0 ? 1 : 0;
      const a = Math.abs(ringArea(cr));
      if (score > bestScore || (score === bestScore && (inside > bestIn || (inside === bestIn && a > bestArea)))) {
        bestScore = score; bestIn = inside; bestArea = a; ring = cr;
      }
    }
  }
  const rawBox = boxOf(ring.map(q => q.map(t => Math.round(t * MAP_QUANTUM) / MAP_QUANTUM) as P));
  const b = plots.get(rawBox.join()) ?? matchSettledPlot(ring, rawBox);
  if (!b || b.hidden || b.outline) continue;
  const key = b.box.join();
  if (seenKeys.has(key)) continue;
  const isFaun = p.id === "r6-i12-p2" || b.name === "House of the Faun";
  const isDomestic = b.use === "house" || b.use === "shop" || b.use === "works";
  const isNonLandmarkCivic = b.use === "civic" && !mapLandmark(map, b);
  if (!isFaun && !isDomestic && !isNonLandmarkCivic) continue;

  const filtered = new Map<string, P[]>();
  for (const [label, points] of rawMap) {
    const [rx, rz] = centroid(points);
    if (rx < b.box[0] - 2 || rx > b.box[1] + 2 || rz < b.box[2] - 2 || rz > b.box[3] + 2) continue;
    if (!inFootprint([rx, rz], b.rings) && nearestOnRing([rx, rz], b.rings[0]!).distance * CITY_UNIT > 1.2) continue;
    filtered.set(label, points);
  }
  // Reject mismatched split parcels whose rooms lie completely outside this building (e.g. r6-i16-p15 vs VI.17.15).
  if (rawMap.size > 0 && filtered.size === 0) continue;

  seenKeys.add(key);
  const [x, z] = b.centre;
  const front = fixed[p.id] ? { deg: fixed[p.id]![2], entryId: undefined } : chooseFrontAngle(b, filtered);
  const [cx, cz, deg] = fixed[p.id] ?? [+x.toFixed(3), +z.toFixed(3), +front.deg.toFixed(2)];
  const cos = Math.cos(deg * Math.PI / 180), sin = Math.sin(deg * Math.PI / 180);
  const uScale = cos * CITY_UNIT, vScale = sin * CITY_UNIT;
  const plotLocal = orientRing(b.rings[0]!.map(([px, pz]): Point2 => [(px - cx) * uScale + (pz - cz) * vScale, (px - cx) * vScale - (pz - cz) * uScale]), true);

  const spacesOut: Record<string, number[]> = {};
  const inputRooms: HouseRoom[] = [];
  for (const [label, points] of filtered) {
    const xy = points.flatMap(([a, c]) => [Math.round(((a - cx) * uScale + (c - cz) * vScale) * 100), Math.round(((a - cx) * vScale - (c - cz) * uScale) * 100)]);
    spacesOut[label] = xy;
    const localRing: Point2[] = [];
    for (let i = 0; i < xy.length; i += 2) localRing.push([xy[i]! / 100, xy[i + 1]! / 100]);
    inputRooms.push({
      id: label, ring: localRing, use: POMPEII_SPECIAL_USES[p.id]?.[label] ?? "room",
      ...(POMPEII_TETRASTYLE[p.id]?.has(label) && { tetrastyle: true }),
      ...(POMPEII_UNROOFED[p.id]?.has(label) && { unroofed: true }),
    });
    count++;
  }

  const barSpec = POMPEII_THERMOPOLIA_SPECS[p.id];
  const bakerySpec = POMPEII_BAKERY_SPECS[p.id];
  const isDomusHybrid = Boolean(barSpec?.domusHybrid || bakerySpec?.domusHybrid);
  const isNonDomus = !isDomusHybrid && (NON_DOMUS_NAME.test(b.name ?? "") || NON_DOMUS_NAME.test(p.title ?? "") || POMPEII_HOSPITIUM_IDS.has(p.id));
  const hasRooms = inputRooms.length > 0;
  const smallCivic = b.use === "civic" && inputRooms.length < 5;
  const isDomus = isFaun || ((b.use === "house" || /Private Dwellings/i.test(p.desc)) && !isNonDomus);
  const shopOnly = !(isDomus && inputRooms.length >= 5) && (b.use === "shop" || b.use === "works" || smallCivic || isNonDomus);
  const hasShops = /shop/i.test(p.desc) || b.use === "works" || (isDomus && b.use === "shop");
  const reconstructed = !hasRooms && isDomus;

  let baked: Record<string, unknown> = {};
  let effectiveDomus = isDomus;
  let finalSpaces = spacesOut;
  let finalRecon = reconstructed;
  if (hasRooms) {
    const plan = romanHousePlan({
      id: p.id, plot: plotLocal, rooms: inputRooms, shops: hasShops, shopOnly, domus: isDomus,
      ...(!POMPEII_SPECIAL_USES[p.id] && {
        inferRoles: (fittedPlot, fittedRooms) => inferRomanHouseRoles(fittedPlot, fittedRooms, {
          domus: isDomus, shops: hasShops, shopOnly,
          isBakery: Boolean(bakerySpec && !bakerySpec.domusHybrid),
          isBar: Boolean(barSpec && !barSpec.domusHybrid),
          isNonDomus, ...(front.entryId && { entryId: front.entryId }),
        }).planKind,
      }),
      ...(POMPEII_EXPLICIT_DOORS[p.id] && { doors: [...POMPEII_EXPLICIT_DOORS[p.id]!] }),
    });
    if (plan.source === "generated") {
      finalSpaces = {};
      finalRecon = isDomus;
    } else {
      if (bakerySpec?.domusHybrid && !plan.rooms.some((r) => r.use === "bakery")) {
        const work = (bakerySpec.workRoom ? plan.rooms.find((r) => r.id === bakerySpec.workRoom) : undefined)
          ?? plan.rooms
            .filter((r) => r.use !== "atrium" && r.use !== "tablinum" && r.use !== "peristyle" && r.use !== "fauces")
            .sort((a, c) => Math.abs(ringArea(c.ring)) - Math.abs(ringArea(a.ring)))[0];
        if (work) work.use = "bakery";
      }
      // Relocate any inferred street door that probes into an adjacent building onto an open street edge of the plot.
      if (!POMPEII_EXPLICIT_DOORS[p.id]) {
        const toWorld = (lx: number, lz: number): P => [cx + (lx * cos + lz * sin) / CITY_UNIT, cz + (lx * sin - lz * cos) / CITY_UNIT];
        const toLocal = (wx: number, wz: number): Point2 => [((wx - cx) * cos + (wz - cz) * sin) * CITY_UNIT, ((wx - cx) * sin - (wz - cz) * cos) * CITY_UNIT];
        const doorBlocked = (lx: number, lz: number): boolean => {
          const hit = nearestOnRing(toWorld(lx, lz), b.rings[0]!);
          let [nx, nz] = hit.normal;
          if (pointInRing([hit.at[0] + nx * 0.05, hit.at[1] + nz * 0.05], b.rings[0]!)) { nx = -nx; nz = -nz; }
          const probe: P = [hit.at[0] + nx * 0.45, hit.at[1] + nz * 0.45];
          return visibleBuildings.some((o) => o !== b && probe[0] >= o.box[0] && probe[0] <= o.box[1] && probe[1] >= o.box[2] && probe[1] <= o.box[3] && inFootprint(probe, o.rings));
        };
        const openPts: P[] = [];
        const outerRing = b.rings[0]!;
        for (let ei = 0; ei < outerRing.length; ei++) {
          const ea = outerRing[ei]!, eb = outerRing[(ei + 1) % outerRing.length]!, elen = Math.hypot(eb[0] - ea[0], eb[1] - ea[1]);
          if (elen < 0.35) continue;
          const mid: P = [(ea[0] + eb[0]) / 2, (ea[1] + eb[1]) / 2];
          let nx = (eb[1] - ea[1]) / elen, nz = -(eb[0] - ea[0]) / elen;
          if (pointInRing([mid[0] + nx * 0.05, mid[1] + nz * 0.05], outerRing)) { nx = -nx; nz = -nz; }
          const probe: P = [mid[0] + nx * 0.45, mid[1] + nz * 0.45];
          if (!visibleBuildings.some((o) => o !== b && probe[0] >= o.box[0] && probe[0] <= o.box[1] && probe[1] >= o.box[2] && probe[1] <= o.box[3] && inFootprint(probe, o.rings))) {
            openPts.push(mid);
          }
        }
        for (const d of plan.doors) {
          if (d[0] !== "street" || !openPts.length || !doorBlocked(d[2], d[3])) continue;
          const rm = plan.rooms.find((r) => r.id === d[1]);
          if (!rm) continue;
          const findBest = (target: HouseRoom) => openPts
            .map((wp) => ({ loc: toLocal(wp[0], wp[1]) }))
            .map(({ loc }) => ({ loc, near: nearestOnRing(loc, target.ring) }))
            .sort((a, c) => a.near.distance - c.near.distance)[0];
          const best = findBest(rm);
          if (best && best.near.distance < 3.5) {
            d[2] = (best.loc[0] + best.near.at[0]) * 0.5;
            d[3] = (best.loc[1] + best.near.at[1]) * 0.5;
          } else {
            const alt = plan.rooms.map((r) => ({ r, hit: findBest(r) })).filter((x) => x.hit).sort((a, c) => a.hit!.near.distance - c.hit!.near.distance)[0];
            if (alt?.hit) { d[1] = alt.r.id; d[2] = (alt.hit.loc[0] + alt.hit.near.at[0]) * 0.5; d[3] = (alt.hit.loc[1] + alt.hit.near.at[1]) * 0.5; }
          }
        }
      }
      baked = encodeBakedPlan(p.id, plan, spacesOut);
      effectiveDomus = isDomus || plan.planKind === "atrium" || plan.planKind === "atrium-peristyle";
    }
  }
  if (effectiveDomus && Object.keys(finalSpaces).length > 0) excavatedDomus++;
  if (finalRecon) reconstructedLots++;
  if (p.title) named++;
  rows.push(JSON.stringify(key) + ":" + JSON.stringify({
    id: p.id, cx, cz, degrees: deg, shops: /shop/i.test(p.desc) || b.use === "works",
    ...(effectiveDomus && { domus: true }),
    ...(finalRecon && { reconstructed: true }),
    spaces: finalSpaces,
    ...baked,
  }));
}

// Cover unexcavated/unsurveyed domestic house and shop infill lots with calibrated reconstructed plans sized to the lot.
for (const b of map.buildings) {
  if (b.hidden || b.outline || (b.use !== "house" && b.use !== "shop") || mapLandmark(map, b)) continue;
  const key = b.box.join();
  if (seenKeys.has(key)) continue;
  seenKeys.add(key);
  const [x, z] = b.centre;
  const id = "recon-" + b.index;
  const cx = +x.toFixed(3), cz = +z.toFixed(3), deg = +chooseFrontAngle(b).deg.toFixed(2);
  const isHouse = b.use === "house";
  reconstructedLots++;
  rows.push(JSON.stringify(key) + ":" + JSON.stringify({
    id, cx, cz, degrees: deg, shops: !isHouse, ...(isHouse && { domus: true }), reconstructed: true, spaces: {},
  }));
}

console.log({ plots: rows.length, named, rooms: count, excavatedDomus, reconstructedLots });
await writeFile(new URL("../../registry/cities/pompeii/house-plots.json", import.meta.url), "{" + rows.join(",") + "}\n");
