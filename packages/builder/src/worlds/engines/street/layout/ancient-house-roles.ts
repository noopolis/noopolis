// Evidence-driven Roman domestic room-role inference (layout layer: zero three.js, zero city names).
// Infers fauces, atrium, tablinum, alae, peristyle/garden, triclinium, cubicula, kitchen, corridor, and store
// from room polygons, adjacency graph, plot perimeter, and orthogonal axis. Preserves small shop dwellings
// and irregular plans without forcing an atrium or inventing a tablinum where the plan does not support one.
import { pointInRing, ringArea, type Point2 } from "../../../shared/layout/index.ts";
import { courtOpening, type HousePlanKind, type HouseRoom } from "./ancient-house-plan.ts";
import { boxOf, insidePoint, nearestOnRing, projectOnSegment } from "./city-map-plane.ts";

export interface RoleInferenceOptions {
  domus: boolean;
  shops: boolean;
  shopOnly: boolean;
  isBakery?: boolean;
  isBar?: boolean;
  isNonDomus?: boolean;
  entryId?: string;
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
  fillRatio: number;
  plotDist: number;
  touchesPlot: boolean;
  touchesFront: boolean;
  nestedInside: string | null;
  hasNestedHole: boolean;
  neighbors: Map<string, number>;
}

const proj = (g: RoomGeom, origin: RoomGeom, axis: Point2): number =>
  (g.cx - origin.cx) * axis[0] + (g.cz - origin.cz) * axis[1];

function edgeContact(a: readonly Point2[], b: readonly Point2[]): { dist: number; span: number } {
  let bestDist = Infinity, bestSpan = 0;
  for (let i = 0; i < a.length; i++) {
    const p = a[i]!, q = a[(i + 1) % a.length]!;
    const dx = q[0] - p[0], dz = q[1] - p[1], len = Math.hypot(dx, dz);
    if (len < 0.25) continue;
    for (let j = 0; j < b.length; j++) {
      const r = b[j]!, s = b[(j + 1) % b.length]!;
      const u = projectOnSegment(r, p, q).t, v = projectOnSegment(s, p, q).t;
      const lo = Math.min(u, v), hi = Math.max(u, v), span = (hi - lo) * len;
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
  const plotMinZ = boxOf(plot)[2];
  for (const room of rooms) {
    const box = boxOf(room.ring);
    const w = box[1] - box[0], d = box[3] - box[2], minDim = Math.min(w, d), maxDim = Math.max(w, d);
    const [ix, iz] = insidePoint(room.ring);
    const bcx = (box[0] + box[1]) * 0.5, bcz = (box[2] + box[3]) * 0.5;
    const [cx, cz] = pointInRing([bcx, bcz], room.ring) ? [bcx, bcz] : [ix, iz];
    const area = Math.abs(ringArea(room.ring));
    let plotDist = Infinity, touchesFront = false;
    for (const p of room.ring) {
      const hit = nearestOnRing(p, plot);
      if (hit.distance < plotDist) plotDist = hit.distance;
      if (hit.distance < 1.15 && hit.at[1] <= plotMinZ + 2.8) {
        let [nx, nz] = hit.normal;
        if (pointInRing([hit.at[0] + nx * 0.05, hit.at[1] + nz * 0.05], plot)) { nx = -nx; nz = -nz; }
        if (nz < -0.4) touchesFront = true;
      }
    }
    byId.set(room.id, {
      room, area, box, cx, cz, w, d, minDim, maxDim, aspect: maxDim / Math.max(0.25, minDim),
      fillRatio: area / Math.max(0.1, w * d), plotDist, touchesPlot: plotDist < 1.15, touchesFront,
      nestedInside: null, hasNestedHole: false, neighbors: new Map(),
    });
  }
  const linkNested = (outer: RoomGeom, inner: RoomGeom): void => {
    inner.nestedInside = outer.room.id;
    outer.hasNestedHole = true;
    const span = Math.min(inner.w, inner.d);
    outer.neighbors.set(inner.room.id, span);
    inner.neighbors.set(outer.room.id, span);
  };
  const list = [...byId.values()];
  for (let i = 0; i < list.length; i++) {
    const a = list[i]!;
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j]!;
      if (b.box[0] > a.box[1] + 1.5 || b.box[1] < a.box[0] - 1.5 || b.box[2] > a.box[3] + 1.5 || b.box[3] < a.box[2] - 1.5) continue;
      if (b.box[0] > a.box[0] && b.box[1] < a.box[1] && b.box[2] > a.box[2] && b.box[3] < a.box[3]
        && b.room.ring.every((p) => pointInRing(p, a.room.ring))) { linkNested(a, b); continue; }
      if (a.box[0] > b.box[0] && a.box[1] < b.box[1] && a.box[2] > b.box[2] && a.box[3] < b.box[3]
        && a.room.ring.every((p) => pointInRing(p, b.room.ring))) { linkNested(b, a); continue; }
      const { dist, span } = edgeContact(a.room.ring, b.room.ring);
      if (dist < 1.35 && span >= 0.45) { a.neighbors.set(b.room.id, span); b.neighbors.set(a.room.id, span); }
    }
  }
  return byId;
}

