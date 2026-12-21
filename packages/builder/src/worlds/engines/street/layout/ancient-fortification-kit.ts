// Generic ancient fortification, city-gate, and masonry aqueduct arcade kit (layout layer: pure CitySolids,
// zero three.js, zero DOM, no city names). Models brick-faced concrete curtain walls following sloping terrain with
// projecting artillery towers every 29.6 m (100 Roman feet), arched travertine city gates flanked by semicircular
// brick towers, and terrain-grounded aqueduct arcades carrying open water channels.
import {
  ancientPaint, citySolids, illuminated, inFootprint, type CitySolids, type FloorFixtures, type PlaceFrame,
} from "../../../shared/layout/index.ts";
import { subRect, type AncientLook } from "./ancient-building-kit.ts";
import { band, cap, edgesOf, landmarkBaseY, landmarkFrame, lathe, opening, prism } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import type { Point2 } from "./street-path-types.ts";

const m2u = (metres: number): number => metres / M;

export interface AncientWallOptions {
  /** Curtain height above local ground in metres (7.5 m for AD 320 Aurelianic walls). */
  curtainM?: number;
  /** Spacing between projecting square towers in metres (29.6 m = 100 Roman feet). */
  towerSpacingM?: number;
  /** Side (+1 or -1 along local v axis) toward which square towers project outward. */
  outwardSign?: 1 | -1;
}

export interface AncientGateOptions {
  /** Number of arched carriageway vaults (1 for single-arch gate, 2 for twin-arch main highway gate). */
  arches?: 1 | 2;
  /** Flanking tower radius in metres (3.5 to 4.0 m for semicircular brick gate towers). */
  towerRadiusM?: number;
  /** Gatehouse curtain height in metres (10 to 11 m in AD 320 before Honorius). */
  heightM?: number;
  /** Outward side (+1 or -1 along local v) for projecting semicircular towers. */
  outwardSign?: 1 | -1;
  /** Clamp gallery windows inside the brick attic below the cornice (for pre-Honorian 10-11 m gates). */
  clampGallery?: boolean;
}

export interface AncientAqueductOptions {
  /** Pier height above lowest ground in metres before arch springing. */
  springM?: number;
  /** Arch bay pitch in metres. */
  bayM?: number;
}

function terrainY(map: CityMap, x: number, z: number, fallback: number): number {
  return map.hasTerrain ? GROUND_Y + map.groundOffset(x, z) : fallback;
}

