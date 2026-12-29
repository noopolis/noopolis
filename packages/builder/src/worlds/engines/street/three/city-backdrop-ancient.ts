// Classical-masonry backdrop dressing: city-aware Attic (c. 400 BC) vs Imperial Roman (AD 320).
// - houses tile level: non-landmark temples/domed halls, courtyard surfaces (Attic aule vs Roman viridarium), ridge caps.
// - detail tile level (zoomed-in >= DETAIL_FROM only): Attic limestone socles, north pastas porches, wellheads & herms;
//   Roman peristyles, travertine marcapiano bands, corbelled maeniana balconies, and terracotta taberna hoods.
import { hasHousePlot, pompeiiHouse } from "../layout/pompeii-house-plan.ts";
import { entranceSteps, streetRelief } from "../layout/ancient-house-relief.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { housePoint, pompeiiHouseMesh } from "../layout/pompeii-house-kit.ts";
import { citySolids, inFootprint, ringArea } from "../../../shared/layout/index.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import { asMesh, type TileSpan } from "../../../shared/three/index.ts";
import { ancientDomedHall, ancientPodiumTemple, ancientTholosTemple } from "../layout/ancient-building-kit.ts";
import { modelPalette } from "../layout/ancient-finishes.ts";
import { solidTriangles } from "./city-backdrop-landmarks.ts";
import { ancientDomesticStyle, ancientLookFromColors, type AncientDomesticStyle } from "../layout/ancient-urban-kit.ts";
import type { CityMap, MapBuilding } from "../layout/city-map-data.ts";
import { mapLandmark } from "../layout/city-map-landmarks.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { hashOf, rgb, triangulate, wallLight, type BackdropSink, type Rgb } from "./city-backdrop-sink.ts";
import {
  classicalMaenianum, classicalPillarProp, classicalTabernaHood, classicalWallBand, outwardYaw, romanBalconyParts,
} from "./ancient-props.ts";
import { cityPalette } from "./city-palettes.ts";

export interface ClassicalShellView {
  building: MapBuilding;
  floor: number;
  top: number;
  capped?: boolean;
  seed: number;
  area: number;
  roof: Rgb;
  gable?: { ux: number; uz: number; vc: number; half: number; eave: number; rise: number };
  spire?: { x: number; z: number; eave: number; rise: number };
}

const TIMBER = rgb("#6e4b30");
const MARBLE = rgb("#ebe3d3");
const STONE = rgb("#b9ae98");
const ATTIC_COURT = rgb("#cbb894");
const SAND = rgb("#d5be98");
const FOLIAGE = rgb("#607b4a");
const WATER = rgb("#588d8b");
const RIDGE_TILE = rgb("#8d432b");
const INSULA_MIN_H = 4.2;

const monumentCache = new WeakMap<MapBuilding, Float32Array>();

const hexOf = (c: Rgb): string =>
  "#" + c.map((v) => Math.max(0, Math.min(255, Math.round(v * 255))).toString(16).padStart(2, "0")).join("");

export function drawPompeiiHouse(sink: BackdropSink,b: MapBuilding,detail: boolean,map?: CityMap): boolean {
  const plan = pompeiiHouse(b);
  if (!plan) return false;
  // Use the shared mesh encoder so per-face material and lamp channels survive the tile handoff.
  const mesh = pompeiiHouseMesh(plan,detail,undefined,{ building: b });
  if (map && detail) {
    entranceSteps(mesh,plan,(x,z) => (b.base+plan.sill-map.groundOffset(...plan.world(x,z)))*CITY_UNIT);
    streetRelief(mesh,plan,plan.height,(x,z) => {
      const probe = plan.world(x,z);
      return !map.buildingsNear(...probe).some(other => other !== b && !other.hidden && !other.outline && inFootprint(probe,other.rings));
    });
  }
  for (const face of mesh.faces) face.points = face.points.map(p => housePoint(plan,b.base,p));
  sink.append(Float32Array.from(asMesh(mesh).vertices));
  return true;
}