const fitsAtriumCourt = (g: RoomGeom): boolean =>
  !g.hasNestedHole && !g.nestedInside && g.area >= 24 && g.area <= 225 && g.minDim >= 3.5 && g.aspect <= 2.45
  && courtOpening({ ...g.room, use: "atrium" }) !== undefined;

const snapCardinal = (fauces: RoomGeom, atrium: RoomGeom): Point2 => {
  if (fauces === atrium) return [0, 1];
  const dx = atrium.cx - fauces.cx, dz = atrium.cz - fauces.cz;
  if (fauces.touchesFront && Math.abs(dx) <= Math.abs(dz) * 1.45 && dz >= 0) return [0, 1];
  return Math.abs(dz) >= Math.abs(dx) ? [0, dz >= 0 ? 1 : -1] : [dx >= 0 ? 1 : -1, 0];
};

/** Infers Roman room uses from plan geometry and adjacency; mutates `rooms[i].use` in place. */
export function inferRomanHouseRoles(plot: readonly Point2[], rooms: HouseRoom[], opts: RoleInferenceOptions): RoleInferenceResult {
  if (!rooms.length) return { planKind: "irregular" };
  const [pl, pr, pn, pf] = boxOf(plot), plotW = pr - pl, plotD = pf - pn, plotArea = Math.abs(ringArea(plot));
  const graph = buildGraph(plot, rooms), list = [...graph.values()];
  const perimeter = list.filter((g) => g.touchesPlot), frontPool = perimeter.length ? perimeter : list;
  const frontMost = frontPool.slice().sort((a, b) => a.box[2] - b.box[2])[0]!;

  // 1. Preserve bakeries, bars, explicit non-domus works, and small/narrow shop dwellings.
  if (opts.isBakery) {
    if (list.length === 1) {
      frontMost.room.use = "bakery";
      return { planKind: "shop-dwelling" };
    }
    frontMost.room.use = "taberna";
    const work = list.filter((g) => g !== frontMost && g.area > 12).sort((a, b) => b.area - a.area)[0]
      ?? list.filter((g) => g !== frontMost).sort((a, b) => b.area - a.area)[0];
    if (work) work.room.use = "bakery";
    const others = list.filter((g) => g !== frontMost && g !== work).sort((a, b) => b.area - a.area);
    let hasKnead = false, hasStable = false;
    for (const g of others) {
      if (!hasKnead && g.area >= 10 && (!work || work.neighbors.has(g.room.id))) {
        g.room.use = "room";
        hasKnead = true;
      } else if (!hasStable && g.area >= 12) {
        g.room.use = "store";
        hasStable = true;
      } else if (g.area >= 7 && g.area <= 28 && g.aspect <= 2.3) {
        g.room.use = "cubiculum";
      } else {
        g.room.use = "store";
      }
    }
    return { planKind: "shop-dwelling" };
  }
  const preserveSimple = (): RoleInferenceResult => {
    frontMost.room.use = opts.isBar ? "shop" : (opts.shopOnly || opts.shops || opts.isNonDomus ? "taberna" : "room");
    let barDining = false;
    for (const g of list) {
      if (g === frontMost) continue;
      if (opts.isBar && !barDining && g.area >= 8 && !(g.touchesPlot && g.box[2] < pn + 1.5)) {
        g.room.use = "triclinium";
        barDining = true;
      } else {
        g.room.use = opts.shopOnly || opts.isBar || opts.isNonDomus
          ? (g.touchesPlot && g.box[2] < pn + 1.5 ? "taberna" : "store")
          : (g.area >= 6 ? "cubiculum" : "store");
      }
    }
    return { planKind: rooms.length <= 4 || opts.shopOnly || opts.isBar || opts.isNonDomus ? "shop-dwelling" : "irregular" };
  };
  if (opts.isBar || opts.isNonDomus || rooms.length < 5 || plotW < 7 || plotD < 10 || plotArea < 90) return preserveSimple();

  // 2. Plan-evidence domus check: mistagged shop/works plots still qualify when strong atrium evidence exists.
  const smallNb = (g: RoomGeom): number =>
    [...g.neighbors.keys()].map((id) => graph.get(id)!).filter((n) => n.area >= 3.5 && n.area <= 35).length;
  const strictEvidence = !opts.domus || opts.shopOnly;
  const atriumCandidates = list.filter((g) => fitsAtriumCourt(g)
    && (strictEvidence ? (rooms.length >= 7 && plotArea >= 140 && g.area >= 30 && g.minDim >= 4.0 && g.neighbors.size >= 4 && smallNb(g) >= 3)
      : g.neighbors.size >= 3));
  if (!atriumCandidates.length) {
    if (strictEvidence) return preserveSimple();
    frontMost.room.use = opts.shops ? "taberna" : "fauces";
    for (const g of list) {
      if (g === frontMost) continue;
      if (g.hasNestedHole) g.room.use = "peristyle";
      else if (g.nestedInside || (g.area >= 32 && g.minDim >= 4.5 && g.touchesPlot)) { g.room.use = "garden"; g.room.unroofed = true; }
      else g.room.use = g.area >= 7 && g.aspect <= 2.2 ? "cubiculum" : "store";
    }
    return { planKind: "irregular" };
  }

  // 3. Score (fauces, optional vestibule, atrium, orthogonal axis) hypotheses.
  let best: { atrium: RoomGeom; fauces: RoomGeom; vestibule: RoomGeom | undefined; dir: Point2; score: number } | null = null;
  const minFrontZ = Math.min(...frontPool.map((g) => g.box[2]));
  for (const atrium of atriumCandidates) {
    const entries: { fauces: RoomGeom; vestibule: RoomGeom | undefined }[] = [];
    const seenFauces = new Set<string>();
    for (const nid of atrium.neighbors.keys()) {
      const f = graph.get(nid)!;
      if (f.touchesPlot && f.area <= 42 && !f.hasNestedHole) { entries.push({ fauces: f, vestibule: undefined }); seenFauces.add(f.room.id); }
    }
    // Support 2-room vestibules (e.g. outer fauces -> inner vestibule -> atrium).
    for (const vid of atrium.neighbors.keys()) {
      const v = graph.get(vid)!;
      if (v.area > 24 || v.hasNestedHole || v.nestedInside) continue;
      for (const fid of v.neighbors.keys()) {
        const f = graph.get(fid)!;
        if (f === atrium || seenFauces.has(f.room.id) || !f.touchesPlot || f.area > 26 || f.hasNestedHole) continue;
        entries.push({ fauces: f, vestibule: v });
        seenFauces.add(f.room.id);
      }
    }
    if (!entries.length) entries.push({ fauces: atrium.touchesPlot ? atrium : frontMost, vestibule: undefined });
    const smallCount = smallNb(atrium);
    for (const { fauces, vestibule } of entries) {
      const dir = snapCardinal(fauces, atrium), depthOver = Math.max(0, fauces.box[2] - minFrontZ);
      const entryBonus = opts.entryId && fauces.room.id === opts.entryId ? 13.0
        : fauces.touchesFront ? 7.5 : depthOver <= 2.5 ? 3.0 : -Math.min(8.5, depthOver * 0.45);
      const faucesShape = fauces === atrium ? -1.5 : (fauces.minDim <= 3.6 && fauces.area <= 22 ? 3.2 : fauces.area <= 32 ? 1.0 : -2.0);
      const sizeScore = atrium.area >= 35 && atrium.area <= 210 ? 5.5 : atrium.area >= 28 ? 2.5 : -1.5;
      const giantPenalty = atrium.area > 180 && atrium.neighbors.size < 10 ? -6.0 : 0;
      const rearCourt = list.find((g) => g !== atrium && g !== fauces && g !== vestibule
        && (g.hasNestedHole || (g.area >= 34 && g.minDim >= 4.5)) && proj(g, atrium, dir) > 2.0);
      const score = smallCount * 1.8 + Math.min(12, atrium.neighbors.size) * 1.1 + entryBonus + faucesShape + sizeScore
        + giantPenalty + (rearCourt ? (rearCourt.area > atrium.area ? 5.5 : 3.5) : 0) + (dir[1] > 0.5 ? 2.5 : 0)
        - (vestibule ? 0.9 : 0) - (atrium.touchesPlot ? 0.5 : 0);
      if (!best || score > best.score) best = { atrium, fauces, vestibule, dir, score };
    }
  }

  if (!best) return preserveSimple();
  const { atrium, fauces, vestibule, dir } = best, lat: Point2 = [-dir[1], dir[0]];
  const assigned = new Set<string>([atrium.room.id]);
  atrium.room.use = "atrium";
  if (fauces !== atrium) { fauces.room.use = "fauces"; assigned.add(fauces.room.id); }
  if (vestibule && !assigned.has(vestibule.room.id)) { vestibule.room.use = "fauces"; assigned.add(vestibule.room.id); }

  // 4. Identify rear peristyle(s), wrapping porticoes, and uncolonnaded gardens BEFORE picking tablinum.
  let peristyleCount = 0;
  const rearZoneIds = new Set<string>(), wrappingPorticoes = new Set<string>();
  const markRear = (g: RoomGeom, use: HouseRoom["use"], unroofed = false): void => {
    g.room.use = use;
    if (unroofed) g.room.unroofed = true;
    assigned.add(g.room.id);
    rearZoneIds.add(g.room.id);
  };
  for (const g of list) {
    if (assigned.has(g.room.id)) continue;
    if (g.hasNestedHole) { markRear(g, "peristyle"); peristyleCount++; }
    else if (g.nestedInside) markRear(g, "garden", true);
  }
  const singlePeristyles = list
    .filter((g) => !assigned.has(g.room.id) && g.area >= 115 && g.minDim >= 8.0 && (!g.touchesFront || g.area >= 180)
      && (g.neighbors.size >= 5 || g.area >= 165) && (proj(g, atrium, dir) > 1.5 || g.area >= 140))
    .sort((a, b) => (b.neighbors.size * 25 + b.area) - (a.neighbors.size * 25 + a.area));
  let primaryPeristyle: RoomGeom | undefined = list.find((g) => g.room.use === "peristyle");
  for (const court of singlePeristyles) {
    const secondAllowed = plotArea >= 1500 && court.area >= 160 && court.neighbors.size >= 9
      && (court.neighbors.has(atrium.room.id) || (primaryPeristyle && court.neighbors.has(primaryPeristyle.room.id)));
    if (peristyleCount === 0 || secondAllowed) {
      markRear(court, "peristyle");
      peristyleCount++;
      if (!primaryPeristyle) primaryPeristyle = court;
    }
  }
  // Detect 3-sided / L-shaped portico + enclosed rectangular garden pairs (common in P-LOD).
  for (const court of list.slice().sort((a, b) => b.area - a.area)) {
    if (assigned.has(court.room.id) || court.touchesFront || court.area < 55 || court.minDim < 5.0 || court.neighbors.size > 3) continue;
    const portico = [...court.neighbors.keys()].map((id) => graph.get(id)!)
      .filter((p) => !assigned.has(p.room.id) && p.area >= 42 && p.neighbors.size >= 5
        && (court.neighbors.size === 1 || (p.fillRatio < 0.76 && (court.neighbors.get(p.room.id) ?? 0) >= 5.0)))
      .sort((a, b) => b.neighbors.size - a.neighbors.size || b.area - a.area)[0];
    if (!portico) continue;
    if (peristyleCount === 0 && court.area + portico.area >= 105) {
      markRear(court, "peristyle");
      peristyleCount++;
      if (!primaryPeristyle) primaryPeristyle = court;
    } else {
      markRear(court, "garden", true);
    }
    markRear(portico, "corridor");
    wrappingPorticoes.add(portico.room.id);
  }
  // Classify remaining uncolonnaded open gardens; never grab a <=52 m2 room directly bordering the atrium before tablinum.
  for (const court of list.slice().sort((a, b) => b.area - a.area)) {
    if (assigned.has(court.room.id) || court.touchesFront || court.area < 34 || court.minDim < 4.5) continue;
    if (proj(court, atrium, dir) <= 1.5 && court.area < 90) continue;
    if (atrium.neighbors.has(court.room.id) && court.area <= 52 && court.area <= atrium.area) continue;
    if (peristyleCount > 0 && court.area < 85) continue;
    markRear(court, "garden", true);
  }
  for (const g of list) {
    if (!assigned.has(g.room.id) && g.area >= 24 && proj(g, atrium, dir) > 2.0
      && [...g.neighbors.keys()].some((id) => rearZoneIds.has(id))) rearZoneIds.add(g.room.id);
  }

  // 5. Identify axial tablinum; never invent one when a rear court directly spans the back of the atrium.
  const atriumLatSpan = Math.abs(dir[1]) > 0.5 ? atrium.w : atrium.d;
  const directAxialCourt = list.some((g) => (g.room.use === "peristyle" || g.room.use === "garden" || wrappingPorticoes.has(g.room.id))
    && atrium.neighbors.has(g.room.id) && proj(g, atrium, dir) > 1.5
    && Math.abs(proj(g, atrium, lat)) <= Math.max(3.0, atriumLatSpan * 0.55) && (atrium.neighbors.get(g.room.id) ?? 0) >= 3.2);
  let tablinum: RoomGeom | undefined, bestTab = -Infinity;
  for (const nid of atrium.neighbors.keys()) {
    const g = graph.get(nid)!;
    if (assigned.has(g.room.id) || g.touchesFront || g.hasNestedHole || g.nestedInside) continue;
    const along = proj(g, atrium, dir), sideAtrium = Math.abs(proj(g, atrium, lat)), sideFauces = Math.abs(proj(g, fauces, lat));
    if (along <= 1.2 || sideAtrium > Math.max(3.4, atriumLatSpan * 0.52) || g.area < 9 || g.area > 58 || g.minDim < 2.4 || g.aspect > 2.15) continue;
    const bridgesRear = [...g.neighbors.keys()].some((id) => id !== atrium.room.id && rearZoneIds.has(id));
    if (directAxialCourt && (!bridgesRear || sideAtrium > Math.max(2.4, atriumLatSpan * 0.32))) continue;
    const s = 4.5 - sideAtrium * 1.1 - sideFauces * 0.3 + Math.min(4.5, atrium.neighbors.get(nid) ?? 0) * 0.85
      + (bridgesRear ? 6.0 : 0) + (!g.touchesPlot ? 2.2 : 0) + (g.area >= 13 && g.area <= 46 && g.aspect <= 1.65 ? 1.8 : 0);
    if (s > bestTab) { bestTab = s; tablinum = g; }
  }
  if (tablinum && bestTab >= 3.0) { tablinum.room.use = "tablinum"; assigned.add(tablinum.room.id); }
  else tablinum = undefined;

  // 6. Front flanking tabernae, andron corridor, alae, triclinium, kitchen, stairs, cubicula, and stores.
  if (fauces.box[2] > minFrontZ + 3.0 && !assigned.has(frontMost.room.id)) {
    frontMost.room.use = opts.shops ? "taberna" : "fauces";
    assigned.add(frontMost.room.id);
  }
  for (const g of perimeter) {
    if (!assigned.has(g.room.id) && opts.shops && g.touchesFront && g.box[2] <= minFrontZ + 2.2
      && proj(g, atrium, dir) < -1.0 && g.area >= 8 && g.minDim >= 2.2) { g.room.use = "taberna"; assigned.add(g.room.id); }
  }
  if (tablinum) {
    for (const nid of atrium.neighbors.keys()) {
      const g = graph.get(nid)!;
      if (!assigned.has(g.room.id) && proj(g, atrium, dir) > 0.5 && g.minDim <= 2.3 && g.aspect >= 1.8) {
        g.room.use = "corridor";
        assigned.add(g.room.id);
      }
    }
  }
  const alaSides = new Set<number>();
  for (const nid of atrium.neighbors.keys()) {
    const g = graph.get(nid)!;
    if (assigned.has(g.room.id)) continue;
    const sideCoord = proj(g, atrium, lat), side = sideCoord >= 0 ? 1 : -1;
    if (!alaSides.has(side) && proj(g, atrium, dir) >= 0 && Math.abs(sideCoord) >= 2.0
      && g.area >= 6 && g.area <= 24 && (atrium.neighbors.get(nid) ?? 0) >= 2.0) {
      g.room.use = "ala";
      assigned.add(g.room.id);
      alaSides.add(side);
    }
  }
  const courts = list.filter((g) => g.room.use === "peristyle" || g.room.use === "garden");
  const triclinium = list
    .filter((g) => !assigned.has(g.room.id) && g.area >= 15 && g.area <= 72 && g.minDim >= 3.2 && g.aspect <= 2.2
      && (courts.some((c) => g.neighbors.has(c.room.id)) || (tablinum && g.neighbors.has(tablinum.room.id)) || g.neighbors.has(atrium.room.id)))
    .sort((a, b) => b.area - a.area)[0];
  if (triclinium) { triclinium.room.use = "triclinium"; assigned.add(triclinium.room.id); }
  let hasKitchen = false, hasStairs = false;
  const remaining = list.filter((g) => !assigned.has(g.room.id)).sort((a, b) => a.area - b.area);
  for (const g of remaining) {
    if (g.area >= 90 && g.minDim >= 6.5) { g.room.use = "garden"; g.room.unroofed = true; continue; }
    if (!hasStairs && g.area < 5.5 && g.neighbors.has(atrium.room.id)) { g.room.use = "stairs"; hasStairs = true; continue; }
    if (g.minDim < 2.0 && g.aspect >= 2.1) { g.room.use = "corridor"; continue; }
    if (!hasKitchen && g.area >= 5 && g.area <= 18 && !g.neighbors.has(atrium.room.id)) { g.room.use = "kitchen"; hasKitchen = true; continue; }
    if (g.area >= 5 && g.area <= 26 && g.aspect <= 2.3
      && (g.neighbors.has(atrium.room.id) || courts.some((c) => g.neighbors.has(c.room.id)))) { g.room.use = "cubiculum"; continue; }
    g.room.use = g.area >= 6 && g.aspect <= 2.1 ? "cubiculum" : "store";
  }
  if (!hasKitchen) {
    const fallback = remaining.find((g) => g.room.use === "store" && g.area >= 5)
      ?? remaining.find((g) => g.room.use === "cubiculum" && g.area >= 5 && g.area <= 16);
    if (fallback) fallback.room.use = "kitchen";
  }
  return { planKind: peristyleCount > 0 ? "atrium-peristyle" : "atrium", axis: dir };
}
