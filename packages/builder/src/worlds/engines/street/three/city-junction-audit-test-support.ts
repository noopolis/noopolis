// Scans every junction of a real city's drawn ground and detail for what makes streets meet badly: holes in the road
// surface inside the junction, kerb returns that break or are covered by road, straight kerb faces cutting across
// a rounded corner or missing round it, lane paint and cycle lanes running into the junction, and crossings and
// stop lines that stand inside the junction, leave the road or lie askew. Each count is of junctions, corners,
// crossings or stop lines, so one bad corner counts once however many samples it fails.
import type { Point2 } from "../../../shared/layout/index.ts";
import { groundFloats } from "../../../shared/three/index.ts";
import { cityMap, type MapFurniture } from "../layout/city-map-data.ts";
import { cityRoadNorms } from "../layout/city-traffic-config.ts";
import { BackdropSink, GroundSink, type Rgb } from "./city-backdrop-sink.ts";
import { DetailIndex, type TileItems } from "./city-detail-index.ts";
import { drawDetailFurniture } from "./city-detail-furniture.ts";
import { KERB_WIDTH, SIDEWALK_WIDTH, drawDetailWays, kerbedReturn } from "./city-detail-streets.ts";
import { LAYERS, Layer, groundPalette } from "./city-ground-layers.ts";
import { cityPalette } from "./city-palettes.ts";
import { coverLookup, drawGroundWays, drawJunctions, junctionsOf, type Arm } from "./city-ground-ways.ts";
import { GroundWidths } from "./city-ground-widths.ts";
import { bridgeAndTrackCounts } from "./city-junction-audit-bridges-test-support.ts";
import { kerbKinks } from "./city-junction-audit-kerbs-test-support.ts";
import { tramKinks } from "./city-junction-audit-trams-test-support.ts";
import { filletArc, insideRing, junctionCores, type JunctionCore, type JunctionCores } from "./city-junction-cores.ts";

export interface JunctionAudit {
  readonly city: string;
  readonly junctions: number;
  readonly corners: number;
  readonly crossings: number;
  readonly stopLines: number;
  readonly counts: {
    roadGaps: number;
    kerbReturnBreaks: number;
    kerbFacesAcrossCorner: number;
    kerbReturnFaceGaps: number;
    markingsInJunction: number;
    cycleLanesInJunction: number;
    crosswalksInJunction: number;
    crosswalksOffRoad: number;
    crosswalksSkewed: number;
    crosswalksMissing: number;
    stopLinesInJunction: number;
    stopLinesOffRoad: number;
    kerbKinks: number;
    tramKinks: number;
    tramSwitchKinks: number;
    parapetsInDecks: number;
    bridgeRimsOpen: number;
    linesOnTracks: number;
  };
  // A few places of each kind, for looking at.
  readonly examples: Record<string, Point2[]>;
}

const CELL = 4;
const key = (i: number, j: number): number => (i + 50_000) * 100_003 + j + 50_000;

const inTri = (x: number, z: number, t: Float32Array, o: number): boolean => {
  const ax = t[o]!, az = t[o + 1]!, bx = t[o + 2]!, bz = t[o + 3]!, cx = t[o + 4]!, cz = t[o + 5]!;
  const d1 = (bx - ax) * (z - az) - (bz - az) * (x - ax);
  const d2 = (cx - bx) * (z - bz) - (cz - bz) * (x - bx);
  const d3 = (ax - cx) * (z - cz) - (az - cz) * (x - cx);
  return !((d1 < -1e-7 || d2 < -1e-7 || d3 < -1e-7) && (d1 > 1e-7 || d2 > 1e-7 || d3 > 1e-7));
};

