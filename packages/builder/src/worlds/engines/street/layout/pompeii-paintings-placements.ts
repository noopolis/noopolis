// Places Pompeii AD 79 inscriptions, Forum monument wall/floor schemes, House of the Faun mosaics,
// neutral Lupanar plaster, and the House of the Tragic Poet painted room suite onto the live CityMap.
// Built on the shared ancient-paintings-kit so later ancient cities reuse the same pipeline.
import { inFootprint, type Point2 } from "../../../shared/layout/index.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { landmarkBaseY, landmarkFrame, type LandmarkFrame } from "./city-landmark-kit.ts";
import { mapLandmark } from "./city-map-landmarks.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { findCityById } from "./city-registry.ts";
import {
  makeFloorSurface, makeWallSurface, paintFloorSurface, paintInscriptionOnWall, paintWallSurface,
} from "./ancient-paintings-kit.ts";
import {
  PaintingAtlasLayer, isSafeInscription,
  type FloorPaintingKind, type InscriptionRecord, type PaintingAtlasLayerId,
  type PaintingQuad, type PompeianStyle,
} from "./ancient-paintings-types.ts";
import { POMPEII_EXCLUDED_ADDRESSES, POMPEII_INSCRIPTIONS } from "./pompeii-paintings-inscriptions.ts";

export interface PlacedInscription {
  readonly record: InscriptionRecord; readonly slotIndex: number; readonly buildingIndex: number;
  readonly buildingName: string; readonly worldPos: readonly [number, number]; readonly quad: PaintingQuad;
}
export interface PlacedCityPaintings {
  readonly quads: readonly PaintingQuad[]; readonly inscriptions: readonly PlacedInscription[]; readonly tragicPoetBuildingIndex: number | null;
}
interface WallSegment { a: Point2; b: Point2; normal: Point2; yBase: number; len: number; edgeIndex: number; indoor: boolean }

const cache = new WeakMap<CityMap, PlacedCityPaintings>();

function outerNormal(a: Point2, b: Point2, rings: readonly (readonly Point2[])[]): Point2 {
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
  let nx = dz / len, nz = -dx / len;
  const mx = (a[0] + b[0]) * 0.5, mz = (a[1] + b[1]) * 0.5;
  if (inFootprint([mx + nx * 0.12, mz + nz * 0.12], rings)) { nx = -nx; nz = -nz; }
  return [nx, nz];
}

function directionBias(wallFace: string, normal: Point2): number {
  const s = wallFace.toLowerCase();
  let score = 0;
  if (s.includes("south") || s.includes("abbondanza") || s.includes("terme")) score += normal[1] * 1.4;
  if (s.includes("north") || s.includes("fortuna")) score += -normal[1] * 1.4;
  if (s.includes("east") || s.includes("foro")) score += normal[0] * 1.2;
  if (s.includes("west")) score += -normal[0] * 1.2;
  return score;
}

function findBuildingForInscription(map: CityMap, rec: InscriptionRecord, pt: Point2): MapBuilding | undefined {
  if (rec.buildingHint) {
    const hint = rec.buildingHint.toLowerCase();
    const byName = map.buildings.find((b) => !b.hidden && !b.outline && b.name?.toLowerCase() === hint);
    if (byName) return byName;
  }
  const near = map.buildingsNear(pt[0], pt[1], 8).filter((b) => !b.hidden && !b.outline && (b.rings[0]?.length ?? 0) >= 3);
  if (!near.length) return undefined;
  const inside = near.find((b) => inFootprint(pt, b.rings));
  if (inside) return inside;
  return near.sort((a, b) => Math.hypot(a.centre[0] - pt[0], a.centre[1] - pt[1]) - Math.hypot(b.centre[0] - pt[0], b.centre[1] - pt[1]))[0];
}

