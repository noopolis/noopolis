// Places Pompeii AD 79 inscriptions, Forum monument wall/floor schemes, House of the Faun mosaics,
// and House of the Tragic Poet frescoes/mosaics (bound directly to real housekit surface IDs) onto CityMap.
import { inFootprint, type Point2 } from "../../../shared/layout/index.ts";
import { paintHouseSolids } from "./ancient-paintings-house.ts";
import {
  makeFloorSurface, makeWallSurface, paintFloorSurface, paintInscriptionOnWall, paintWallSurface,
} from "./ancient-paintings-kit.ts";
import {
  PaintingAtlasLayer, isSafeInscription,
  type FloorPaintingKind, type InscriptionRecord, type PaintingAtlasLayerId,
  type PaintingQuad, type PompeianStyle,
} from "./ancient-paintings-types.ts";
import { landmarkBaseY, landmarkFrame, type LandmarkFrame } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { mapLandmark } from "./city-map-landmarks.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { findCityById } from "./city-registry.ts";
import { housePoint, pompeiiHouseMesh } from "./pompeii-house-kit.ts";
import { housePlotId, pompeiiHouse } from "./pompeii-house-plan.ts";
import { paintAbbondanzaPilotHouse } from "./pompeii-abbondanza-pilot.ts";
import { HALL_WALL_DEPTH, hallWall } from "./pompeii-hall-walls.ts";
import { inscribedRect } from "./pompeii-landmark-district.ts";
import { POMPEII_EXCLUDED_ADDRESSES, POMPEII_INSCRIPTIONS } from "./pompeii-paintings-inscriptions.ts";
import { isisInscriptionWallSegment, placeIsisRoomPaintings, placeIsisStreetPaintings } from "./pompeii-paintings-isis.ts";
import { TRAGIC_POET_FLOOR_BINDINGS, TRAGIC_POET_WALL_BINDINGS } from "./pompeii-paintings-rooms.ts";
import { extractLandmarkWallSegments, type WallSegment } from "./pompeii-paintings-walls.ts";

export interface PlacedInscription {
  readonly record: InscriptionRecord; readonly slotIndex: number; readonly buildingIndex: number;
  readonly buildingName: string; readonly worldPos: readonly [number, number]; readonly quad: PaintingQuad;
}
export interface PlacedCityPaintings {
  readonly quads: readonly PaintingQuad[]; readonly inscriptions: readonly PlacedInscription[]; readonly tragicPoetBuildingIndex: number | null;
}

const fullCache = new WeakMap<CityMap, PlacedCityPaintings>();
const streetCache = new WeakMap<CityMap, readonly PaintingQuad[]>();
const roomCache = new WeakMap<CityMap, readonly PaintingQuad[]>();

function namedBuildings(map: CityMap): Map<string, MapBuilding> {
  const byName = new Map<string, MapBuilding>();
  for (const b of map.buildings) {
    if (!b.hidden && !b.outline && b.name) byName.set(b.name.toLowerCase(), b);
  }
  return byName;
}

// Landmark frames come straight from each building's footprint (b.rings[0]), the same frame the exterior and interior
// builders use, so a later rebake of the footprint moves exterior, painted walls and interior together.
const forumLandmarkFrame = (b: MapBuilding): LandmarkFrame => landmarkFrame(b.rings[0] ?? []);

function outerNormal(a: Point2, b: Point2, rings: readonly (readonly Point2[])[]): Point2 {
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
  let nx = dz / len, nz = -dx / len;
  const mx = (a[0] + b[0]) * 0.5, mz = (a[1] + b[1]) * 0.5;
  if (inFootprint([mx + nx * 0.12, mz + nz * 0.12], rings)) { nx = -nx; nz = -nz; }
  return [nx, nz];
}

function directionBias(wallFace: string, normal: Point2): number {
  const s = wallFace.toLowerCase();
  const hasNorth = s.includes("north"), hasSouth = s.includes("south");
  let score = 0;
  if (hasSouth || (!hasNorth && (s.includes("abbondanza") || s.includes("terme")))) score += normal[1] * 1.4;
  if (hasNorth || (!hasSouth && s.includes("fortuna"))) score += -normal[1] * 1.4;
  if (s.includes("east") || s.includes("foro")) score += normal[0] * 1.2;
  if (s.includes("west")) score += -normal[0] * 1.2;
  return score;
}