// Triangles of a span of ground layers, found by place.
class Cover {
  private readonly tris: Float32Array;
  private readonly cells = new Map<number, number[]>();
  constructor(ground: Float32Array, from: number, to: number, keep: (vertex: number) => boolean = () => true) {
    const kept: number[] = [];
    for (let v = from; v + 2 < to; v += 3) if (keep(v)) kept.push(v);
    this.tris = new Float32Array(kept.length * 6);
    kept.forEach((v, t) => {
      const o = t * 6;
      for (let k = 0; k < 3; k++) {
        this.tris[o + k * 2] = ground[(v + k) * groundFloats]!;
        this.tris[o + k * 2 + 1] = ground[(v + k) * groundFloats + 2]!;
      }
      const xs = [this.tris[o]!, this.tris[o + 2]!, this.tris[o + 4]!], zs = [this.tris[o + 1]!, this.tris[o + 3]!, this.tris[o + 5]!];
      for (let i = Math.floor(Math.min(...xs) / CELL); i <= Math.floor(Math.max(...xs) / CELL); i++)
        for (let j = Math.floor(Math.min(...zs) / CELL); j <= Math.floor(Math.max(...zs) / CELL); j++) {
          const list = this.cells.get(key(i, j));
          if (list) list.push(t);
          else this.cells.set(key(i, j), [t]);
        }
    });
  }
  has(x: number, z: number): boolean {
    for (const t of this.cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []) if (inTri(x, z, this.tris, t * 6)) return true;
    return false;
  }
  // Each triangle's centroid.
  *centroids(): Generator<Point2> {
    for (let o = 0; o < this.tris.length; o += 6)
      yield [(this.tris[o]! + this.tris[o + 2]! + this.tris[o + 4]!) / 3, (this.tris[o + 1]! + this.tris[o + 3]! + this.tris[o + 5]!) / 3];
  }
}

const sameColor = (ground: Float32Array, v: number, color: Rgb): boolean =>
  Math.abs(ground[v * groundFloats + 3]! - color[0]) < 1e-4 && Math.abs(ground[v * groundFloats + 4]! - color[1]) < 1e-4
  && Math.abs(ground[v * groundFloats + 5]! - color[2]) < 1e-4;

const segmentDistance = (p: Point2, a: Point2, b: Point2): number => {
  const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2));
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t);
};

const ringDistance = (ring: readonly Point2[], p: Point2): number => {
  let best = Infinity;
  for (let i = 0; i < ring.length; i++) best = Math.min(best, segmentDistance(p, ring[i]!, ring[(i + 1) % ring.length]!));
  return best;
};

// Whether a point lies inside a core by more than a margin.
const deepIn = (cores: JunctionCores<Arm>, p: Point2, margin = 0.05): JunctionCore<Arm> | undefined =>
  cores.near(p[0], p[0], p[1], p[1]).find((core) => insideRing(core.ring, p[0], p[1]) && ringDistance(core.ring, p) > margin);

// The paint quads of a ground sink in one colour, as corner quadruples (each quad is two triangles a-b-c, a-c-d).
function paintQuads(ground: Float32Array, layers: readonly number[], color: Rgb): Point2[][] {
  const quads: Point2[][] = [], at = (v: number): Point2 => [ground[v * groundFloats]!, ground[v * groundFloats + 2]!];
  for (let v = layers[Layer.paint]!; v + 5 < layers[Layer.paint + 1]!; v += 6)
    if (sameColor(ground, v, color)) quads.push([at(v), at(v + 1), at(v + 2), at(v + 5)]);
  return quads;
}

const emptyItems = (box: TileItems["box"]): TileItems => ({ ways: [], rails: [], barriers: [], quays: [], furniture: [], platforms: [], box, square: box });