/** Whether a non-landmark classical-masonry building draws as a 3D classical temple or domed civic hall. */
export function isClassicalMonument(b: MapBuilding): boolean {
  if ((b.rings[0]?.length ?? 0) < 3) return false;
  return b.use === "church" || (b.use === "civic" && b.roof === "dome");
}

/** Draws a non-landmark temple or domed hall using the shared ancient building kit, cached per building. */
export function drawClassicalMonument(sink: BackdropSink, map: CityMap, b: MapBuilding): void {
  let tris = monumentCache.get(b);
  if (!tris) {
    const pal = cityPalette(map.city);
    const seed = hashOf(b.index);
    const look = ancientLookFromColors(hexOf(pal.wallColor(b, seed)), hexOf(pal.roofColor(b, seed, true)), "#e2d7c2");
    const m = citySolids();
    m.finishes = modelPalette(map.city, b, look);
    if (b.use === "church") {
      if (b.roof === "dome") ancientTholosTemple(m, map, b, look);
      else ancientPodiumTemple(m, map, b, look);
    } else {
      ancientDomedHall(m, map, b, look);
    }
    tris = solidTriangles(m);
    monumentCache.set(b, tris);
  }
  sink.append(tris);
}

/** Outward unit normal of footprint edge a->b, verified against building rings so projections never point inward. */
export function outwardNormal(a: Point2, b: Point2, len: number, rings: readonly (readonly Point2[])[]): Point2 {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  let nx = dz / len, nz = -dx / len;
  const mx = (a[0] + b[0]) * 0.5, mz = (a[1] + b[1]) * 0.5;
  if (inFootprint([mx + nx * 0.15, mz + nz * 0.15], rings)) {
    nx = -nx;
    nz = -nz;
  }
  return [nx, nz];
}

/** Lean courtyard floor drawn at houses tile level: Attic packed-earth/limestone aule vs Roman viridarium + impluvium. */
function drawCourtyardSurface(sink: BackdropSink, shell: ClassicalShellView, style: AncientDomesticStyle): void {
  const isHouse = shell.building.use === "house";
  const floorY = shell.floor + 0.03;
  for (let r = 1; r < shell.building.rings.length; r++) {
    const hole = shell.building.rings[r]!;
    if (hole.length < 3) continue;
    const area = Math.abs(ringArea(hole));
    if (area < 8) continue;
    let cx = 0, cz = 0;
    for (const [x, z] of hole) { cx += x / hole.length; cz += z / hole.length; }
    const courtColor = style === "attic" ? ATTIC_COURT : (isHouse ? STONE : SAND);
    for (const [a, b, c] of triangulate([hole])) {
      sink.triangle([a[0], floorY, a[1]], [b[0], floorY, b[1]], [c[0], floorY, c[1]], courtColor, 0.96);
    }
    if (style === "attic") {
      if (isHouse && area > 14) {
        // Subtle limestone domestic altar slab (bomos) in larger Athenian courtyards.
        sink.quad([cx - 0.22, floorY + 0.06, cz - 0.18], [cx + 0.22, floorY + 0.06, cz - 0.18],
          [cx + 0.22, floorY + 0.06, cz + 0.18], [cx - 0.22, floorY + 0.06, cz + 0.18], STONE, 1);
      }
      continue;
    }
    if (isHouse && area > 12) {
      const inset = Math.min(0.62, Math.sqrt(area) * 0.14);
      const garden: Point2[] = hole.map(([x, z]) => {
        const dx = cx - x, dz = cz - z, d = Math.hypot(dx, dz) || 1;
        const ix = x + (dx / d) * inset, iz = z + (dz / d) * inset;
        return [cx + (ix - cx) * 0.72, cz + (iz - cz) * 0.72];
      });
      for (const [a, b, c] of triangulate([garden])) {
        sink.triangle([a[0], floorY + 0.04, a[1]], [b[0], floorY + 0.04, b[1]], [c[0], floorY + 0.04, c[1]], FOLIAGE, 0.94);
      }
      if (shell.seed % 10 < 7) {
        const pr = Math.min(0.95, Math.sqrt(area) * 0.14);
        sink.quad([cx - pr, floorY + 0.09, cz - pr * 0.75], [cx + pr, floorY + 0.09, cz - pr * 0.75],
          [cx + pr, floorY + 0.09, cz + pr * 0.75], [cx - pr, floorY + 0.09, cz + pr * 0.75], MARBLE, 1);
        sink.quad([cx - pr * 0.78, floorY + 0.12, cz - pr * 0.55], [cx + pr * 0.78, floorY + 0.12, cz - pr * 0.55],
          [cx + pr * 0.78, floorY + 0.12, cz + pr * 0.55], [cx - pr * 0.78, floorY + 0.12, cz + pr * 0.55], WATER, 0.98);
      }
    }
  }
}

