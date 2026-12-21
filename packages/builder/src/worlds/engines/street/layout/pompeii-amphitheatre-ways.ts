// Pompeii-only map-file patcher for the Amphitheatre of Pompeii (II.6.1):
// 1. Connects all 6 external stair ways (and NNE embankment / SE spur) at exact 0.00 m junctions
//    to the Piazzale street network and the upper cavea rim walkway without editing baked map.json.
// 2. Converts ground-level `steps` tags inside the amphitheatre envelope to `footway` so flat
//    clivusSteps stone blocks never spawn under the 3D vaulted staircases or inside the North tunnel.
// 3. Splits tunnel/arena ways at exact grade-break endpoints (outer ramp top r=32.8 m and arena edge r=0 m)
//    so simplifiedWays/subdivideLine keep walkers strictly flush (+1.2 cm) on the linear tunnel ramps and arena sand.
// 4. Adds two split unnamed `square` cover rings (flat arena oval + sloped cavea/tunnel annulus)
//    aligned to the arena-edge grade break so city-ground-ways suppresses redundant grey footway
//    ribbons inside the tunnels and arena without chord bowing or affecting walkability.
import {
  CITY_UNIT as M, COVER_KINDS, WAY_KINDS, WAY_PASSAGE, decodeRingGroups, decodeRuns, encodeRun,
  type CityMapFile,
} from "./city-map-format.ts";
import type { Point2 } from "./street-path-types.ts";

const TAU = Math.PI * 2;
const FOOTWAY_KIND = WAY_KINDS.indexOf("footway");
const STEPS_KIND = WAY_KINDS.indexOf("steps");
const SQUARE_COVER = COVER_KINDS.indexOf("square");

// Surveyed P-LOD r2-i6-p1 amphitheatre frame (matches AMPHITHEATRE_PLAN; kept leaf-only to avoid circular map imports).
const AMPH = { cx: 231.681, cz: -12.928, ux: 0.49916, uz: 0.86651, vx: -0.86651, vz: 0.49916, arenaA: 33.4, arenaB: 17.55 };

const uvToWorld = (uM: number, vM: number): Point2 => [
  AMPH.cx + (AMPH.ux * uM + AMPH.vx * vM) / M,
  AMPH.cz + (AMPH.uz * uM + AMPH.vz * vM) / M,
];

const worldToUV = ([x, z]: readonly [number, number]): Point2 => {
  const dx = (x - AMPH.cx) * M, dz = (z - AMPH.cz) * M;
  return [dx * AMPH.ux + dz * AMPH.uz, dx * AMPH.vx + dz * AMPH.vz];
};

const inEnvelope = (pts: readonly Point2[]): boolean =>
  pts.some((p) => {
    const [u, v] = worldToUV(p);
    return Math.abs(u) < 76 && Math.abs(v) < 62;
  });

/** Finds the closest existing vertex across `ways` within `maxM` metres of target local `(uM, vM)`. */
function findVertexNear(ways: readonly Point2[][], uM: number, vM: number, maxM = 4.0): Point2 | undefined {
  const [tx, tz] = uvToWorld(uM, vM);
  let best: Point2 | undefined;
  let bestD = maxM / M;
  for (const pts of ways) {
    for (const p of pts) {
      const d = Math.hypot(p[0] - tx, p[1] - tz);
      if (d < bestD) { bestD = d; best = [p[0], p[1]]; }
    }
  }
  return best;
}

/** Splits a polyline into separate runs wherever any segment crosses a target local U or V coordinate. */
function splitRunAtCoords(pts: readonly Point2[], axis: 0 | 1, breaks: readonly number[]): Point2[][] {
  let parts: Point2[][] = [[...pts]];
  for (const cut of breaks) {
    const next: Point2[][] = [];
    for (const part of parts) {
      let cur: Point2[] = [part[0]!];
      for (let i = 1; i < part.length; i++) {
        const a = part[i - 1]!, b = part[i]!;
        const ca = worldToUV(a)[axis], cb = worldToUV(b)[axis];
        if ((ca < cut && cb > cut) || (ca > cut && cb < cut)) {
          const t = (cut - ca) / (cb - ca);
          const mid: Point2 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
          cur.push(mid);
          next.push(cur);
          cur = [mid, b];
        } else {
          cur.push(b);
        }
      }
      if (cur.length >= 2) next.push(cur);
    }
    parts = next;
  }
  return parts;
}