function landmarkWallSegments(map: CityMap, b: MapBuilding): WallSegment[] {
  const outer = b.rings[0] ?? [];
  if (outer.length < 3) return [];
  const f = landmarkFrame(outer);
  const len = f.halfU * 1.94, wid = f.halfV * 1.94;
  const base = landmarkBaseY(map, b) + (b.name === "Basilica of Pompeii" ? 0.74 : 0.16);
  const c0 = f.at(-len * 0.5, -wid * 0.5), c1 = f.at(len * 0.5, -wid * 0.5);
  const c2 = f.at(len * 0.5, wid * 0.5), c3 = f.at(-len * 0.5, wid * 0.5);
  const corners: readonly Point2[] = [c0, c1, c2, c3];
  const normals: readonly Point2[] = [[-f.v[0], -f.v[1]], [f.u[0], f.u[1]], [f.v[0], f.v[1]], [-f.u[0], -f.u[1]]];
  return [0, 1, 2, 3].map((i) => {
    const a = corners[i]!, p = corners[(i + 1) % 4]!;
    return { a, b: p, normal: normals[i]!, yBase: base, len: Math.hypot(p[0] - a[0], p[1] - a[1]), edgeIndex: i, indoor: false };
  });
}

function buildingWallSegments(map: CityMap, b: MapBuilding): WallSegment[] {
  if (mapLandmark(map, b)) return landmarkWallSegments(map, b);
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
    if (seg.len < 0.65) continue;
    const mx = (seg.a[0] + seg.b[0]) * 0.5, mz = (seg.a[1] + seg.b[1]) * 0.5;
    const dist = Math.hypot(mx - pt[0], mz - pt[1]);
    const score = directionBias(wallFace, seg.normal) + Math.min(2.4, seg.len * 0.18) - dist * 0.14;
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

/** Places attested wall styles and mosaic floors on Pompeii Forum landmarks and House of the Faun. */
function placeForumAndLandmarkPaintings(map: CityMap, quads: PaintingQuad[]): void {
  const byName = (name: string): MapBuilding | undefined =>
    map.buildings.find((b) => !b.hidden && !b.outline && b.name === name);

  // Basilica of Pompeii (VIII.1.1): First Style moulded stucco masonry blocks on perimeter walls.
  const basilica = byName("Basilica of Pompeii");
  if (basilica?.rings[0]) {
    const f = landmarkFrame(basilica.rings[0]), base = landmarkBaseY(map, basilica) + 0.36;
    const len = f.halfU * 1.94, wid = f.halfV * 1.94;
    for (const side of [-1, 1] as const) {
      addFrameWall(quads, f, -len * 0.44, side * wid * 0.5, len * 0.44, side * wid * 0.5, 0, side, base + 0.72, base + 3.25,
        `r8-i1-p1/basilica/wall/${side > 0 ? 0 : 1}`, "VIII.1.1", "first", basilica.index, "street", false);
    }
  }

  // Temple of Jupiter (VII.8.1a): Second Style architectural illusion on cella walls + opus sectile floor.
  const jupiter = byName("Temple of Jupiter");
  if (jupiter?.rings[0]) {
    const f = landmarkFrame(jupiter.rings[0]), base = landmarkBaseY(map, jupiter);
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

  // Temple of Apollo (VII.7.32): Fourth Style portico walls + polychrome opus sectile podium pavement.
  const apollo = byName("Temple of Apollo");
  if (apollo?.rings[0]) {
    const f = landmarkFrame(apollo.rings[0]), base = landmarkBaseY(map, apollo) + 0.14;
    const len = f.halfU * 1.94, wid = f.halfV * 1.94;
    for (const side of [-1, 1] as const) {
      const innerV = side * (wid * 0.5 - 0.39);
      addFrameWall(quads, f, -len * 0.44, innerV, len * 0.44, innerV, 0, -side, base + 0.04, base + 2.1,
        `r7-i7-p32/apollo/portico/${side > 0 ? 0 : 1}`, "VII.7.32", "fourth-red-yellow", apollo.index, "street", false);
    }
    addFrameFloor(quads, f, 0, 0, base + 0.02, len * 0.55, wid * 0.52,
      "r7-i7-p32/apollo/floor", "VII.7.32", "opus-sectile", apollo.index, "street", false);
  }

  // Building of Eumachia (VII.9.1): Third Style black (Boscotrecase) & cinnabar red interior portico walls.
  const eumachia = byName("Building of Eumachia");
  if (eumachia?.rings[0]) {
    const f = landmarkFrame(eumachia.rings[0]), base = landmarkBaseY(map, eumachia) + 0.14;
    const len = f.halfU * 1.94, wid = f.halfV * 1.94, wing = Math.min(2.8, wid * 0.2);
    for (const side of [-1, 1] as const) {
      const innerV = side * (wid * 0.5 - wing);
      addFrameWall(quads, f, -len * 0.38, innerV, len * 0.38, innerV, 0, -side, base + 0.04, base + 2.9,
        `r7-i9-p1/eumachia/portico/${side > 0 ? 0 : 1}`, "VII.9.1", side > 0 ? "third-black" : "third-red", eumachia.index, "street", false);
    }
  }

  // Macellum (VII.9.8): Fourth Style red/yellow panels + market still-life panels on open court portico walls.
  const macellum = byName("Macellum");
  if (macellum?.rings[0]) {
    const f = landmarkFrame(macellum.rings[0]), base = landmarkBaseY(map, macellum) + 0.12;
    const len = f.halfU * 1.94, wid = f.halfV * 1.94, shopD = Math.min(2.4, wid * 0.18);
    for (const side of [-1, 1] as const) {
      const innerV = side * (wid * 0.5 - shopD);
      addFrameWall(quads, f, -len * 0.36, innerV, len * 0.36, innerV, 0, -side, base + 0.04, base + 2.55,
        `r7-i9-p8/macellum/portico/${side > 0 ? 0 : 1}`, "VII.9.8", "fourth-red-yellow", macellum.index, "street", false,
        PaintingAtlasLayer.artworkStillLife);
    }
  }

  // House of the Faun (VI.12.2): First Style walls + Alexander, Nile, Theatre Masks mosaics + opus sectile.
  const faun = byName("House of the Faun");
  if (faun?.rings[0]) {
    const f = landmarkFrame(faun.rings[0]), base = landmarkBaseY(map, faun) + 0.12;
    const len = f.halfU * 1.94, wid = f.halfV * 1.94, southSign = f.u[1] >= 0 ? 1 : -1;
    const periU = -southSign * len * 0.22, periLen = len * 0.48, periW = wid * 0.92, wingD = Math.min(2.0, periW * 0.16);
    for (const side of [-1, 1] as const) {
      const innerV = side * (periW * 0.5 - wingD);
      addFrameWall(quads, f, periU - periLen * 0.44, innerV, periU + periLen * 0.44, innerV, 0, -side, base + 0.04, base + 2.35,
        `r6-i12-p2/faun/peristyle/${side > 0 ? 0 : 1}`, "VI.12.2", "first", faun.index, "room", false);
    }
    // Open atrium paving between the middle tablinum block (midU + 0.07*len) and front impluvium.
    const openU = southSign * len * 0.17;
    addFrameFloor(quads, f, openU, wid * 0.15, base + 0.015, 2.2, 2.6,
      "r6-i12-p2/faun/exedra37/alexander", "VI.12.2", "emblema", faun.index, "room", false, PaintingAtlasLayer.artworkAlexanderMosaic, 1);
    addFrameFloor(quads, f, openU, -wid * 0.16, base + 0.015, 1.5, 2.2,
      "r6-i12-p2/faun/exedra37/nile", "VI.12.2", "emblema", faun.index, "room", false, PaintingAtlasLayer.artworkNileMosaic, 1);
    addFrameFloor(quads, f, southSign * len * 0.28, wid * 0.16, base + 0.015, 2.2, 2.2,
      "r6-i12-p2/faun/tablinum/sectile", "VI.12.2", "opus-sectile", faun.index, "room", false);
    addFrameFloor(quads, f, southSign * len * 0.37, -wid * 0.08, base + 0.015, 1.5, 1.5,
      "r6-i12-p2/faun/atrium/masks", "VI.12.2", "emblema", faun.index, "room", false, PaintingAtlasLayer.artworkTheatreMasks, 1);
  }
}

/** Places the streamed painted interior suite of the House of the Tragic Poet (VI.8.3-5, r6-i8-p5) inside its footprint. */
function placeTragicPoetRooms(map: CityMap, quads: PaintingQuad[]): number | null {
  const poet = map.buildings.find((b) => !b.hidden && !b.outline && b.name === "Casa col Cave canem");
  if (!poet?.rings[0]) return null;
  const f = landmarkFrame(poet.rings[0]);
  // Ensure `u` points south->north from Via delle Terme entrance (higher z) into peristyle (lower z).
  const northSign = f.u[1] <= 0 ? 1 : -1;
  const nf: LandmarkFrame = northSign === 1 ? f : {
    ...f,
    u: [-f.u[0], -f.u[1]],
    v: [-f.v[0], -f.v[1]],
    at: (su, sv) => f.at(-su, -sv),
  };
  const len = nf.halfU * 1.84, wid = nf.halfV * 1.80;
  const floorY = GROUND_Y + poet.base + 0.04, wallTop = floorY + 1.92;
  const uStart = -len * 0.48;
  // Five axial rooms along the real south-to-north progression of house-tragic-poet.json:
  // Room 1 Fauces -> Room 3 Atrium -> Room 8 Tablinum -> Room 10 Peristyle -> Room 15 Triclinium.
  const rooms: readonly {
    code: string; u0: number; u1: number; v0: number; v1: number;
    style: PompeianStyle; floor: FloorPaintingKind;
    westArt?: PaintingAtlasLayerId; eastArt?: PaintingAtlasLayerId; northArt?: PaintingAtlasLayerId;
    emblema?: PaintingAtlasLayerId; emblemaScale?: number;
  }[] = [
    { code: "1", u0: uStart, u1: uStart + len * 0.18, v0: -wid * 0.17, v1: wid * 0.17, style: "fourth-red-yellow", floor: "emblema", emblema: PaintingAtlasLayer.artworkCaveCanem, emblemaScale: 0.96 },
    { code: "3", u0: uStart + len * 0.18, u1: uStart + len * 0.44, v0: -wid * 0.42, v1: wid * 0.42, style: "fourth-red-yellow", floor: "mosaic-bw", westArt: PaintingAtlasLayer.artworkZeusHera, eastArt: PaintingAtlasLayer.artworkAchillesBriseis },
    { code: "8", u0: uStart + len * 0.44, u1: uStart + len * 0.62, v0: -wid * 0.30, v1: wid * 0.30, style: "fourth-red-yellow", floor: "emblema", westArt: PaintingAtlasLayer.artworkAdmetusAlcestis, emblema: PaintingAtlasLayer.artworkChoregosMosaic, emblemaScale: 0.64 },
    { code: "10", u0: uStart + len * 0.62, u1: uStart + len * 0.84, v0: -wid * 0.44, v1: wid * 0.44, style: "fourth-red-yellow", floor: "mosaic-bw", eastArt: PaintingAtlasLayer.artworkIphigenia },
    { code: "15", u0: uStart + len * 0.84, u1: uStart + len * 0.98, v0: -wid * 0.38, v1: wid * 0.38, style: "fourth-yellow-white", floor: "mosaic-bw", northArt: PaintingAtlasLayer.artworkStillLife },
  ];
  // Orient floors so mosaic text (Cave Canem, Choregos) reads right-side-up when entering south->north along nf.u.
  const floorRight: Point2 = [-nf.u[1], nf.u[0]];
  const floorBack: Point2 = [-nf.u[0], -nf.u[1]];
  for (const r of rooms) {
    const cu = (r.u0 + r.u1) * 0.5, cv = (r.v0 + r.v1) * 0.5, du = r.u1 - r.u0, dv = r.v1 - r.v0;
    const [fx, fz] = nf.at(cu, cv);
    const floorId = r.code === "1" ? "r6-i8-p5/1/cave-canem" : `r6-i8-p5/${r.code}/floor`;
    const floorSurf = makeFloorSurface(floorId, fx, fz, floorY, dv, du, floorRight, floorBack, true);
    if (floorSurf) {
      quads.push(...paintFloorSurface(floorSurf, {
        surfaceId: floorId, address: "VI.8.3-5", kind: r.floor,
        ...(r.emblema !== undefined && { emblema: r.emblema, ...(r.emblemaScale !== undefined && { emblemaScale: r.emblemaScale }) }),
        status: "excavated", source: "house-tragic-poet.json", notes: floorId,
      }, poet.index, "room", POMPEII_EXCLUDED_ADDRESSES));
    }
    // West wall (v0, facing +v) and East wall (v1, facing -v).
    addFrameWall(quads, nf, r.u0, r.v0, r.u1, r.v0, 0, 1, floorY, wallTop,
      `r6-i8-p5/${r.code}/wall/0`, "VI.8.3-5", r.style, poet.index, "room", true, r.westArt);
    addFrameWall(quads, nf, r.u0, r.v1, r.u1, r.v1, 0, -1, floorY, wallTop,
      `r6-i8-p5/${r.code}/wall/2`, "VI.8.3-5", r.style, poet.index, "room", true, r.eastArt);
    // North back wall on Triclinium (room 15), south wall on Fauces (room 1), and watertight doorway jambs between rooms.
    if (r.code === "15") {
      addFrameWall(quads, nf, r.u1, r.v0, r.u1, r.v1, -1, 0, floorY, wallTop,
        `r6-i8-p5/${r.code}/wall/1`, "VI.8.3-5", r.style, poet.index, "room", true, r.northArt);
    }
    if (r.code === "1") {
      addFrameWall(quads, nf, r.u0, r.v0, r.u0, r.v1, 1, 0, floorY, wallTop,
        `r6-i8-p5/${r.code}/wall/3`, "VI.8.3-5", "neutral-dado", poet.index, "room", true);
    }
    if (r.code === "3" || r.code === "10") {
      const southGap = r.code === "3" ? wid * 0.17 : wid * 0.30;
      const northGap = r.code === "3" ? wid * 0.30 : wid * 0.38;
      for (const [uEdge, gap, nU] of [[r.u0, southGap, 1], [r.u1, northGap, -1]] as const) {
        addFrameWall(quads, nf, uEdge, r.v0, uEdge, -gap, nU, 0, floorY, wallTop,
          `r6-i8-p5/${r.code}/wall/jamb-w-${nU}`, "VI.8.3-5", r.style, poet.index, "room", true);
        addFrameWall(quads, nf, uEdge, gap, uEdge, r.v1, nU, 0, floorY, wallTop,
          `r6-i8-p5/${r.code}/wall/jamb-e-${nU}`, "VI.8.3-5", r.style, poet.index, "room", true);
      }
    }
    // Warm plaster ceiling soffit over every room so interior views never expose dark shell backsides.
    const [cx, cz] = nf.at(cu, cv);
    const ceil = makeFloorSurface(`r6-i8-p5/${r.code}/ceiling`, cx, cz, wallTop, du, dv, nf.u, nf.v, true, 0.86);
    if (ceil) {
      quads.push({
        corners: [ceil.corners[3], ceil.corners[2], ceil.corners[1], ceil.corners[0]],
        normal: [0, -1, 0], uv: [0, 0.55, 1, 0.05], layer: PaintingAtlasLayer.plasterNeutralDado,
        indoor: true, alphaBlend: false, graffito: false, tiling: true,
        fadeDist: 1.8, shade: 0.88, buildingIndex: poet.index, tier: "room",
        address: "VI.8.3-5", recordId: `r6-i8-p5/${r.code}/ceiling`,
      });
    }
  }
  return poet.index;
}

/** Places neutral lime plaster with red-ochre dado on Lupanar (VII.12.18) exterior walls (zero erotic art/graffiti). */
function placeLupanarNeutralPlaster(map: CityMap, quads: PaintingQuad[]): void {
  const meta = findCityById("pompeii");
  if (!meta) return;
  const pt = meta.projection.point([40.750249, 14.486796]);
  const lupanar = map.buildingsNear(pt[0], pt[1], 3).find((b) => !b.hidden && !b.outline && inFootprint(pt, b.rings));
  if (!lupanar) return;
  for (const seg of buildingWallSegments(map, lupanar)) {
    const wallTop = GROUND_Y + Math.min(lupanar.top, lupanar.base + 1.45);
    const surf = makeWallSurface(`r7-i12-p18/wall/${seg.edgeIndex}`, seg.a, seg.b, seg.normal, seg.yBase, wallTop, false, 0.88);
    if (!surf) continue;
    quads.push(...paintWallSurface(surf, {
      surfaceId: surf.surfaceId, address: "VII.12.18", style: "neutral-dado",
      status: "excavated", source: "house-lupanar.json", notes: "Neutral plaster with red dado; erotic art excluded.",
    }, lupanar.index, "street", POMPEII_EXCLUDED_ADDRESSES));
  }
}

/** Resolves all Pompeii inscriptions, Forum monument styles, and Tragic Poet rooms onto `map`, cached per CityMap. */
export function resolvePompeiiPaintings(map: CityMap): PlacedCityPaintings {
  const hit = cache.get(map);
  if (hit) return hit;
  const meta = findCityById("pompeii");
  const quads: PaintingQuad[] = [];
  const inscriptions: PlacedInscription[] = [];
  if (meta) {
    // Group inscriptions by (buildingIndex, edgeIndex) so multiple notices on one facade space cleanly apart.
    const grouped = new Map<string, { seg: WallSegment; b: MapBuilding; items: { record: InscriptionRecord; slot: number }[] }>();
    POMPEII_INSCRIPTIONS.forEach((record, slot) => {
      if (!isSafeInscription(record, POMPEII_EXCLUDED_ADDRESSES)) return;
      const pt = meta.projection.point([record.lat, record.lon]);
      const b = findBuildingForInscription(map, record, pt);
      if (!b) return;
      const segs = buildingWallSegments(map, b);
      const seg = pickWallSegment(segs, pt, record.wallFace);
      if (!seg) return;
      const key = `${b.index}:${seg.edgeIndex}`;
      const bucket = grouped.get(key) ?? { seg, b, items: [] };
      bucket.items.push({ record, slot });
      grouped.set(key, bucket);
    });
    for (const { seg, b, items } of grouped.values()) {
      items.forEach(({ record, slot }, k) => {
        const frac = (k + 1) / (items.length + 1);
        const tier: "street" | "room" = record.kind === "graffito" && !record.district ? "room" : "street";
        const quad = paintInscriptionOnWall(
          seg.a, seg.b, seg.normal, seg.yBase, record, slot, b.index, tier, seg.indoor,
          POMPEII_EXCLUDED_ADDRESSES, frac, 0.032,
        );
        if (!quad) return;
        quads.push(quad);
        inscriptions.push({
          record, slotIndex: slot, buildingIndex: b.index, buildingName: b.name ?? `${b.use}#${b.index}`,
          worldPos: [(quad.corners[0][0] + quad.corners[2][0]) * 0.5, (quad.corners[0][2] + quad.corners[2][2]) * 0.5], quad,
        });
      });
    }
  }
  placeForumAndLandmarkPaintings(map, quads);
  placeLupanarNeutralPlaster(map, quads);
  const tragicPoetBuildingIndex = placeTragicPoetRooms(map, quads);
  const result: PlacedCityPaintings = { quads, inscriptions, tragicPoetBuildingIndex };
  cache.set(map, result);
  return result;
}