function findBuildingForInscription(
  map: CityMap, byName: ReadonlyMap<string, MapBuilding>, rec: InscriptionRecord, pt: Point2,
): MapBuilding | undefined {
  if (rec.buildingHint) {
    const hit = byName.get(rec.buildingHint.toLowerCase());
    if (hit) return hit;
  }
  const near = map.buildingsNear(pt[0], pt[1], 8).filter((b) => !b.hidden && !b.outline && (b.rings[0]?.length ?? 0) >= 3);
  if (!near.length) return undefined;
  const inside = near.find((b) => inFootprint(pt, b.rings));
  if (inside) return inside;
  return near.sort((a, b) => Math.hypot(a.centre[0] - pt[0], a.centre[1] - pt[1]) - Math.hypot(b.centre[0] - pt[0], b.centre[1] - pt[1]))[0];
}

function houseExteriorWallSegments(map: CityMap, b: MapBuilding): WallSegment[] | null {
  if (b.name !== "Casa col Cave canem" && b.name !== "Fullonica of Stephanus" && b.name !== "Thermopolium of Vetutius Placidus") return null;
  const plan = pompeiiHouse(b);
  if (!plan) return null;
  const mesh = pompeiiHouseMesh(plan, false), base = GROUND_Y + b.base + plan.sill;
  const streetDoors = plan.doors.filter(([from]) => from === "street").map(([, , x, z, w]) => {
    const p = housePoint(plan, b.base, [x, 0, z]);
    return { x: p[0], z: p[2], half: (w * 0.5 + 0.58) / CITY_UNIT };
  });
  const isBlocked = (a: Point2, p: Point2, normal: Point2): boolean => [0.35, 1.15, 1.85].some((d) => {
    const probe: Point2 = [(a[0] + p[0]) * 0.5 + normal[0] * d, (a[1] + p[1]) * 0.5 + normal[1] * d];
    return map.buildingsNear(probe[0], probe[1], 1).some(
      (o) => o !== b && !o.hidden && !o.outline && o.top > b.base + 0.8 && inFootprint(probe, o.rings),
    );
  });
  const out: WallSegment[] = [], upper: WallSegment[] = [];
  let edgeCounter = 0;
  for (const [ownerId, owner] of mesh.owners) {
    if (!ownerId.startsWith(`${plan.id}/wall/`)) continue;
    for (const face of owner.faces) {
      if (face.points.length !== 4) continue;
      const ys = face.points.map((p) => p[1] ?? 0);
      const yMin = Math.min(...ys), yMax = Math.max(...ys);
      const isPier = yMin >= 0.72 && yMin <= 0.96 && yMax >= 2.2;
      const isUpper = !isPier && yMin >= 2.4 && yMax >= yMin + 1.0;
      if (!isPier && !isUpper) continue;
      const p0 = housePoint(plan, b.base, face.points[0]!), p1 = housePoint(plan, b.base, face.points[1]!);
      let a: Point2 = [p0[0], p0[2]], p: Point2 = [p1[0], p1[2]], len = Math.hypot(p[0] - a[0], p[1] - a[1]);
      if (len < (isPier ? 0.36 : 0.65)) continue;
      if (isPier) {
        const ux = (p[0] - a[0]) / len, uz = (p[1] - a[1]) / len;
        let t0 = 0, t1 = len;
        for (const d of streetDoors) {
          const proj = (d.x - a[0]) * ux + (d.z - a[1]) * uz, perp = Math.abs((d.x - a[0]) * -uz + (d.z - a[1]) * ux);
          if (perp <= 0.35) { if (proj < len * 0.5) t0 = Math.max(t0, proj + d.half); else t1 = Math.min(t1, proj - d.half); }
        }
        if (t1 - t0 < 0.22) continue;
        a = [a[0] + ux * t0, a[1] + uz * t0]; p = [p0[0] + ux * t1, p0[2] + uz * t1]; len = t1 - t0;
      }
      const normal = outerNormal(a, p, b.rings);
      if (isBlocked(a, p, normal)) continue;
      const yBase = isPier ? base : base + yMin / CITY_UNIT - 0.36;
      (isPier ? out : upper).push({ a, b: p, normal, yBase, len, edgeIndex: edgeCounter++, indoor: false });
    }
  }
  return out.length ? out : (upper.length ? upper : null);
}