function drawRoofRidgeCap(sink: BackdropSink, shell: ClassicalShellView): void {
  const g = shell.gable;
  if (!g) return;
  const outer = shell.building.rings[0] ?? [];
  let u0 = Infinity, u1 = -Infinity;
  for (const [x, z] of outer) {
    const u = x * g.ux + z * g.uz;
    if (u < u0) u0 = u;
    if (u > u1) u1 = u;
  }
  if (u1 - u0 < 0.8) return;
  const nx = -g.uz, nz = g.ux, hw = 0.09, y = g.eave + g.rise + 0.04;
  const ax = g.ux * u0 + nx * g.vc, az = g.uz * u0 + nz * g.vc;
  const bx = g.ux * u1 + nx * g.vc, bz = g.uz * u1 + nz * g.vc;
  sink.quad(
    [ax - nx * hw, y, az - nz * hw], [bx - nx * hw, y, bz - nz * hw],
    [bx + nx * hw, y, bz + nz * hw], [ax + nx * hw, y, az + nz * hw],
    RIDGE_TILE, 0.98,
  );
}

/** Lean overview/district classical details drawn at houses tile level (courtyards + gable ridge caps). */
export function drawClassicalBuildingDetails(sink: BackdropSink, shell: ClassicalShellView, city = "rome"): void {
  if (shell.capped) return;
  if (shell.building.rings.length > 1) {
    drawCourtyardSurface(sink, shell, ancientDomesticStyle(city));
    return;
  }
  if (shell.gable) drawRoofRidgeCap(sink, shell);
}

/** Attic north-side pastas porch + instanced limestone wellhead and domestic altar inside an Athenian aule. */
function drawAtticCourtyardNear(sink: BackdropSink, b: MapBuilding, floorY: number, roof: Rgb): void {
  const colH = Math.min(1.45, Math.max(0.88, (b.top - b.base) * 0.56));
  for (let r = 1; r < b.rings.length; r++) {
    const hole = b.rings[r]!;
    if (hole.length < 3) continue;
    const area = Math.abs(ringArea(hole));
    if (area < 8) continue;
    let cx = 0, cz = 0;
    for (const [x, z] of hole) { cx += x / hole.length; cz += z / hole.length; }
    const inset = Math.min(0.58, Math.sqrt(area) * 0.14);
    const inner: Point2[] = hole.map(([x, z]) => {
      const dx = cx - x, dz = cz - z, d = Math.hypot(dx, dz) || 1;
      return [x + (dx / d) * inset, z + (dz / d) * inset];
    });
    // Pick the northernmost edge (lowest z) for the Attic pastas portico.
    let north = 0, minZ = Infinity;
    for (let i = 0; i < inner.length; i++) {
      const mz = (inner[i]![1] + inner[(i + 1) % inner.length]![1]) * 0.5;
      if (mz < minZ) { minZ = mz; north = i; }
    }
    const a = inner[north]!, p = inner[(north + 1) % inner.length]!;
    const oa = hole[north]!, ob = hole[(north + 1) % hole.length]!;
    const dx = p[0] - a[0], dz = p[1] - a[1], len = Math.hypot(dx, dz);
    if (len >= 0.9) {
      const cols = Math.max(2, Math.min(4, Math.round(len / 2.0) + 1));
      for (let k = 0; k < cols; k++) {
        const t = k / (cols - 1);
        classicalPillarProp(sink, a[0] + dx * t, floorY, a[1] + dz * t, 0.06, colH, "timber", b.index);
      }
      const light = wallLight(-dz / len, dx / len);
      sink.quad([a[0], floorY + colH, a[1]], [p[0], floorY + colH, p[1]],
        [p[0], floorY + colH + 0.12, p[1]], [a[0], floorY + colH + 0.12, a[1]], TIMBER, light);
      sink.quad([oa[0], floorY + colH + 0.44, oa[1]], [ob[0], floorY + colH + 0.44, ob[1]],
        [p[0], floorY + colH + 0.12, p[1]], [a[0], floorY + colH + 0.12, a[1]], roof, 0.92);
    }
    // Domestic bomos altar + limestone cistern/wellhead curb (phrear).
    classicalPillarProp(sink, cx, floorY, cz, 0.17, 0.28, "stone", b.index);
    const wx = cx + Math.min(0.65, Math.sqrt(area) * 0.15), wz = cz + Math.min(0.4, Math.sqrt(area) * 0.1);
    classicalPillarProp(sink, wx, floorY, wz, 0.15, 0.24, "well", b.index);
  }
}

