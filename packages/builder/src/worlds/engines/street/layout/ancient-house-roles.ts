// Evidence-driven Roman domestic room-role inference (layout layer: zero three.js, zero city names).
// Infers fauces, atrium, tablinum, alae, peristyle/garden, triclinium, cubicula, kitchen, corridor, and store
// from room polygons, adjacency graph, plot perimeter, and axial geometry. Preserves small shop dwellings
// and irregular plans without forcing an atrium where the plan does not support one.
import { pointInRing, ringArea, type Point2 } from "../../../shared/layout/index.ts";
import { courtOpening, type HousePlanKind, type HouseRoom } from "./ancient-house-plan.ts";
import { boxOf, insidePoint, nearestOnRing, projectOnSegment } from "./city-map-plane.ts";

export interface RoleInferenceOptions {
  domus: boolean;
  shops: boolean;
  shopOnly: boolean;
  isBakery?: boolean;
  isBar?: boolean;
}

export interface RoleInferenceResult {
  planKind: HousePlanKind;
  axis?: Point2;
}

interface RoomGeom {
  room: HouseRoom;
  area: number;
  box: readonly [number, number, number, number];
  cx: number;
  cz: number;
  w: number;
  d: number;
  minDim: number;
  maxDim: number;
  aspect: number;
  plotDist: number;
  touchesPlot: boolean;
  touchesFront: boolean;
  nestedInside: string | null;
  hasNestedHole: boolean;
  neighbors: Map<string, number>; // neighbor id -> contact span (m)
}

function edgeContact(a: readonly Point2[], b: readonly Point2[]): { dist: number; span: number } {
  let bestDist = Infinity, bestSpan = 0;
  for (let i = 0; i < a.length; i++) {
    const p = a[i]!, q = a[(i + 1) % a.length]!;
    const dx = q[0] - p[0], dz = q[1] - p[1], len = Math.hypot(dx, dz);
    if (len < 0.25) continue;
    for (let j = 0; j < b.length; j++) {
      const r = b[j]!, s = b[(j + 1) % b.length]!;
      const u = projectOnSegment(r, p, q).t, v = projectOnSegment(s, p, q).t;
      const lo = Math.min(u, v), hi = Math.max(u, v);
      const span = (hi - lo) * len;
      if (span < 0.35) continue;
      const t = (lo + hi) * 0.5;
      const { distance } = projectOnSegment([p[0] + t * dx, p[1] + t * dz], r, s);
      if (distance < 1.35 && (distance < bestDist - 0.12 || (Math.abs(distance - bestDist) <= 0.12 && span > bestSpan))) {
        bestDist = distance;
        bestSpan = span;
      }
    }
  }
  return { dist: bestDist, span: bestSpan };
}

function buildGraph(plot: readonly Point2[], rooms: readonly HouseRoom[]): Map<string, RoomGeom> {
  const byId = new Map<string, RoomGeom>();
  for (const room of rooms) {
    const box = boxOf(room.ring);
    const w = box[1] - box[0], d = box[3] - box[2];
    const minDim = Math.min(w, d), maxDim = Math.max(w, d);
    const [ix, iz] = insidePoint(room.ring);
    const bcx = (box[0] + box[1]) * 0.5, bcz = (box[2] + box[3]) * 0.5;
    const [cx, cz] = pointInRing([bcx, bcz], room.ring) ? [bcx, bcz] : [ix, iz];
    const plotMinZ = boxOf(plot)[2];
    let plotDist = Infinity;
    let touchesFront = false;
    for (const p of room.ring) {
      const hit = nearestOnRing(p, plot);
      if (hit.distance < plotDist) plotDist = hit.distance;
      if (hit.distance < 1.1 && hit.at[1] <= plotMinZ + 2.5) {
        let [nx, nz] = hit.normal;
        if (pointInRing([hit.at[0] + nx * 0.05, hit.at[1] + nz * 0.05], plot)) { nx = -nx; nz = -nz; }
        if (nz < -0.45) touchesFront = true;
      }
    }
    byId.set(room.id, {
      room, area: Math.abs(ringArea(room.ring)), box, cx, cz, w, d, minDim, maxDim,
      aspect: maxDim / Math.max(0.25, minDim), plotDist, touchesPlot: plotDist < 1.1, touchesFront,
      nestedInside: null, hasNestedHole: false, neighbors: new Map(),
    });
  }
  const list = [...byId.values()];
  for (let i = 0; i < list.length; i++) {
    const a = list[i]!;
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j]!;
      if (b.box[0] > a.box[1] + 1.5 || b.box[1] < a.box[0] - 1.5 || b.box[2] > a.box[3] + 1.5 || b.box[3] < a.box[2] - 1.5) continue;
      if (b.box[0] > a.box[0] && b.box[1] < a.box[1] && b.box[2] > a.box[2] && b.box[3] < a.box[3]
        && b.room.ring.every((p) => pointInRing(p, a.room.ring))) {
        b.nestedInside = a.room.id;
        a.hasNestedHole = true;
        a.neighbors.set(b.room.id, Math.min(b.w, b.d));
        b.neighbors.set(a.room.id, Math.min(b.w, b.d));
        continue;
      }
      if (a.box[0] > b.box[0] && a.box[1] < b.box[1] && a.box[2] > b.box[2] && a.box[3] < b.box[3]
        && a.room.ring.every((p) => pointInRing(p, b.room.ring))) {
        a.nestedInside = b.room.id;
        b.hasNestedHole = true;
        a.neighbors.set(b.room.id, Math.min(a.w, a.d));
        b.neighbors.set(a.room.id, Math.min(a.w, a.d));
        continue;
      }
      const { dist, span } = edgeContact(a.room.ring, b.room.ring);
      if (dist < 1.35 && span >= 0.45) {
        a.neighbors.set(b.room.id, span);
        b.neighbors.set(a.room.id, span);
      }
    }
  }
  return byId;
}