function buildingWallSegments(map: CityMap, b: MapBuilding): WallSegment[] {
  if (b.name === "Temple of Isis") return [isisInscriptionWallSegment(map, b)];
  const housePiers = houseExteriorWallSegments(map, b);
  if (housePiers) return housePiers;
  if (mapLandmark(map, b)) return extractLandmarkWallSegments(map, b);
  const outer = b.rings[0] ?? [];
  const base = GROUND_Y + b.base;
  const out: WallSegment[] = [];
  for (let i = 0; i < outer.length; i++) {
    const a = outer[i]!, p = outer[(i + 1) % outer.length]!;
    const len = Math.hypot(p[0] - a[0], p[1] - a[1]);
    if (len < 0.7) continue;
    const normal = outerNormal(a, p, b.rings);
    const probe: Point2 = [(a[0] + p[0]) * 0.5 + normal[0] * 0.35, (a[1] + p[1]) * 0.5 + normal[1] * 0.35];
    const blocked = map.buildingsNear(probe[0], probe[1], 1).some(
      (o) => o !== b && !o.hidden && !o.outline && o.top > b.base + 0.8 && inFootprint(probe, o.rings),
    );
    if (blocked) continue;
    out.push({ a, b: p, normal, yBase: base, len, edgeIndex: i, indoor: false });
  }
  return out;
}

function pickWallSegment(segs: readonly WallSegment[], pt: Point2, wallFace: string): WallSegment | undefined {
  let best: WallSegment | undefined, bestScore = -Infinity;
  for (const seg of segs) {
    if (seg.len < 0.22) continue;
    const mx = (seg.a[0] + seg.b[0]) * 0.5, mz = (seg.a[1] + seg.b[1]) * 0.5;
    const dist = Math.hypot(mx - pt[0], mz - pt[1]);
    const score = directionBias(wallFace, seg.normal) * 2.1 + Math.min(0.95, seg.len * 0.14) - dist * 0.14;
    if (score > bestScore) { bestScore = score; best = seg; }
  }
  return best;
}

function addFrameWall(
  quads: PaintingQuad[], f: LandmarkFrame, u0: number, v0: number, u1: number, v1: number,
  normalU: number, normalV: number, y0: number, y1: number,
  surfaceId: string, address: string, style: PompeianStyle, buildingIndex: number,
  tier: "street" | "room", indoor: boolean, insetArtwork?: PaintingAtlasLayerId,
): void {
  const a = f.at(u0, v0), b = f.at(u1, v1);
  const nx = f.u[0] * normalU + f.v[0] * normalV, nz = f.u[1] * normalU + f.v[1] * normalV;
  const nLen = Math.hypot(nx, nz) || 1;
  const surf = makeWallSurface(surfaceId, a, b, [nx / nLen, nz / nLen], y0, y1, indoor, indoor ? 0.94 : 0.88);
  if (!surf) return;
  quads.push(...paintWallSurface(surf, {
    surfaceId, address, style, ...(insetArtwork !== undefined && { insetArtwork }),
    status: "excavated", source: "forum-district-materials.json / house-tragic-poet.json", notes: surfaceId,
  }, buildingIndex, tier, POMPEII_EXCLUDED_ADDRESSES));
}

function addFrameFloor(
  quads: PaintingQuad[], f: LandmarkFrame, cu: number, cv: number, y: number, w: number, d: number,
  surfaceId: string, address: string, kind: FloorPaintingKind, buildingIndex: number,
  tier: "street" | "room", indoor: boolean, emblema?: PaintingAtlasLayerId, emblemaScale?: number,
): void {
  const [cx, cz] = f.at(cu, cv);
  const surf = makeFloorSurface(surfaceId, cx, cz, y, w, d, f.u, f.v, indoor);
  if (!surf) return;
  quads.push(...paintFloorSurface(surf, {
    surfaceId, address, kind, ...(emblema !== undefined && { emblema, ...(emblemaScale !== undefined && { emblemaScale }) }),
    status: "excavated", source: "forum-district-materials.json / house-tragic-poet.json", notes: surfaceId,
  }, buildingIndex, tier, POMPEII_EXCLUDED_ADDRESSES));
}