function drawRomanPeristyleNear(sink: BackdropSink, b: MapBuilding, floorY: number, roof: Rgb): void {
  const colH = Math.min(1.6, Math.max(0.95, (b.top - b.base) * 0.56));
  for (let r = 1; r < b.rings.length; r++) {
    const hole = b.rings[r]!;
    if (hole.length < 3) continue;
    const area = Math.abs(ringArea(hole));
    if (area < 8) continue;
    let cx = 0, cz = 0;
    for (const [x, z] of hole) { cx += x / hole.length; cz += z / hole.length; }
    const inset = Math.min(0.62, Math.sqrt(area) * 0.14);
    const inner: Point2[] = hole.map(([x, z]) => {
      const dx = cx - x, dz = cz - z, d = Math.hypot(dx, dz) || 1;
      return [x + (dx / d) * inset, z + (dz / d) * inset];
    });
    const colHw = Math.min(0.11, Math.max(0.065, Math.sqrt(area) * 0.012));
    for (let i = 0; i < inner.length; i++) {
      const a = inner[i]!, p = inner[(i + 1) % inner.length]!;
      const oa = hole[i]!, ob = hole[(i + 1) % hole.length]!;
      const dx = p[0] - a[0], dz = p[1] - a[1], len = Math.hypot(dx, dz);
      if (len < 1.0) continue;
      const cols = Math.max(2, Math.min(4, Math.round(len / 2.2) + 1));
      for (let k = 0; k < cols; k++) {
        const t = k / (cols - 1);
        classicalPillarProp(sink, a[0] + dx * t, floorY, a[1] + dz * t, colHw, colH, "marble", b.index);
      }
      const nx = -dz / len, nz = dx / len, light = wallLight(nx, nz);
      sink.quad([a[0], floorY + colH, a[1]], [p[0], floorY + colH, p[1]],
        [p[0], floorY + colH + 0.16, p[1]], [a[0], floorY + colH + 0.16, a[1]], MARBLE, light);
      sink.quad([oa[0], floorY + colH + 0.52, oa[1]], [ob[0], floorY + colH + 0.52, ob[1]],
        [p[0], floorY + colH + 0.16, p[1]], [a[0], floorY + colH + 0.16, a[1]], roof, 0.92);
    }
  }
}

/**
 * Near-camera 3D classical building details built ONLY on 48-unit detail tiles (zoomed in >= DETAIL_FROM):
 * - Attic (Athens): instanced limestone socles, pastas columns, wellheads/altars & street herms.
 * - Roman (Rome/Pompeii): instanced peristyle columns, travertine marcapiano bands, corbelled maeniana & taberna hoods.
 */