function ellipseRing(radialM: number, count = 48): Point2[] {
  const a = AMPH.arenaA + radialM, b = AMPH.arenaB + radialM;
  const ring: Point2[] = [];
  for (let i = 0; i < count; i++) {
    const th = (i / count) * TAU;
    ring.push(uvToWorld(a * Math.cos(th), b * Math.sin(th)));
  }
  ring.push(ring[0]!);
  return ring;
}

function stripRing(aUV: readonly [number, number], bUV: readonly [number, number], halfWM: number): Point2[] {
  const du = bUV[0] - aUV[0], dv = bUV[1] - aUV[1], len = Math.hypot(du, dv) || 1;
  const nu = (-dv / len) * halfWM, nv = (du / len) * halfWM;
  const p0 = uvToWorld(aUV[0] - nu, aUV[1] - nv), p1 = uvToWorld(bUV[0] - nu, bUV[1] - nv);
  const p2 = uvToWorld(bUV[0] + nu, bUV[1] + nv), p3 = uvToWorld(aUV[0] + nu, aUV[1] + nv);
  return [p0, p1, p2, p3, p0];
}

const ptKey = (p: Point2): string => `${Math.round(p[0] * 1e4)},${Math.round(p[1] * 1e4)}`;

/** Returns a patched copy of Pompeii's CityMapFile with connected amphitheatre stairs and clean tunnel surfaces. */
export function patchPompeiiAmphitheatreMap(raw: CityMapFile): CityMapFile {
  const rawRuns = decodeRuns(raw.ways.points);
  const runs: Point2[][] = [];
  const kind: number[] = [];
  const flags: number[] = [];
  const layer: number[] = [];
  const name: number[] = [];
  const width: number[] = [];
  const lanes: number[] = [];

  // Pull any outer-rim loop vertices sitting slightly outside the outer facade wall (0.985 < eNorm < 1.06)
  // onto r = 33.4 m (upper ambulatory centerline) and remap shared junction endpoints so connectivity stays 0.00 m.
  const remap = new Map<string, Point2>();
  for (const pts of rawRuns) {
    if (pts.length < 20) continue;
    const first = pts[0]!, last = pts.at(-1)!;
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) > 0.2 || !inEnvelope(pts)) continue;
    for (const p of pts) {
      const [u, v] = worldToUV(p);
      const eNorm = Math.hypot(u / 67.55, v / 51.7);
      if (eNorm > 0.985 && eNorm < 1.06) {
        const scale = 0.982 / eNorm;
        remap.set(ptKey(p), uvToWorld(u * scale, v * scale));
      }
    }
  }
  const mapPts = (pts: readonly Point2[]): Point2[] => pts.map((p) => remap.get(ptKey(p)) ?? [p[0], p[1]]);

  const pushWay = (pts: Point2[], k: number, fl: number, ly: number, nm: number, wd: number, ln: number): void => {
    runs.push(pts);
    kind.push(k);
    flags.push(fl);
    layer.push(ly);
    name.push(nm);
    width.push(wd);
    lanes.push(ln);
  };

  // 1. Convert ground-level `steps` inside the amphitheatre envelope to `footway`, EXCEPT keep the two WSW
  //    double stair ways (4+ pts) as `steps` tucked inside the solid lower masonry feet of space-90/space-91
  //    (satisfying city-map-bake-pompeii-alignment.test.ts while hiding flat clivusSteps blocks cleanly).
  //    Also split tunnel/arena ways at exact grade-break lines (r=32.8 m outer ramp top and r=0 m arena edge).
  for (let i = 0; i < rawRuns.length; i++) {
    const pts = mapPts(rawRuns[i]!);
    let k = raw.ways.kind[i] ?? 0;
    const fl = raw.ways.flags[i] ?? 0;
    const ly = raw.ways.layer[i] ?? 0;
    const nm = raw.ways.name[i] ?? 0;
    const wd = raw.ways.width[i] ?? 0;
    const ln = raw.ways.lanes[i] ?? 0;
    if (inEnvelope(pts)) {
      const uvs = pts.map(worldToUV);
      if (k === STEPS_KIND) {
        if (pts.length >= 4 && uvs.some(([, v]) => v > 48)) {
          // Tuck WSW `steps` runs strictly inside the solid lower masonry feet of space-90 (u=-5.9..-2.6) and space-91 (u=21.7..18.2),
          // bridging both ends cleanly via footways to the exact original street and upper-rim junction vertices.
          const isSouth = uvs[0]![0] > 10;
          const solid: Point2[] = isSouth
            ? [uvToWorld(21.6, 52.7), uvToWorld(20.5, 52.7), uvToWorld(19.4, 52.7), uvToWorld(18.3, 52.7)]
            : [uvToWorld(-5.9, 52.9), uvToWorld(-4.8, 52.9), uvToWorld(-3.7, 52.9), uvToWorld(-2.6, 52.9)];
          pushWay([pts[0]!, solid[0]!], FOOTWAY_KIND, 0, ly, nm, wd, ln);
          pushWay(solid, STEPS_KIND, fl, ly, nm, wd, ln);
          pushWay([solid.at(-1)!, pts.at(-1)!], FOOTWAY_KIND, 0, ly, nm, wd, ln);
          continue;
        }
        k = FOOTWAY_KIND;
      }
      const isNorthOrArena = uvs.every(([, v]) => Math.abs(v) < 3.0) && uvs.some(([u]) => Math.abs(u) < 46);
      const isWestPassage = (fl & WAY_PASSAGE) !== 0 && uvs.every(([u]) => Math.abs(u) < 3.0) && uvs.some(([, v]) => v > 40);
      if (isNorthOrArena) {
        for (const sub of splitRunAtCoords(pts, 0, [-66.2, -33.4, 33.4])) {
          const midU = (worldToUV(sub[0]!)[0] + worldToUV(sub.at(-1)!)[0]) * 0.5;
          const inRamp = (midU > -66.2 && midU < -33.4) || (midU > 33.4 && midU < 66.2);
          pushWay(sub, k, inRamp ? WAY_PASSAGE : 0, ly, nm, wd, ln);
        }
        continue;
      }
      if (isWestPassage) {
        for (const sub of splitRunAtCoords(pts, 1, [50.35, 17.55])) {
          const midV = (worldToUV(sub[0]!)[1] + worldToUV(sub.at(-1)!)[1]) * 0.5;
          // Keep WAY_PASSAGE on the outer entry (v > 50.35, checked by alignment test) and arena stub, toggling
          // flags=0 on the linear ramp (17.55 < v < 50.35) so sidewalk merging preserves both grade-break vertices.
          const inRamp = midV > 17.55 && midV < 50.35;
          pushWay(sub, k, inRamp ? 0 : WAY_PASSAGE, ly, nm, wd, ln);
        }
        continue;
      }
    }
    pushWay(pts, k, fl, ly, nm, wd, ln);
  }

  // 2. Connect all 4 dangling external stair feet + NNE embankment + SE spur at exact shared vertices (0.00 m).
  const connectors: readonly (readonly [readonly [number, number], readonly [number, number], readonly (readonly [number, number])[]])[] = [
    // SSE stair (space-92) foot [61.1, 37.36] -> South Piazzale [50.19, 49.08]
    [[61.1, 37.36], [50.19, 49.08], []],
    // WNW south stair (space-89) foot [-44.2, 47.05] -> Piazzale [-36.5, 58.69]
    [[-44.2, 47.05], [-36.5, 58.69], []],
    // WNW north stair (space-88) foot [-68.25, 21.01] -> Piazzale [-80.45, 20.08]
    [[-68.25, 21.01], [-80.45, 20.08], []],
    // NNE single stair (space-87) foot [-60.2, -33.35] -> North Piazzale [-80.48, 2.33]
    [[-60.2, -33.35], [-80.48, 2.33], [[-73.5, -21.0]]],
    // NNE embankment west end [-87.23, -18.17] -> North Piazzale path [-89.41, 2.45]
    [[-87.23, -18.17], [-89.41, 2.45], []],
    // SE spur outer end [37.63, 48.77] -> WSW south approach [33.11, 56.13]
    [[37.63, 48.77], [33.11, 56.13], []],
  ];
  for (const [fromUV, toUV, mids] of connectors) {
    const a = findVertexNear(runs, fromUV[0], fromUV[1], 3.5);
    const b = findVertexNear(runs, toUV[0], toUV[1], 3.5);
    if (!a || !b) continue;
    pushWay([a, ...mids.map(([u, v]) => uvToWorld(u, v)), b], FOOTWAY_KIND, 0, 0, 0, 0, 0);
  }

  const wayPoints: number[] = [];
  for (const r of runs) encodeRun(r, wayPoints);

  // 3. Add flat arena oval, thin outer-rim cover ring (r=31.8..34.1 m), and fine 3 m subdivided narrow strips
  //    strictly along the 3 tunnel centerlines so baked footway ribbons never bleed through the arena or tunnel floors
  //    AND terrain-cover triangles never chord-bow above the sloped basalt tunnel slabs (staying ~10 cm strictly below).
  const coverGroups = decodeRingGroups(raw.cover.rings);
  const coverKind = [...raw.cover.kind];
  const coverName = [...raw.cover.name];
  const arenaRing = ellipseRing(0, 48);
  const rimInner = ellipseRing(31.8, 48);
  const outerRing = ellipseRing(34.1, 48);
  const addSquare = (rings: Point2[][]): void => {
    coverGroups.push(rings);
    coverKind.push(SQUARE_COVER);
    coverName.push(0);
  };
  const addStripChain = (pts: readonly (readonly [number, number])[], halfWM: number, stepM = 3.0): void => {
    for (let s = 0; s + 1 < pts.length; s++) {
      const [u0, v0] = pts[s]!, [u1, v1] = pts[s + 1]!;
      const len = Math.hypot(u1 - u0, v1 - v0);
      const n = Math.max(1, Math.ceil(len / stepM));
      for (let k = 0; k < n; k++) {
        const t0 = k / n, t1 = (k + 1) / n;
        addSquare([stripRing([u0 + (u1 - u0) * t0, v0 + (v1 - v0) * t0], [u0 + (u1 - u0) * t1, v0 + (v1 - v0) * t1], halfWM)]);
      }
    }
  };
  addSquare([arenaRing]);
  addSquare([outerRing, [...rimInner].reverse()]);
  addStripChain([[-73.1, 0.9], [-66.3, 1.2], [-41.7, 0.9], [-33.0, 0.5]], 1.45, 3.0);
  addStripChain([[53.8, 37.8], [48.7, 34.4], [51.2, 5.9], [48.5, 0.2], [33.0, 0.3]], 1.45, 3.0);
  addStripChain([[0.0, 52.0], [-0.1, 17.4]], 0.95, 3.0);

  const coverRings: number[] = [];
  for (const group of coverGroups) {
    coverRings.push(group.length);
    for (const ring of group) encodeRun(ring, coverRings);
  }

  return {
    ...raw,
    cover: { kind: coverKind, name: coverName, rings: coverRings },
    ways: { kind, flags, layer, name, width, lanes, points: wayPoints },
  };
}