/** Places attested wall styles and mosaic floors on Pompeii Forum landmarks (street tier). */
function placeForumStreetPaintings(map: CityMap, byName: ReadonlyMap<string, MapBuilding>, quads: PaintingQuad[]): void {
  const get = (name: string): MapBuilding | undefined => byName.get(name.toLowerCase());

  // Basilica of Pompeii (VIII.1.1): First Style moulded stucco masonry blocks on the perimeter walls.
  const basilica = get("Basilica of Pompeii");
  if (basilica?.rings[0]) {
    const f = forumLandmarkFrame(basilica), base = landmarkBaseY(map, basilica) + 0.36;
    for (const side of [-1, 1] as const) {
      const w = hallWall(f, basilica.rings[0], side, HALL_WALL_DEPTH.basilica);
      // The same First Style wall seen from outside and, on the inner face of the perimeter wall, from the nave.
      for (const [normal, tag] of [[side, ""], [-side, "/nave"]] as const) {
        addFrameWall(quads, f, w.u0, w.v, w.u1, w.v, 0, normal, base + 0.72, base + 3.25,
          `r8-i1-p1/basilica/wall/${side > 0 ? 0 : 1}${tag}`, "VIII.1.1", "first", basilica.index, "street", false);
      }
    }
  }

  // Temple of Jupiter (VII.8.1a): Second Style architectural illusion on cella walls + opus sectile floor.
  const jupiter = get("Temple of Jupiter");
  if (jupiter?.rings[0]) {
    const f = forumLandmarkFrame(jupiter), base = landmarkBaseY(map, jupiter);
    const len = f.halfU * 1.96, wid = f.halfV * 1.96, southSign = f.u[1] >= 0 ? 1 : -1;
    const podiumY = base + 1.28, cellaU = len * 0.50, cellaC = -southSign * (len * 0.19), cellaW = wid * 0.78;
    for (const side of [-1, 1] as const) {
      addFrameWall(quads, f, cellaC - cellaU * 0.48, side * cellaW * 0.5, cellaC + cellaU * 0.48, side * cellaW * 0.5,
        0, side, podiumY + 0.04, podiumY + 3.1, `r7-i8-p1/jupiter/wall/${side > 0 ? 0 : 1}`, "VII.8.1a", "second", jupiter.index, "street", false);
    }
    addFrameWall(quads, f, cellaC + southSign * cellaU * 0.5, -cellaW * 0.46, cellaC + southSign * cellaU * 0.5, cellaW * 0.46,
      southSign, 0, podiumY + 0.04, podiumY + 3.1, "r7-i8-p1/jupiter/wall/front", "VII.8.1a", "second", jupiter.index, "street", false);
    addFrameFloor(quads, f, southSign * len * 0.18, 0, podiumY + 0.02, len * 0.24, wid * 0.76,
      "r7-i8-p1/jupiter/floor", "VII.8.1a", "opus-sectile", jupiter.index, "street", false);
  }

  // Temple of Apollo (VII.7.32): Fourth Style portico walls (the opus sectile floor belongs to the cella and lives in the interior).
  const apollo = get("Temple of Apollo");
  if (apollo?.rings[0]) {
    const f = forumLandmarkFrame(apollo), base = landmarkBaseY(map, apollo) + 0.14;
    const { cu, cv, len, wid } = inscribedRect(f, apollo.rings[0], 0.12);
    for (const side of [-1, 1] as const) {
      const innerV = cv + side * (wid / 2 - 0.38);
      addFrameWall(quads, f, cu - len * 0.44, innerV, cu + len * 0.44, innerV, 0, -side, base + 0.04, base + 2.1,
        `r7-i7-p32/apollo/portico/${side > 0 ? 0 : 1}`, "VII.7.32", "fourth-red-yellow", apollo.index, "street", false);
    }
  }

  // Building of Eumachia (VII.9.1): Third Style black (Boscotrecase) & cinnabar red interior portico walls.
  const eumachia = get("Building of Eumachia");
  if (eumachia?.rings[0]) {
    // Inner face of the perimeter wall: the outer wall plane of the shell, facing into the cryptoporticus.
    const f = forumLandmarkFrame(eumachia), base = landmarkBaseY(map, eumachia) + 0.14;
    for (const side of [-1, 1] as const) {
      const w = hallWall(f, eumachia.rings[0], side, HALL_WALL_DEPTH.eumachia);
      addFrameWall(quads, f, w.u0, w.v, w.u1, w.v, 0, -side, base + 0.04, base + 2.9,
        `r7-i9-p1/eumachia/portico/${side > 0 ? 0 : 1}`, "VII.9.1", side > 0 ? "third-black" : "third-red", eumachia.index, "street", false);
    }
  }

  // Macellum (VII.9.8): Fourth Style red/yellow panels + market still-life panels on open court portico walls.
  const macellum = get("Macellum");
  if (macellum?.rings[0]) {
    const f = forumLandmarkFrame(macellum), base = landmarkBaseY(map, macellum) + 0.12;
    // Inner face of the north and south perimeter walls, on the footprint's real edges (the south edge is notched).
    for (const side of [-1, 1] as const) {
      const w = hallWall(f, macellum.rings[0], side, HALL_WALL_DEPTH.macellum);
      addFrameWall(quads, f, w.u0, w.v, w.u1, w.v, 0, -side, base + 0.04, base + 2.55,
        `r7-i9-p8/macellum/portico/${side > 0 ? 0 : 1}`, "VII.9.8", "fourth-red-yellow", macellum.index, "street", false,
        PaintingAtlasLayer.artworkStillLife);
    }
  }
}