export function drawClassicalNearDetails(
  sink: BackdropSink,
  map: CityMap,
  buildings: readonly MapBuilding[],
  spans: Map<number, TileSpan>,
): void {
  const pal = cityPalette(map.city);
  const style = ancientDomesticStyle(map.city);
  for (const b of buildings) {
    if (b.hidden || b.outline || isClassicalMonument(b) || mapLandmark(map, b)) continue;
    const outer = b.rings[0];
    if (!outer || outer.length < 3) continue;
    const start = sink.floats / 6;
    if (map.city === "pompeii" && hasHousePlot(b)) continue;
    const seed = hashOf(b.index);
    const floorY = GROUND_Y + b.base;
    const height = b.top - b.base;
    const roof = pal.roofColor(b, seed, b.roof !== "flat");
    if (b.rings.length > 1) {
      if (style === "attic") drawAtticCourtyardNear(sink, b, floorY + 0.03, roof);
      else drawRomanPeristyleNear(sink, b, floorY + 0.03, roof);
    }
    const isRomanInsula = style === "roman" && b.rings.length === 1 && (b.use === "house" || b.use === "shop") && height >= INSULA_MIN_H;
    const isAtticDomestic = style === "attic" && (b.use === "house" || b.use === "works" || b.use === "shop");
    const isRomanDomus = style === "roman" && b.rings.length > 1 && b.use === "house";
    if (isRomanInsula || isAtticDomestic || isRomanDomus) {
      let hermDrawn = false;
      for (let i = 0; i < outer.length; i++) {
        const a = outer[i]!, p = outer[(i + 1) % outer.length]!;
        const len = Math.hypot(p[0] - a[0], p[1] - a[1]);
        if (len < 1.8) continue;
        const n = outwardNormal(a, p, len, b.rings);
        const cx = (a[0] + p[0]) * 0.5, cz = (a[1] + p[1]) * 0.5;
        const probe: Point2 = [cx + n[0] * 0.35, cz + n[1] * 0.35];
        const blocked = map.buildingsNear(probe[0], probe[1]).some(
          (o) => o !== b && !o.outline && !o.hidden && o.top > b.base + 1.2 && inFootprint(probe, o.rings),
        );
        if (blocked) continue;
        const h = hashOf(seed * 31 + i * 17), yaw = outwardYaw(n);
        if (isAtticDomestic) {
          classicalWallBand(sink, cx, floorY, cz, len, Math.min(0.30, height * 0.25), 0.024, yaw, "socle", b.index);
          if (!hermDrawn && b.rings.length > 1 && len >= 2.8 && h % 9 < 2) {
            const hx = a[0] + (p[0] - a[0]) * 0.28 + n[0] * 0.13;
            const hz = a[1] + (p[1] - a[1]) * 0.28 + n[1] * 0.13;
            classicalPillarProp(sink, hx, floorY, hz, 0.065, 0.62, "marble", b.index);
            hermDrawn = true;
          }
        } else if (isRomanDomus) {
          classicalWallBand(sink, cx, floorY, cz, len, 0.24, 0.024, yaw, "travertine", b.index);
        } else if (isRomanInsula && len >= 2.2) {
          classicalWallBand(sink, cx, floorY + 1.48, cz, len, 0.10, 0.026, yaw, "travertine", b.index);
          const hoodW = Math.max(0.8, len - 2 * Math.min(0.28, len * 0.1));
          const maenW = Math.min(len - 0.5, Math.max(1.2, len * 0.72));
          if (h % 10 < 5) classicalTabernaHood(sink, cx, floorY + 1.36, cz, hoodW, yaw, roof, b.index);
          for (const rise of [(h >>> 4) % 10 < 6 && 1.58, height > 6.4 && (h >>> 8) % 10 < 4 && 2.76]) {
            if (!rise) continue;
            classicalMaenianum(sink, cx, floorY + rise, cz, maenW, yaw, b.index);
            if (map.city === "rome") romanBalconyParts(sink, cx, floorY + rise, cz, maenW, yaw, b.index, h % 10 > 6 && rise < 2);
          }
        }
      }
    }
    const end = sink.floats / 6;
    if (end > start) spans.set(b.index, [start, end, 0, 0]);
  }
}