/** Stepped terrain-following masonry city wall curtain with merlon parapet and GPU-instanced projecting square towers. */
export function drawAncientCityWall(
  m: CitySolids,
  map: CityMap,
  b: MapBuilding,
  look: AncientLook,
  opts: AncientWallOptions = {},
): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const brick = ancientPaint("latericium", look.brick);
  const trav = ancientPaint("limestone", look.trim);
  const roof = ancientPaint("terracotta", look.roof);
  const curtainM = opts.curtainM ?? 7.5;
  const curtainH = m2u(curtainM);
  const thick = Math.max(m2u(3.2), f.halfV * 2);
  const outSign = opts.outwardSign ?? 1;
  const totalLenM = f.halfU * 2 * M;
  const segCount = Math.max(3, Math.ceil(totalLenM / 22));
  const segLen = (f.halfU * 2) / segCount;
  let peak = y0 + curtainH;

  // Curtain segments track hill slopes cleanly with buried foundations so steep climbs never float.
  for (let i = 0; i < segCount; i++) {
    const u0 = -f.halfU + i * segLen;
    const u1 = u0 + segLen;
    const uMid = (u0 + u1) * 0.5;
    const [mx, mz] = f.at(uMid, 0);
    const [ax, az] = f.at(u0, 0);
    const [bx, bz] = f.at(u1, 0);
    const gMid = terrainY(map, mx, mz, y0);
    const gMin = Math.min(gMid, terrainY(map, ax, az, y0), terrainY(map, bx, bz, y0));
    const footY = gMin - m2u(1.8);
    const topY = gMid + curtainH;
    m.box(mx, footY, mz, segLen + m2u(0.35), topY - footY, thick, brick, f.yaw);
    // Travertine stringcourse coping and outer parapet with crenellated merlons.
    m.box(mx, topY - m2u(0.42), mz, segLen + m2u(0.35), m2u(0.42), thick + m2u(0.24), trav, f.yaw);
    const [px, pz] = f.at(uMid, outSign * (thick * 0.36));
    m.box(px, topY, pz, segLen * 0.94, m2u(1.05), m2u(0.72), brick, f.yaw);
    for (const frac of [-0.26, 0.26]) {
      const [cx, cz] = f.at(uMid + segLen * frac, outSign * (thick * 0.36));
      m.box(cx, topY + m2u(1.05), cz, m2u(1.4), m2u(0.95), m2u(0.76), brick, f.yaw);
    }
    if (topY + m2u(2.1) > peak) peak = topY + m2u(2.1);
  }

  // Projecting square artillery towers every ~29.6 m (100 Roman feet): GPU-instanced with far LOD on backdrop tiles.
  const towerPitchM = opts.towerSpacingM ?? 29.6;
  const towerCount = Math.max(2, Math.floor(totalLenM / towerPitchM) + 1);
  const towerW = m2u(6.6), towerD = m2u(6.2), towerExtra = m2u(3.2);
  const skirt = m2u(2.2), towerBodyH = curtainH + towerExtra;
  const towerKey = `ancient-wall-tower:${curtainM.toFixed(1)}:${outSign}:${look.brick}`;
  const buildTowerNear = (target: CitySolids): void => {
    target.box(0, -skirt, 0, towerW, towerBodyH + skirt, towerD, brick, 0);
    target.box(0, curtainH - m2u(0.5), 0, towerW + m2u(0.32), m2u(0.42), towerD + m2u(0.32), trav, 0);
    target.box(0, towerBodyH - m2u(0.48), 0, towerW + m2u(0.4), m2u(0.48), towerD + m2u(0.4), trav, 0);
    for (const du of [-m2u(1.4), m2u(1.4)]) {
      target.box(du, towerBodyH - m2u(2.6), outSign * (towerD * 0.51), m2u(1.05), m2u(1.65), m2u(0.22), look.dark, 0);
    }
    target.box(0, towerBodyH, 0, towerW + m2u(0.45), m2u(0.36), towerD + m2u(0.45), roof, 0);
    target.box(0, towerBodyH + m2u(0.36), 0, towerW * 0.64, m2u(0.95), towerD * 0.64, roof, 0);
  };
  const buildTowerFar = (target: CitySolids): void => {
    target.box(0, -skirt, 0, towerW, towerBodyH + skirt, towerD, brick, 0);
    target.box(0, towerBodyH, 0, towerW + m2u(0.35), m2u(0.95), towerD + m2u(0.35), roof, 0);
  };
  for (let i = 0; i < towerCount; i++) {
    const frac = towerCount === 1 ? 0.5 : i / (towerCount - 1);
    const u = -f.halfU + m2u(4.2) + frac * Math.max(0, f.halfU * 2 - m2u(8.4));
    const [tx, tz] = f.at(u, outSign * m2u(1.7));
    const gT = terrainY(map, tx, tz, y0);
    const tTop = gT + towerBodyH;
    if (m.instances) {
      m.instances.push({
        key: towerKey,
        at: [tx, gT, tz],
        yaw: f.yaw,
        scale: 1,
        keepFar: true,
        buildNear: buildTowerNear,
        buildFar: buildTowerFar,
      });
    } else {
      m.box(tx, gT - skirt, tz, towerW, towerBodyH + skirt, towerD, brick, f.yaw);
      m.box(tx, tTop - m2u(0.48), tz, towerW + m2u(0.4), m2u(0.48), towerD + m2u(0.4), trav, f.yaw);
      m.box(tx, tTop, tz, towerW + m2u(0.45), m2u(0.95), towerD + m2u(0.45), roof, f.yaw);
    }
    if (tTop + m2u(1.6) > peak) peak = tTop + m2u(1.6);
  }
  return peak;
}