/** Places room-tier mosaics and peristyle paintings on House of the Faun (VI.12.2) real P-LOD coordinates. */
function placeFaunRoomPaintings(_map: CityMap, byName: ReadonlyMap<string, MapBuilding>, quads: PaintingQuad[]): void {
  const faun = byName.get("house of the faun");
  const plan = faun && pompeiiHouse(faun);
  if (!faun || !plan) return;
  const o = plan.world(0, 0), px = plan.world(1, 0), pz = plan.world(0, 1);
  const exLen = Math.hypot(px[0] - o[0], px[1] - o[1]) || 1;
  const ezLen = Math.hypot(pz[0] - o[0], pz[1] - o[1]) || 1;
  const ex: Point2 = [(px[0] - o[0]) / exLen, (px[1] - o[1]) / exLen];
  const ez: Point2 = [(pz[0] - o[0]) / ezLen, (pz[1] - o[1]) / ezLen];
  const baseY = housePoint(plan, faun.base, [0, 0, 0])[1];
  const floorY = housePoint(plan, faun.base, [0, 0.025, 0])[1];
  const addWall = (id: string, x0: number, z0: number, x1: number, z1: number, n: Point2): void => {
    const surf = makeWallSurface(id, plan.world(x0, z0), plan.world(x1, z1), n, baseY + 0.08 / CITY_UNIT, baseY + 2.85 / CITY_UNIT, false, 0.92);
    if (surf) quads.push(...paintWallSurface(surf, { surfaceId: id, address: "VI.12.2", style: "first", status: "excavated", source: "house-of-the-faun", notes: id }, faun.index, "room", POMPEII_EXCLUDED_ADDRESSES));
  };
  const addFloor = (id: string, x: number, z: number, wM: number, dM: number, kind: FloorPaintingKind, emblema?: PaintingAtlasLayerId): void => {
    const [cx, cz] = plan.world(x, z);
    const surf = makeFloorSurface(id, cx, cz, floorY, wM / CITY_UNIT, dM / CITY_UNIT, ex, ez, false);
    if (surf) quads.push(...paintFloorSurface(surf, { surfaceId: id, address: "VI.12.2", kind, ...(emblema !== undefined && { emblema, emblemaScale: 1 }), status: "excavated", source: "house-of-the-faun", notes: id }, faun.index, "room", POMPEII_EXCLUDED_ADDRESSES));
  };
  // Align Ionic Peristylium (room 36) west and east frescoes directly onto its surveyed P-LOD wall edges.
  const placePeristyleWall = (id: string, side: -1 | 1, z0: number, z1: number): void => {
    const ring = plan.rooms.find((r) => r.id === "36")?.ring ?? [];
    let best: [Point2, Point2] | undefined, bestSpan = 0;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!, b = ring[(i + 1) % ring.length]!, span = Math.abs(b[1] - a[1]);
      if (span > bestSpan && ((side < 0 && a[0] < -15 && b[0] < -15) || (side > 0 && a[0] > 2 && b[0] > 2))) { best = [a, b]; bestSpan = span; }
    }
    const xAt = (z: number): number => best ? best[0][0] + ((z - best[0][1]) / (best[1][1] - best[0][1])) * (best[1][0] - best[0][0]) : (side < 0 ? -19.01 : 5.03);
    const w0 = plan.world(xAt(z0), z0), w1 = plan.world(xAt(z1), z1), dx = w1[0] - w0[0], dz = w1[1] - w0[1], len = Math.hypot(dx, dz) || 1;
    let nx = -dz / len, nz = dx / len;
    if (nx * ex[0] * -side + nz * ex[1] * -side < 0) { nx = -nx; nz = -nz; }
    addWall(id, xAt(z0), z0, xAt(z1), z1, [nx, nz]);
  };
  placePeristyleWall("r6-i12-p2/faun/peristyle/0", -1, 7.5, 22.5);
  placePeristyleWall("r6-i12-p2/faun/peristyle/1", 1, 22.5, 7.5);
  addFloor("r6-i12-p2/faun/exedra37/alexander", -9.02, 27.3, 5.4, 3.0, "emblema", PaintingAtlasLayer.artworkAlexanderMosaic);
  addFloor("r6-i12-p2/faun/exedra37/nile", -9.02, 25.05, 3.4, 0.95, "emblema", PaintingAtlasLayer.artworkNileMosaic);
  addFloor("r6-i12-p2/faun/tablinum/sectile", -9.91, 1.81, 4.4, 3.8, "opus-sectile");
  addFloor("r6-i12-p2/faun/atrium/masks", -10.14, -18.23, 2.2, 2.2, "emblema", PaintingAtlasLayer.artworkTheatreMasks);
}