const fitsAtriumCourt = (g: RoomGeom): boolean => {
  if (g.hasNestedHole || g.nestedInside) return false;
  if (g.area < 20 || g.area > 260 || g.minDim < 3.4 || g.aspect > 2.65) return false;
  return courtOpening({ ...g.room, use: "atrium" }) !== undefined;
};

/** Infers Roman room uses from plan geometry and adjacency; mutates `rooms[i].use` in place. */
export function inferRomanHouseRoles(plot: readonly Point2[], rooms: HouseRoom[], opts: RoleInferenceOptions): RoleInferenceResult {
  if (!rooms.length) return { planKind: "irregular" };
  const [pl, pr, pn, pf] = boxOf(plot);
  const plotW = pr - pl, plotD = pf - pn, plotArea = Math.abs(ringArea(plot));
  const graph = buildGraph(plot, rooms);
  const list = [...graph.values()];
  const perimeter = list.filter((g) => g.touchesPlot);
  const frontPool = perimeter.length ? perimeter : list;
  const frontMost = frontPool.slice().sort((a, b) => a.box[2] - b.box[2])[0]!;

  // 1. Preserve bakeries, bars, shops, small shop dwellings, and tiny lots without forcing an atrium.
  if (opts.isBakery) {
    frontMost.room.use = "taberna";
    const work = list.filter((g) => g !== frontMost && g.area > 12).sort((a, b) => b.area - a.area)[0];
    if (work) work.room.use = "bakery";
    return { planKind: "shop-dwelling" };
  }
  if (opts.isBar || opts.shopOnly || !opts.domus || rooms.length < 5 || plotW < 7 || plotD < 10 || plotArea < 90) {
    frontMost.room.use = opts.isBar ? "shop" : (opts.shopOnly || opts.shops ? "taberna" : "room");
    for (const g of list) {
      if (g === frontMost) continue;
      if (opts.shopOnly || opts.isBar) g.room.use = g.touchesPlot && g.box[2] < pn + 1.5 ? "taberna" : "store";
      else g.room.use = g.area >= 6 ? "cubiculum" : "store";
    }
    return { planKind: rooms.length <= 4 || opts.shopOnly || opts.isBar ? "shop-dwelling" : "irregular" };
  }

  // 2. Score (fauces, atrium) hypotheses using graph topology, room shape, and axial alignment.
  const atriumCandidates = list.filter((g) => fitsAtriumCourt(g) && g.neighbors.size >= 3);
  if (!atriumCandidates.length) {
    frontMost.room.use = opts.shops ? "taberna" : "fauces";
    for (const g of list) {
      if (g === frontMost) continue;
      if (g.hasNestedHole) g.room.use = "peristyle";
      else if (g.nestedInside) { g.room.use = "garden"; g.room.unroofed = true; }
      else if (g.area >= 32 && g.minDim >= 4.5 && g.touchesPlot) { g.room.use = "garden"; g.room.unroofed = true; }
      else g.room.use = g.area >= 7 && g.aspect <= 2.2 ? "cubiculum" : "store";
    }
    return { planKind: "irregular" };
  }

  interface Candidate {
    atrium: RoomGeom;
    fauces: RoomGeom;
    dir: Point2;
    tablinum: RoomGeom | undefined;
    rearCourt: RoomGeom | undefined;
    score: number;
  }
  let best: Candidate | null = null;
  const minFrontZ = Math.min(...frontPool.map((g) => g.box[2]));

  for (const atrium of atriumCandidates) {
    const entryNeighbors = [...atrium.neighbors.keys()]
      .map((id) => graph.get(id)!)
      .filter((g) => g.touchesPlot && g.area <= 42 && !g.hasNestedHole);
    const entries = entryNeighbors.length ? entryNeighbors : (atrium.touchesPlot ? [atrium] : [frontMost]);
    const smallNeighborCount = [...atrium.neighbors.keys()]
      .map((id) => graph.get(id)!)
      .filter((g) => g.area >= 4 && g.area <= 35).length;

    for (const fauces of entries) {
      const dx = fauces === atrium ? 0 : atrium.cx - fauces.cx;
      const dz = fauces === atrium ? 1 : atrium.cz - fauces.cz;
      const dLen = Math.hypot(dx, dz) || 1;
      const dir: Point2 = [dx / dLen, dz / dLen];
      const lat: Point2 = [-dir[1], dir[0]];

      // Look for an axial tablinum directly behind the atrium along +dir.
      let tablinum: RoomGeom | undefined, bestTab = -Infinity;
      for (const nid of atrium.neighbors.keys()) {
        const g = graph.get(nid)!;
        if (g === fauces || g.hasNestedHole || g.nestedInside) continue;
        const along = (g.cx - atrium.cx) * dir[0] + (g.cz - atrium.cz) * dir[1];
        const side = Math.abs((g.cx - atrium.cx) * lat[0] + (g.cz - atrium.cz) * lat[1]);
        if (along <= 1.2 || side > Math.max(2.9, Math.max(atrium.w, atrium.d) * 0.45)) continue;
        if (g.area < 9 || g.area > 70 || g.minDim < 2.4 || g.aspect > 2.3) continue;
        const span = atrium.neighbors.get(nid) ?? 0;
        const s = 4 - side * 0.7 + Math.min(3.5, span) * 0.6 + (g.area >= 14 && g.area <= 48 ? 1.5 : 0);
        if (s > bestTab) { bestTab = s; tablinum = g; }
      }

      // Look for a rear open court (peristyle or garden) beyond the atrium along +dir.
      const rearCourt = list
        .filter((g) => g !== atrium && g !== fauces && g !== tablinum
          && (g.hasNestedHole || (g.area >= 28 && g.minDim >= 4.5))
          && ((g.cx - atrium.cx) * dir[0] + (g.cz - atrium.cz) * dir[1]) > 2.5)
        .sort((a, b) => b.area - a.area)[0];

      const depthOver = Math.max(0, fauces.box[2] - minFrontZ);
      const frontBias = fauces.touchesFront ? 14.0
        : depthOver <= 2.2 ? 6.0
        : -Math.min(14.0, depthOver * 0.65);
      const narrowFauces = fauces !== atrium && fauces.minDim <= 3.6 ? 2.5 : fauces !== atrium ? 0.5 : -1;
      const sizeScore = atrium.area >= 28 && atrium.area <= 185 ? 2.5 : 1.0;
      const score =
        smallNeighborCount * 1.4
        + Math.min(8, atrium.neighbors.size) * 0.9
        + frontBias
        + narrowFauces
        + sizeScore
        + (tablinum ? 5.0 : 0)
        + (rearCourt ? 3.5 : 0)
        - (atrium.touchesPlot ? 0.6 : 0);

      if (!best || score > best.score) best = { atrium, fauces, dir, tablinum, rearCourt, score };
    }
  }

  if (!best) return { planKind: "irregular" };
  const { atrium, fauces, dir, tablinum } = best;
  const lat: Point2 = [-dir[1], dir[0]];
  const assigned = new Set<string>([atrium.room.id]);
  atrium.room.use = "atrium";
  if (fauces !== atrium) {
    fauces.room.use = "fauces";
    assigned.add(fauces.room.id);
  }
  if (tablinum) {
    tablinum.room.use = "tablinum";
    assigned.add(tablinum.room.id);
  }

  // If the best atrium sits behind a front shop/vestibule strip, keep the front-most street room open too.
  if (fauces.box[2] > minFrontZ + 3.0 && !assigned.has(frontMost.room.id)) {
    frontMost.room.use = opts.shops ? "taberna" : "fauces";
    assigned.add(frontMost.room.id);
  }

  // 3. Identify rear peristyle(s) and uncolonnaded garden(s) behind the atrium.
  let hasPeristyle = false;
  for (const g of list) {
    if (assigned.has(g.room.id)) continue;
    if (g.hasNestedHole) {
      g.room.use = "peristyle";
      assigned.add(g.room.id);
      hasPeristyle = true;
      continue;
    }
    if (g.nestedInside) {
      g.room.use = "garden";
      g.room.unroofed = true;
      assigned.add(g.room.id);
      continue;
    }
  }
  const rearOpen = list
    .filter((g) => !assigned.has(g.room.id) && g.area >= 28 && g.minDim >= 4.5
      && ((g.cx - atrium.cx) * dir[0] + (g.cz - atrium.cz) * dir[1]) > 2.0)
    .sort((a, b) => b.area - a.area);
  for (const court of rearOpen.slice(0, 2)) {
    if (court.area >= 65 && court.minDim >= 7.0) {
      court.room.use = "peristyle";
      hasPeristyle = true;
    } else {
      court.room.use = "garden";
      court.room.unroofed = true;
    }
    assigned.add(court.room.id);
  }

  // 4. Street-front flanking tabernae (only on the actual street frontage facing -z, never on party walls).
  for (const g of perimeter) {
    if (assigned.has(g.room.id)) continue;
    const along = (g.cx - atrium.cx) * dir[0] + (g.cz - atrium.cz) * dir[1];
    if (opts.shops && g.touchesFront && g.box[2] <= minFrontZ + 2.2 && along < -1.0 && g.area >= 8 && g.minDim >= 2.2) {
      g.room.use = "taberna";
      assigned.add(g.room.id);
    }
  }

  // 5. Andron corridor beside tablinum connecting atrium to rear zone.
  if (tablinum) {
    for (const nid of atrium.neighbors.keys()) {
      const g = graph.get(nid)!;
      if (assigned.has(g.room.id)) continue;
      const along = (g.cx - atrium.cx) * dir[0] + (g.cz - atrium.cz) * dir[1];
      if (along > 0.5 && g.minDim <= 2.3 && g.aspect >= 1.8) {
        g.room.use = "corridor";
        assigned.add(g.room.id);
      }
    }
  }

  // 6. Alae flanking the rear corners of the atrium (at most one per side).
  const alaSides = new Set<number>();
  for (const nid of atrium.neighbors.keys()) {
    const g = graph.get(nid)!;
    if (assigned.has(g.room.id)) continue;
    const along = (g.cx - atrium.cx) * dir[0] + (g.cz - atrium.cz) * dir[1];
    const sideCoord = (g.cx - atrium.cx) * lat[0] + (g.cz - atrium.cz) * lat[1];
    const side = sideCoord >= 0 ? 1 : -1;
    const span = atrium.neighbors.get(nid) ?? 0;
    if (!alaSides.has(side) && along >= 0 && Math.abs(sideCoord) >= 2.0 && g.area >= 6 && g.area <= 24 && span >= 2.0) {
      g.room.use = "ala";
      assigned.add(g.room.id);
      alaSides.add(side);
    }
  }

  // 7. Triclinium (main dining room off peristyle/garden or beside tablinum).
  const courts = list.filter((g) => g.room.use === "peristyle" || g.room.use === "garden");
  const triclinium = list
    .filter((g) => !assigned.has(g.room.id) && g.area >= 15 && g.area <= 72 && g.minDim >= 3.2 && g.aspect <= 2.2
      && (courts.some((c) => g.neighbors.has(c.room.id)) || (tablinum && g.neighbors.has(tablinum.room.id)) || g.neighbors.has(atrium.room.id)))
    .sort((a, b) => b.area - a.area)[0];
  if (triclinium) {
    triclinium.room.use = "triclinium";
    assigned.add(triclinium.room.id);
  }

  // 8. Kitchen (culina), stairs, cubicula, corridors, and storerooms.
  let hasKitchen = false, hasStairs = false;
  const remaining = list.filter((g) => !assigned.has(g.room.id)).sort((a, b) => a.area - b.area);
  for (const g of remaining) {
    if (!hasStairs && g.area < 5.5 && g.neighbors.has(atrium.room.id)) {
      g.room.use = "stairs";
      hasStairs = true;
      continue;
    }
    if (g.minDim < 2.0 && g.aspect >= 2.1) {
      g.room.use = "corridor";
      continue;
    }
    if (!hasKitchen && g.area >= 5 && g.area <= 18 && !g.neighbors.has(atrium.room.id)) {
      g.room.use = "kitchen";
      hasKitchen = true;
      continue;
    }
    if (g.area >= 5 && g.area <= 26 && g.aspect <= 2.3
      && (g.neighbors.has(atrium.room.id) || courts.some((c) => g.neighbors.has(c.room.id)))) {
      g.room.use = "cubiculum";
      continue;
    }
    g.room.use = g.area >= 6 && g.aspect <= 2.1 ? "cubiculum" : "store";
  }
  if (!hasKitchen) {
    const fallbackKitchen = remaining.find((g) => g.room.use === "store" && g.area >= 5)
      ?? remaining.find((g) => g.room.use === "cubiculum" && g.area >= 5 && g.area <= 16);
    if (fallbackKitchen) fallbackKitchen.room.use = "kitchen";
  }

  return { planKind: hasPeristyle ? "atrium-peristyle" : "atrium", axis: dir };
}