/** Scans one city. */
export function auditCityJunctions(city: string): JunctionAudit {
  const map = cityMap(city), detail = new DetailIndex(map), palette = groundPalette(city), coverAt = coverLookup(map.cover);
  const junctions = junctionsOf(map.ways, palette, city, coverAt);
  const cores = junctionCores(junctions, cityRoadNorms(city).kerbRadiusU);
  detail.junctionCores = cores;
  detail.wayWidths = new GroundWidths(map);
  const sink = new GroundSink(LAYERS, 1 << 18);
  drawGroundWays(sink, detail, map.ways, coverAt, palette, map);
  drawJunctions(sink, detail, junctions, palette, map);
  const { ground, layers } = sink.result();
  const road = new Cover(ground, layers[Layer.minor]!, layers[Layer.main + 1]!);
  const kerb = new Cover(ground, layers[Layer.kerb]!, layers[Layer.kerb + 1]!);
  const walk = new Cover(ground, layers[Layer.path]!, layers[Layer.kerb + 1]!);
  const lane = new Cover(ground, layers[Layer.lane]!, layers[Layer.lane + 1]!);

  // The detail over the whole map at once: lane paint and kerb faces.
  const all = emptyItems([-1e6, 1e6, -1e6, 1e6]);
  all.ways = detail.wayLines.map((line, n) => ({ line: n, segments: line.points.slice(1).map((_, i) => i) }));
  const solids = new BackdropSink(1 << 18), paint = new GroundSink(LAYERS, 1 << 16);
  drawDetailWays(solids, paint, detail, all);
  const painted = paint.result();
  const markings = paintQuads(painted.ground, painted.layers, cityPalette(city).ground.paint.color);
  const faceData = solids.result(), faces: [Point2, Point2][] = [];
  const faceCells = new Map<number, number[]>();
  for (let o = 0; o + 35 < faceData.length; o += 36) {
    const a: Point2 = [faceData[o]!, faceData[o + 2]!], b: Point2 = [faceData[o + 6]!, faceData[o + 8]!];
    // Only upright faces (flat or sloped on terrain): the top corners stand vertically over b and a.
    const topOverB = Math.hypot(faceData[o + 12]! - b[0], faceData[o + 14]! - b[1]) <= 1e-4 && Math.abs(faceData[o + 13]! - faceData[o + 7]!) > 1e-4;
    const topOverA = Math.hypot(faceData[o + 30]! - a[0], faceData[o + 32]! - a[1]) <= 1e-4 && Math.abs(faceData[o + 31]! - faceData[o + 1]!) > 1e-4;
    if (!topOverB || !topOverA) continue;
    faces.push([a, b]);
    const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const k = key(Math.floor(m[0]! / CELL), Math.floor(m[1]! / CELL)), list = faceCells.get(k);
    if (list) list.push(faces.length - 1);
    else faceCells.set(k, [faces.length - 1]);
  }
  const facesNear = function* (p: Point2): Generator<[Point2, Point2]> {
    const i0 = Math.floor(p[0] / CELL), j0 = Math.floor(p[1] / CELL);
    for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) for (const f of faceCells.get(key(i, j)) ?? []) yield faces[f]!;
  };

  const counts = {
    roadGaps: 0, kerbReturnBreaks: 0, kerbFacesAcrossCorner: 0, kerbReturnFaceGaps: 0, markingsInJunction: 0, cycleLanesInJunction: 0,
    crosswalksInJunction: 0, crosswalksOffRoad: 0, crosswalksSkewed: 0, crosswalksMissing: 0, stopLinesInJunction: 0, stopLinesOffRoad: 0,
    kerbKinks: 0, tramKinks: 0, tramSwitchKinks: 0, parapetsInDecks: 0, bridgeRimsOpen: 0, linesOnTracks: 0,
  };
  const examples: Record<string, Point2[]> = {};
  const note = (kind: keyof typeof counts, at: Point2): void => {
    counts[kind]++;
    const list = (examples[kind] ??= []);
    if (list.length < 6) list.push([Math.round(at[0] * 100) / 100, Math.round(at[1] * 100) / 100]);
  };

  // Kerbs run smoothly along each street: no joint turns more than 10 degrees.
  for (const p of kerbKinks(faces, cores, 10)) note("kerbKinks", p);
  const trams = tramKinks(map, 10);
  for (const p of trams.kinks) note("tramKinks", p);
  for (const p of trams.switches) note("tramSwitchKinks", p);
  const bridges = bridgeAndTrackCounts(map, markings);
  for (const p of bridges.parapetsInDecks) note("parapetsInDecks", p);
  for (const p of bridges.bridgeRimsOpen) note("bridgeRimsOpen", p);
  for (const p of bridges.linesOnTracks) note("linesOnTracks", p);

  const raised = !!palette.raisedSidewalks, kerbW = raised ? KERB_WIDTH * 1.85 : KERB_WIDTH;
  let corners = 0;
  for (const core of cores.all) {
    // Holes in the road surface inside the junction: on any street's own carriageway between the middle and its mouth,
    // inside the kerbs of the others (not the corner a skewed street's square end would poke past the far kerb).
    const [l, r, n0, f] = core.box, [ax, az] = core.at;
    const frame = (k: number, x: number, z: number): [number, number] => {
      const [hx, hz] = core.arms[k]!.heading;
      return [(x - ax) * hx + (z - az) * hz, (z - az) * hx - (x - ax) * hz];
    };
    // (Short of where the street bends: its ribbon's mitre cuts the inside of the bend.)
    const onArm = (x: number, z: number): boolean => core.arms.some(({ effectiveHalf, segLen }, k) => {
      const [t, w] = frame(k, x, z);
      return t >= 0 && t <= Math.min(core.mouths[k]!, segLen - effectiveHalf) && Math.abs(w) <= effectiveHalf - 0.08;
    });
    // Past a kerb with no street opening beside it (a through street's far side), where a skewed street's square
    // end would poke out.
    const n = core.arms.length, turn = (a: number, b: number): number => ((b - a) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) || 2 * Math.PI;
    const pastKerb = (x: number, z: number): boolean => core.arms.some(({ angle, effectiveHalf }, k) => {
      const [t, w] = frame(k, x, z);
      if (t < -effectiveHalf || t > core.mouths[k]! || Math.abs(w) <= effectiveHalf) return false;
      const next = core.arms[(k + 1) % n]!.angle, prev = core.arms[(k + n - 1) % n]!.angle;
      return w > 0 ? turn(angle, next) > Math.PI - 0.15 : turn(prev, angle) > Math.PI - 0.15;
    });
    let gap: Point2 | null = null;
    for (let x = l + 0.125; x < r && !gap; x += 0.25)
      for (let z = n0 + 0.125; z < f && !gap; z += 0.25)
        if (onArm(x, z) && !pastKerb(x, z) && !road.has(x, z)) gap = [x, z];
    if (gap) note("roadGaps", gap);

    core.corners.forEach((corner, i) => {
      const fillet = corner?.fillet;
      const a = core.arms[i]!, b = core.arms[(i + 1) % core.arms.length]!;
      if (!corner || !fillet || !kerbedReturn(detail, a, b, fillet)) return;
      const mid = filletArc(fillet, 2)[1]!;
      corners++;
      // The kerb band and the sidewalk behind it run round the return, and the road fills the corner up to it.
      // Where another street's carriageway runs over the return, the return ends there.
      // judged on the kerb line itself, at the same angles as the samples.
      const free = (radius: number, steps: number): Point2[] => {
        const kerbLine = filletArc(fillet, steps);
        return filletArc(fillet, steps, radius).filter((_, k) => k > 0 && k < steps && !detail.onCarriageway(...kerbLine[k]!, 0.05) && !cores.onRoad(...kerbLine[k]!, core));
      };
      const onKerb = free(fillet.r - kerbW / 2, 6), onWalk = free(fillet.r - (SIDEWALK_WIDTH + kerbW) / 2, 6), onRoad = free(fillet.r + 0.05, 6);
      if (onKerb.some(([x, z]) => !kerb.has(x, z) || road.has(x, z)) || onWalk.some(([x, z]) => !walk.has(x, z) || road.has(x, z))
        || onRoad.some(([x, z]) => !road.has(x, z))) note("kerbReturnBreaks", mid);
      // No straight kerb face stands between the sharp corner and the tangent points.
      const across = [[a, 1, corner.ta, fillet.tanA], [b, -1, corner.tb, fillet.tanB]] as const;
      const cut = across.some(([arm, side, from, to]) => {
        const [hx, hz] = arm.heading, half = arm.effectiveHalf;
        for (let t = from + 0.1; t < to - 0.1; t += 0.1) {
          const p: Point2 = [core.at[0] + hx * t - side * hz * half, core.at[1] + hz * t + side * hx * half];
          for (const [fa, fb] of facesNear(p)) {
            // The return's own faces lie on its circle.
            const onArc = [fa, fb].every(([x, z]) => Math.abs(Math.hypot(x - fillet.centre[0], z - fillet.centre[1]) - fillet.r) < 0.01);
            if (!onArc && segmentDistance(p, fa, fb) < 0.02) return true;
          }
        }
        return false;
      });
      if (cut) note("kerbFacesAcrossCorner", corner.corner);
      // An upright kerb face runs round the whole return.
      if (free(fillet.r, 8).some((p) => { for (const [fa, fb] of facesNear(p)) if (segmentDistance(p, fa, fb) < 0.03) return false; return true; }))
        note("kerbReturnFaceGaps", mid);
    });
  }

  // Lane paint and cycle lanes stop at the mouths.
  const paintIn = new Set<JunctionCore<Arm>>(), laneIn = new Set<JunctionCore<Arm>>();
  for (const quad of markings) {
    const c: Point2 = [(quad[0]![0] + quad[2]![0]) / 2, (quad[0]![1] + quad[2]![1]) / 2], core = deepIn(cores, c);
    if (core) paintIn.add(core);
  }
  for (const c of lane.centroids()) {
    const core = deepIn(cores, c);
    if (core) laneIn.add(core);
  }
  for (const core of paintIn) note("markingsInJunction", core.at);
  for (const core of laneIn) note("cycleLanesInJunction", core.at);

  // Crossings and stop lines: inside no junction, on the road from end to end, and square to it.
  const stepping = cityPalette(city).crossingStyle === "stepping-stones";
  let crossings = 0, stopLines = 0;
  const check = (item: MapFurniture, kind: "crosswalks" | "stopLines"): void => {
    // As far as the drawing looks for its road.
    const near = detail.nearestRoad(item.at[0], item.at[1], kind === "crosswalks" ? 2.2 : 3);
    if (!near) return;
    const items = emptyItems([0, 0, 0, 0]);
    items.furniture = [item];
    const g = new GroundSink(LAYERS, 1 << 10);
    drawDetailFurniture(new BackdropSink(1 << 12), g, detail, items);
    const out = g.result(), quads = paintQuads(out.ground, out.layers, palette.paint.color);
    if (kind === "crosswalks") crossings++;
    else stopLines++;
    if (!quads.length) {
      if (kind === "crosswalks" && !stepping) note("crosswalksMissing", item.at);
      return;
    }
    let inside = false, off: Point2 | null = null, skew = false;
    // The road the whole marking stands on, found from its middle: a stripe near a mouth is closer to the cross street.
    const mean = quads.flat().reduce<Point2>((m, [x, z]) => [m[0] + x, m[1] + z], [0, 0]).map((v) => v / (4 * quads.length)) as Point2;
    // Where a mapped street bends under the marking, either piece's direction is square to it.
    const under = detail.nearestRoad(mean[0], mean[1], 4), points = under ? detail.wayLines[under.line]!.points : [];
    const directions = under ? [under.segment - 1, under.segment, under.segment + 1].filter((i) => i >= 0 && i + 1 < points.length).map((i): Point2 => {
      const dx = points[i + 1]![0] - points[i]![0], dz = points[i + 1]![1] - points[i]![1], l = Math.hypot(dx, dz) || 1;
      return [dx / l, dz / l];
    }) : [];
    for (const quad of quads) {
      const c: Point2 = [(quad[0]![0] + quad[2]![0]) / 2, (quad[0]![1] + quad[2]![1]) / 2];
      if (deepIn(cores, c)) inside = true;
      for (const [x, z] of quad) {
        const dx = c[0] - x, dz = c[1] - z, d = Math.hypot(dx, dz) || 1, s = Math.min(0.04, d / 2), p: Point2 = [x + (dx / d) * s, z + (dz / d) * s];
        if (!road.has(p[0], p[1])) off ??= p;
      }
      const e1 = Math.hypot(quad[1]![0] - quad[0]![0], quad[1]![1] - quad[0]![1]), e2 = Math.hypot(quad[3]![0] - quad[0]![0], quad[3]![1] - quad[0]![1]);
      const [p, q] = e1 >= e2 ? [quad[0]!, quad[1]!] : [quad[0]!, quad[3]!];
      const ux = q[0] - p[0], uz = q[1] - p[1], ul = Math.hypot(ux, uz) || 1;
      // Square to the road: the long side along it or straight across.
      const tilt = (along: Point2): number => {
        const cos = Math.abs((ux * along[0] + uz * along[1]) / ul);
        return Math.min(Math.acos(Math.min(1, cos)), Math.asin(Math.min(1, cos)));
      };
      if (directions.length && Math.min(...directions.map(tilt)) > (8 * Math.PI) / 180) skew = true;
    }
    if (kind === "crosswalks") {
      if (inside) note("crosswalksInJunction", item.at);
      if (off) note("crosswalksOffRoad", off);
      if (skew) note("crosswalksSkewed", item.at);
    } else {
      if (inside) note("stopLinesInJunction", item.at);
      if (off) note("stopLinesOffRoad", off);
    }
  };
  for (const item of map.furniture) {
    if (item.kind === "crossing") check(item, "crosswalks");
    else if (item.kind === "signals") check(item, "stopLines");
  }
  return { city, junctions: cores.all.filter((core) => !core.link).length, corners, crossings, stopLines, counts, examples };
}