/** Binds House of the Tragic Poet (VI.8.3-5, r6-i8-p5) frescoes and mosaics onto its real housekit surface IDs. */
function placeTragicPoetOnHouseKit(map: CityMap, byName: ReadonlyMap<string, MapBuilding>, quads: PaintingQuad[]): number | null {
  const named = byName.get("casa col cave canem");
  const poet = (named && pompeiiHouse(named)?.special === "poet" ? named : undefined) ?? map.buildings.find((b) => pompeiiHouse(b)?.special === "poet");
  const plan = poet && pompeiiHouse(poet);
  if (!poet || !plan) return null;
  quads.push(...paintHouseSolids(
    pompeiiHouseMesh(plan, true), TRAGIC_POET_WALL_BINDINGS, TRAGIC_POET_FLOOR_BINDINGS,
    poet.index, POMPEII_EXCLUDED_ADDRESSES, (p) => housePoint(plan, poet.base, p), "room",
  ));
  return poet.index;
}

/** Binds Casa dei Ceii (I.6.15) and Vetutius Placidus (I.8.8-9) room walls and floors onto real housekit solids. */
function placeAbbondanzaPilotOnHouseKit(map: CityMap, quads: PaintingQuad[]): void {
  for (const plotId of ["r1-i6-p15", "r1-i8-p9"] as const) {
    const b = map.buildings.find((item) => housePlotId(item) === plotId);
    const plan = b && pompeiiHouse(b);
    if (!b || !plan) continue;
    quads.push(...paintAbbondanzaPilotHouse(
      pompeiiHouseMesh(plan, true), plotId, b.index, POMPEII_EXCLUDED_ADDRESSES, (p) => housePoint(plan, b.base, p),
    ));
  }
}