/** Fortified classical city gate: dressed travertine archways spanning a road cleanly between twin semicircular brick towers. */
export function drawAncientCityGate(
  m: CitySolids,
  map: CityMap,
  b: MapBuilding,
  look: AncientLook,
  opts: AncientGateOptions = {},
): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const brick = ancientPaint("latericium", look.brick);
  const trav = ancientPaint("limestone", look.trim);
  const marble = ancientPaint("whiteMarble", look.marble);
  const roof = ancientPaint("terracotta", look.roof);
  const arches = opts.arches ?? 1;
  const gateH = m2u(opts.heightM ?? 10.4);
  const towerR = m2u(opts.towerRadiusM ?? 3.6);
  const towerH = gateH + m2u(2.6);
  const outSign = opts.outwardSign ?? 1;
  const yFoot = Math.min(y0, ...outer.map((p) => terrainY(map, p[0], p[1], y0))) - m2u(0.8);
  const gateD = Math.min(f.halfV * 1.65, m2u(7.6));
  const roadTop = y0 + m2u(6.0);
  const gateTop = y0 + gateH;

  // Central travertine-faced gate block with open arched carriageway tunnel(s) so road stays completely unobstructed!
  const clearSpan = f.halfU * 1.15;
  if (arches === 2) {
    // Three travertine piers (left, central spina, right) carrying two parallel 4.2 m road arches.
    const pierW = m2u(2.1);
    for (const u of [-clearSpan * 0.78, 0, clearSpan * 0.78]) {
      const [px, pz] = f.at(u, 0);
      m.box(px, yFoot, pz, pierW, roadTop - yFoot, gateD, trav, f.yaw);
      m.box(px, roadTop - m2u(0.45), pz, pierW + m2u(0.32), m2u(0.45), gateD + m2u(0.32), marble, f.yaw);
    }
  } else {
    // Two wide travertine gate piers flanking a single grand central carriageway arch.
    const pierW = Math.max(m2u(2.4), clearSpan * 0.42);
    for (const side of [-1, 1] as const) {
      const [px, pz] = f.at(side * clearSpan * 0.64, 0);
      m.box(px, yFoot, pz, pierW, roadTop - yFoot, gateD, trav, f.yaw);
      m.box(px, roadTop - m2u(0.45), pz, pierW + m2u(0.32), m2u(0.45), gateD + m2u(0.32), marble, f.yaw);
    }
  }
  // Upper travertine-and-brick portcullis gallery & inscribed attic spanning across the archways.
  const [ax, az] = f.at(0, 0);
  m.box(ax, roadTop, az, clearSpan * 1.82, m2u(2.4), gateD, trav, f.yaw);
  m.box(ax, roadTop + m2u(2.4), az, clearSpan * 1.88, m2u(0.48), gateD + m2u(0.36), marble, f.yaw);
  m.box(ax, roadTop + m2u(2.88), az, clearSpan * 1.78, gateTop - (roadTop + m2u(2.88)), gateD * 0.94, brick, f.yaw);
  m.box(ax, gateTop - m2u(0.6), az, clearSpan * 1.86, m2u(0.6), gateD * 1.04, trav, f.yaw);

  // Upper arched gallery windows & merlons across the central gatehouse.
  const galleryWins = arches === 2 ? 4 : 3;
  const winY = opts.clampGallery ? Math.min(roadTop + m2u(3.2), gateTop - m2u(2.15)) : roadTop + m2u(3.8);
  const winH = opts.clampGallery ? Math.max(m2u(0.95), Math.min(m2u(1.4), gateTop - winY - m2u(0.75))) : m2u(2.2);
  for (let i = 0; i < galleryWins; i++) {
    const wu = (-0.55 + (1.1 * i) / Math.max(1, galleryWins - 1)) * clearSpan;
    for (const faceSign of [-1, 1] as const) {
      const [wx, wz] = f.at(wu, faceSign * (gateD * 0.48));
      m.box(wx, winY, wz, m2u(1.2), winH, m2u(0.28), i % 2 === 0 ? illuminated(look.dark) : look.dark, f.yaw);
    }
    const [mx, mz] = f.at(wu, outSign * (gateD * 0.38));
    m.box(mx, gateTop, mz, m2u(1.3), m2u(1.1), m2u(0.75), brick, f.yaw);
  }

  // Twin projecting semicircular brick towers flanking the gate with travertine bases, cornices & terracotta roofs!
  for (const side of [-1, 1] as const) {
    const tu = side * Math.max(clearSpan * 0.92, f.halfU - towerR * 0.95);
    const [tx, tz] = f.at(tu, outSign * m2u(1.6));
    const tTop = y0 + towerH;
    lathe(m, tx, tz, [[towerR * 1.08, yFoot], [towerR * 1.08, y0 + m2u(2.2)]], 14, trav);
    lathe(m, tx, tz, [[towerR, y0 + m2u(2.2)], [towerR, tTop]], 14, brick);
    lathe(m, tx, tz, [[towerR * 1.07, y0 + gateH * 0.56], [towerR * 1.07, y0 + gateH * 0.56 + m2u(0.45)]], 14, trav);
    lathe(m, tx, tz, [[towerR * 1.08, tTop - m2u(0.55)], [towerR * 1.08, tTop]], 14, trav);
    // Conical terracotta tower cap.
    lathe(m, tx, tz, [[towerR * 1.12, tTop], [towerR * 0.55, tTop + m2u(1.5)], [0, tTop + m2u(2.6)]], 14, roof);
    // Warm night watch torches flanking the road entry piers.
    const [lx, lz] = f.at(side * clearSpan * 0.46, outSign * (gateD * 0.56));
    m.box(lx, y0, lz, m2u(0.48), m2u(1.6), m2u(0.48), trav, f.yaw);
    m.box(lx, y0 + m2u(1.6), lz, m2u(0.36), m2u(0.34), m2u(0.36), illuminated("#ffba5a"), f.yaw);
  }
  return y0 + towerH + m2u(2.8);
}

/** Terrain-following brick-and-travertine aqueduct arcade carrying a level water specus across sloping hills. */
export function drawAncientAqueduct(
  m: CitySolids,
  map: CityMap,
  b: MapBuilding,
  look: AncientLook,
  opts: AncientAqueductOptions = {},
): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const brick = ancientPaint("latericium", look.brick);
  const trav = ancientPaint("limestone", look.trim);
  const pierW = m2u(2.0), pierD = Math.max(m2u(2.6), f.halfV * 1.8);
  const bayStep = m2u(opts.bayM ?? 8.5);
  // Anchor aqueduct crown to the highest ground along its run so water flows smoothly without dipping below ground.
  const endGround = Math.max(
    y0,
    terrainY(map, ...f.at(-f.halfU, 0), y0),
    terrainY(map, ...f.at(f.halfU, 0), y0),
  );
  const springH = endGround + m2u(opts.springM ?? 6.8);
  const archTop = springH + m2u(3.2);
  const atticTop = archTop + m2u(2.4);
  const totalU = f.halfU * 2, count = Math.max(4, Math.floor(totalU / bayStep));
  const step = totalU / count;

  for (let i = 0; i <= count; i++) {
    const su = -f.halfU + i * step, [px, pz] = f.at(su, 0);
    const footY = Math.min(y0, terrainY(map, px, pz, y0)) - m2u(1.0);
    m.box(px, footY, pz, pierW, springH - footY, pierD, brick, f.yaw);
    m.box(px, springH, pz, pierW + m2u(0.4), m2u(0.5), pierD + m2u(0.4), trav, f.yaw);
    if (i < count) {
      const [mx, mz] = f.at(su + step * 0.5, 0);
      m.box(mx, springH + m2u(1.6), mz, step - pierW * 0.55, archTop - (springH + m2u(1.6)), pierD * 0.88, brick, f.yaw);
      for (const end of [-1, 1] as const) {
        const [hx, hz] = f.at(su + step * (0.5 + end * 0.32), 0);
        m.box(hx, springH + m2u(0.4), hz, step * 0.24, m2u(1.4), pierD * 0.86, brick, f.yaw);
      }
    }
  }
  const attic = subRect(f, -f.halfU, f.halfU, -pierD * 0.46, pierD * 0.46);
  prism(m, attic, archTop, atticTop, brick, trav);
  for (const e of edgesOf(attic)) {
    if (e.length > pierD * 2) {
      band(m, e, archTop, m2u(0.42), 0.14, trav);
      band(m, e, atticTop - m2u(0.38), m2u(0.38), 0.14, trav);
      opening(m, e, { at: e.length * 0.5, y: archTop + m2u(0.6), width: m2u(1.0), height: m2u(1.2), head: "square", glass: look.dark, frame: trav });
    }
  }
  cap(m, subRect(f, -f.halfU + m2u(0.6), f.halfU - m2u(0.6), -pierD * 0.24, pierD * 0.24), atticTop + m2u(0.08), look.water, 1.0);
  return atticTop + m2u(0.6);
}