function placeInscriptions(
  map: CityMap, byName: ReadonlyMap<string, MapBuilding>, filterTier?: "street" | "room",
): { quads: PaintingQuad[]; inscriptions: PlacedInscription[] } {
  const meta = findCityById("pompeii"), quads: PaintingQuad[] = [], inscriptions: PlacedInscription[] = [];
  if (!meta) return { quads, inscriptions };
  const segCache = new Map<number, WallSegment[]>();
  const grouped = new Map<string, { seg: WallSegment; b: MapBuilding; items: { record: InscriptionRecord; slot: number }[] }>();
  POMPEII_INSCRIPTIONS.forEach((record, slot) => {
    const tier: "street" | "room" = record.kind === "graffito" && !record.district ? "room" : "street";
    if ((filterTier && tier !== filterTier) || !isSafeInscription(record, POMPEII_EXCLUDED_ADDRESSES)) return;
    const pt = meta.projection.point([record.lat, record.lon]), b = findBuildingForInscription(map, byName, record, pt);
    if (!b) return;
    const segs = segCache.get(b.index) ?? (segCache.set(b.index, buildingWallSegments(map, b)), segCache.get(b.index)!);
    const seg = pickWallSegment(segs, pt, record.wallFace);
    if (!seg) return;
    const key = `${b.index}:${seg.edgeIndex}`, bucket = grouped.get(key) ?? { seg, b, items: [] };
    bucket.items.push({ record, slot }); grouped.set(key, bucket);
  });
  for (const { seg, b, items } of grouped.values()) {
    items.forEach(({ record, slot }, k) => {
      const tier: "street" | "room" = record.kind === "graffito" && !record.district ? "room" : "street";
      const quad = paintInscriptionOnWall(seg.a, seg.b, seg.normal, seg.yBase, record, slot, b.index, tier, seg.indoor,
        POMPEII_EXCLUDED_ADDRESSES, (k + 1) / (items.length + 1));
      if (!quad) return;
      quads.push(quad);
      inscriptions.push({
        record, slotIndex: slot, buildingIndex: b.index, buildingName: b.name ?? `${b.use}#${b.index}`,
        worldPos: [(quad.corners[0][0] + quad.corners[2][0]) * 0.5, (quad.corners[0][2] + quad.corners[2][2]) * 0.5], quad,
      });
    });
  }
  return { quads, inscriptions };
}

/** Resolves only one LOD tier ("street" or "room") on demand so city boot avoids building interior meshes. */
export function resolvePompeiiPaintingTier(map: CityMap, tier: "street" | "room"): readonly PaintingQuad[] {
  const store = tier === "street" ? streetCache : roomCache, hit = store.get(map);
  if (hit) return hit;
  const byName = namedBuildings(map), { quads } = placeInscriptions(map, byName, tier);
  if (tier === "street") { placeForumStreetPaintings(map, byName, quads); placeIsisStreetPaintings(map, byName.get("temple of isis"), quads); }
  else { placeFaunRoomPaintings(map, byName, quads); placeIsisRoomPaintings(map, byName.get("temple of isis"), quads); placeTragicPoetOnHouseKit(map, byName, quads); placeAbbondanzaPilotOnHouseKit(map, quads); }
  store.set(map, quads);
  return quads;
}

/** Resolves all Pompeii inscriptions, Forum monument styles, and housekit Tragic Poet rooms onto `map`. */
export function resolvePompeiiPaintings(map: CityMap): PlacedCityPaintings {
  const hit = fullCache.get(map);
  if (hit) return hit;
  const byName = namedBuildings(map), { quads, inscriptions } = placeInscriptions(map, byName);
  placeForumStreetPaintings(map, byName, quads); placeIsisStreetPaintings(map, byName.get("temple of isis"), quads);
  placeFaunRoomPaintings(map, byName, quads); placeIsisRoomPaintings(map, byName.get("temple of isis"), quads);
  placeAbbondanzaPilotOnHouseKit(map, quads);
  const result: PlacedCityPaintings = { quads, inscriptions, tragicPoetBuildingIndex: placeTragicPoetOnHouseKit(map, byName, quads) };
  fullCache.set(map, result);
  return result;
}