const FLOOR = 0.136;
type Rings = readonly (readonly Point2[])[];
function fits(rings: Rings, x: number, z: number, w: number, d: number): boolean {
  const hw = w / 2 + 0.04, hd = d / 2 + 0.04;
  return [[0, 0], [-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].every(([dx = 0, dz = 0]) => inFootprint([x + dx, z + dz], rings));
}

/** Cutaway interior for a fortified city gate: basalt carriage road, portcullis winch, guard benches & watch braziers. */
export function fortificationGateFixtures(frame: PlaceFrame, look: AncientLook): FloorFixtures[] {
  const [z0, z1] = frame.layout.hall, [x0, x1] = frame.layout.hallRun;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, spanX = Math.max(2.0, x1 - x0 - 0.6), spanZ = Math.max(1.4, z1 - z0);
  const m = citySolids();
  const basalt = ancientPaint("basalt", "#4a4640");
  const trav = ancientPaint("limestone", look.trim);
  const timber = ancientPaint("timber", look.timber);
  const bronze = ancientPaint("bronze", look.gold);
  if (fits(frame.rings, cx, cz, spanX, spanZ)) m.ground(cx, cz, spanX, spanZ, FLOOR, basalt);
  for (const side of [-1, 1] as const) {
    const gx = cx + side * Math.min(2.6, spanX * 0.34);
    if (fits(frame.rings, gx, cz, 1.1, 1.4)) {
      m.box(gx, FLOOR, cz, 0.92, 0.44, 1.15, trav);
      m.box(gx, FLOOR + 0.44, cz, 0.36, 0.56, 0.36, bronze);
      m.box(gx, FLOOR + 1.0, cz, 0.24, 0.14, 0.24, illuminated("#ffba5a"));
    }
  }
  if (fits(frame.rings, cx, cz - spanZ * 0.3, 1.6, 0.35)) {
    m.box(cx, FLOOR, cz - spanZ * 0.3, 1.4, 1.25, 0.16, timber);
  }
  return [{
    faces: m.faces,
    labels: [
      { name: "Basalt Gate Vault", at: [cx, 0.9, cz] },
      { name: "Portcullis & Watch Braziers", at: [cx, 1.4, cz - spanZ * 0.25] },
    ],
  }];
}
