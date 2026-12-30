// Smooth lane-center curves for real-city road traffic: real physical lane offsets (respecting
// drive side, one-way vs two-way, and carriageway half-width), tangent-fitted circular turning arcs
// matched to the road kerb radius, and S-curve tapered lane merges. Pure geometry.
import { ROAD_Y } from "./city-map-levels.ts";

export type CurveDriveSide = "left" | "right";

export interface SmoothedLaneCurve {
  readonly points: Float32Array;
  readonly cumLen: Float32Array;
  readonly headings: Float32Array;
  readonly length: number;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  /** Cumulative curve distance corresponding to each original input node index. */
  readonly nodeDist: Float32Array;
}

const wrapAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** Scene units of half a carriageway in one step of the session road data's `halves`. */
export const HALF_STEP = .1;

/**
 * Computes the unsigned lateral offset (in scene units) from a carriageway's centreline to the
 * driving lane centre for a motor vehicle at `scale`. Single-lane one-way streets stay centred (0);
 * two-way streets keep vehicles between the centre line and the kerb on the city's drive side.
 */
export function roadLaneOffset(innerHalf: number, lanes: number, oneway: boolean, scale: number): number {
  const half = Math.max(0.45, innerHalf);
  const vehHalf = 0.52 * scale;
  if (oneway) {
    if (lanes <= 1 || half < 1.12) return 0;
    return Math.max(0, Math.min(half * 0.42, half - vehHalf - 0.14));
  }
  const ideal = lanes >= 4 ? half * 0.50 : half * 0.48;
  const minOff = Math.min(half * 0.48, vehHalf + 0.08);
  const maxOff = Math.max(0, half - vehHalf - 0.14);
  if (maxOff >= minOff) return Math.min(maxOff, Math.max(minOff, ideal));
  return Math.max(0, maxOff);
}

interface LaneSeg {
  ax: number; az: number;
  bx: number; bz: number;
  ux: number; uz: number;
  len: number;
  lat: number;
  heading: number;
  startNode: number;
  endNode: number;
}

function sampleCubic(
  p0x: number, p0z: number, c1x: number, c1z: number, c2x: number, c2z: number, p3x: number, p3z: number,
  steps: number, outX: number[], outZ: number[], outH: number[],
): void {
  for (let k = 0; k <= steps; k++) {
    const t = k / steps, mt = 1 - t;
    const x = mt * mt * mt * p0x + 3 * mt * mt * t * c1x + 3 * mt * t * t * c2x + t * t * t * p3x;
    const z = mt * mt * mt * p0z + 3 * mt * mt * t * c1z + 3 * mt * t * t * c2z + t * t * t * p3z;
    const tx = 3 * mt * mt * (c1x - p0x) + 6 * mt * t * (c2x - c1x) + 3 * t * t * (p3x - c2x);
    const tz = 3 * mt * mt * (c1z - p0z) + 6 * mt * t * (c2z - c1z) + 3 * t * t * (p3z - c2z);
    const h = Math.hypot(tx, tz) > 1e-6 ? Math.atan2(tz, tx) : Math.atan2(p3z - p0z, p3x - p0x);
    const prevN = outX.length;
    if (prevN > 0 && Math.hypot(x - outX[prevN - 1]!, z - outZ[prevN - 1]!) < 1e-4) {
      outH[prevN - 1] = h;
      continue;
    }
    outX.push(x);
    outZ.push(z);
    outH.push(h);
  }
}

interface CornerCurve {
  readonly backIn: number;
  readonly fwdOut: number;
  readonly skipEndSeg: number;
  readonly sx: number; readonly sz: number;
  readonly c1x: number; readonly c1z: number;
  readonly c2x: number; readonly c2z: number;
  readonly ex: number; readonly ez: number;
  readonly steps: number;
}

function makeAntiCuspCubic(
  sx: number, sz: number, u0x: number, u0z: number,
  ex: number, ez: number, u1x: number, u1z: number,
  backIn: number, fwdOut: number, skipEndSeg: number, absTurn: number,
): CornerCurve | null {
  const chordX = ex - sx, chordZ = ez - sz;
  const chord = Math.hypot(chordX, chordZ);
  if (chord < 0.05) return null;
  const p0 = chordX * u0x + chordZ * u0z;
  const p1 = chordX * u1x + chordZ * u1z;
  const dot = Math.max(-0.98, Math.min(1, u0x * u1x + u0z * u1z));
  const idealH = (chord * 2) / (3 * (1 + Math.sqrt(Math.max(0.01, (1 + dot) / 2))));
  let h1: number, h2: number;
  if (p0 > 0.08 && p1 > 0.08) {
    // Strictly monotonic Bezier handles: guaranteed free of loops/cusps.
    h1 = Math.min(idealH, p0 * 0.62, chord * 0.55);
    h2 = Math.min(idealH, p1 * 0.62, chord * 0.55);
  } else {
    const soft = chord * 0.28;
    h1 = soft;
    h2 = soft;
  }
  const steps = Math.max(6, Math.min(28, Math.ceil(Math.max(absTurn / 0.08, chord / 0.28))));
  return {
    backIn, fwdOut, skipEndSeg, sx, sz,
    c1x: sx + u0x * h1, c1z: sz + u0z * h1,
    c2x: ex - u1x * h2, c2z: ez - u1z * h2,
    ex, ez, steps,
  };
}

function coalesceSegments(rawSegs: readonly LaneSeg[]): LaneSeg[] {
  const merged: LaneSeg[] = [];
  for (const s of rawSegs) {
    const prev = merged.at(-1);
    if (prev) {
      const turn = Math.abs(wrapAngle(s.heading - prev.heading));
      const latDiff = Math.abs(s.lat - prev.lat);
      const isStub = Math.min(prev.len, s.len) < 2.2;
      if (latDiff < 0.03 && (turn < 0.008 || (isStub && turn < 0.05))) {
        const dx = s.bx - prev.ax, dz = s.bz - prev.az, len = Math.hypot(dx, dz);
        if (len > 1e-4) {
          const perp = Math.abs((s.ax - prev.ax) * dz - (s.az - prev.az) * dx) / len;
          if (perp < 0.04) {
            prev.bx = s.bx; prev.bz = s.bz;
            prev.ux = dx / len; prev.uz = dz / len;
            prev.len = len;
            prev.heading = Math.atan2(dz, dx);
            prev.endNode = s.endNode;
            continue;
          }
        }
      }
    }
    merged.push({ ...s });
  }
  return merged;
}

/**
 * Fits a C1-continuous lane-centre curve to a directed road polyline: offsets every segment to its
 * real lane on `driveSide`, coalesces collinear stubs, fits kerb-matched circular turning arcs at
 * direction changes, and fits smooth S-curve tapers at lane-count / width merges.
 */
export function buildSmoothedLaneCurve(
  nodeCoords: readonly (readonly [number, number])[],
  edgeUnsignedOffsets: readonly number[],
  driveSide: CurveDriveSide,
  kerbRadiusU = 1.875,
  mergeTaperRatio = 4.5,
  nodesByLength = false,
): SmoothedLaneCurve | null {
  const n = nodeCoords.length;
  if (n < 2) return null;
  const side = driveSide === "left" ? -1 : 1;

  const rawSegs: LaneSeg[] = [];
  for (let i = 0; i + 1 < n; i++) {
    const [x0, z0] = nodeCoords[i]!;
    const [x1, z1] = nodeCoords[i + 1]!;
    const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz);
    if (len < 1e-4) continue;
    const ux = dx / len, uz = dz / len;
    const lat = (edgeUnsignedOffsets[i] ?? 0) * side;
    const nx = -uz * lat, nz = ux * lat;
    rawSegs.push({
      ax: x0 + nx, az: z0 + nz,
      bx: x1 + nx, bz: z1 + nz,
      ux, uz, len, lat, heading: Math.atan2(uz, ux),
      startNode: i, endNode: i + 1,
    });
  }
  const segs = coalesceSegments(rawSegs);
  if (!segs.length) return null;

  const m = segs.length;
  const desiredBack = new Float64Array(m);
  const desiredFwd = new Float64Array(m);
  const isMergeCorner = new Uint8Array(m);
  const bridgeStub = new Uint8Array(m);

  // Identify isolated micro-segments (< 1.4u) flanked by two turns so we bridge them with one smooth arc.
  for (let i = 1; i + 1 < m; i++) {
    if (bridgeStub[i - 1] || segs[i]!.len >= 1.4) continue;
    const t0 = Math.abs(wrapAngle(segs[i]!.heading - segs[i - 1]!.heading));
    const t1 = Math.abs(wrapAngle(segs[i + 1]!.heading - segs[i]!.heading));
    if (t0 > 0.22 && t1 > 0.22) bridgeStub[i] = 1;
  }

  for (let i = 1; i < m; i++) {
    if (bridgeStub[i - 1]) continue;
    const prev = segs[i - 1]!;
    const nextIdx = bridgeStub[i] && i + 1 < m ? i + 1 : i;
    const next = segs[nextIdx]!;
    const turn = wrapAngle(next.heading - prev.heading);
    const absTurn = Math.abs(turn);
    const latDiff = Math.abs(next.lat - prev.lat);

    if (nextIdx === i && absTurn < 0.06) {
      if (latDiff < 0.03) continue;
      isMergeCorner[i] = 1;
      const taperLen = Math.max(2.0, latDiff * mergeTaperRatio);
      desiredBack[i] = Math.min(prev.len * 0.85, taperLen * 0.5);
      desiredFwd[i] = Math.min(next.len * 0.85, taperLen * 0.5);
      continue;
    }

    const det = prev.ux * next.uz - prev.uz * next.ux;
    const insideTurn = turn * side > 0;
    const avgLat = 0.5 * (Math.abs(prev.lat) + Math.abs(next.lat));
    const estHalf = avgLat > 0.05 ? avgLat * 2.0 : 1.05;
    const localKerbR = Math.min(kerbRadiusU, Math.max(1.15, 1.08 * estHalf));
    const rTarget = insideTurn
      ? Math.min(kerbRadiusU * 0.95, Math.max(1.45, localKerbR + Math.max(0.2, estHalf - avgLat) * 0.78))
      : Math.max(1.85, Math.min(3.0, kerbRadiusU * 1.15));

    if (Math.abs(det) > 0.04) {
      const dx = next.ax - prev.bx, dz = next.az - prev.bz;
      const t0 = (dx * next.uz - dz * next.ux) / det;
      const t1 = (prev.uz * dx - prev.ux * dz) / det;
      const rawTan = rTarget * Math.tan(Math.min(Math.PI * 0.46, absTurn * 0.5));
      const minTan = Math.max(0.45, t0 + 0.18, -t1 + 0.18);
      const dTan = Math.max(minTan, rawTan);
      desiredBack[i] = Math.max(0.25, Math.min(prev.len * 0.90, dTan - t0));
      desiredFwd[nextIdx] = Math.max(0.25, Math.min(next.len * 0.90, dTan + t1));
    } else {
      desiredBack[i] = Math.min(prev.len * 0.8, Math.max(1.0, rTarget));
      desiredFwd[nextIdx] = Math.min(next.len * 0.8, Math.max(1.0, rTarget));
    }
  }

  // Enforce segment length budget: fwd[i] + back[i+1] <= segs[i].len * 0.95.
  // Give real turns priority over minor lane-offset merges sharing the same short segment.
  for (let i = 0; i < m; i++) {
    if (bridgeStub[i]) continue;
    const f = desiredFwd[i]!;
    const nextCornerIdx = i + 1 < m ? i + 1 : -1;
    const b = nextCornerIdx >= 0 ? desiredBack[nextCornerIdx]! : 0;
    const cap = segs[i]!.len * 0.95;
    if (f + b <= cap || f + b <= 1e-6) continue;
    const fMinor = isMergeCorner[i] === 1;
    const bMinor = nextCornerIdx >= 0 && isMergeCorner[nextCornerIdx] === 1;
    if (fMinor && !bMinor) {
      const bKeep = Math.min(b, cap * 0.82);
      desiredFwd[i] = Math.max(0, cap - bKeep);
      desiredBack[nextCornerIdx] = bKeep;
    } else if (bMinor && !fMinor) {
      const fKeep = Math.min(f, cap * 0.82);
      desiredFwd[i] = fKeep;
      desiredBack[nextCornerIdx] = Math.max(0, cap - fKeep);
    } else {
      const k = cap / (f + b);
      desiredFwd[i] = f * k;
      if (nextCornerIdx >= 0) desiredBack[nextCornerIdx] = b * k;
    }
  }

  const corners: (CornerCurve | null)[] = new Array<CornerCurve | null>(m).fill(null);
  for (let i = 1; i < m; i++) {
    if (bridgeStub[i - 1]) continue;
    const nextIdx = bridgeStub[i] && i + 1 < m ? i + 1 : i;
    const backIn = desiredBack[i]!, fwdOut = desiredFwd[nextIdx]!;
    if (backIn <= 1e-4 && fwdOut <= 1e-4) continue;
    const prev = segs[i - 1]!, next = segs[nextIdx]!;
    const sx = prev.bx - prev.ux * backIn, sz = prev.bz - prev.uz * backIn;
    const ex = next.ax + next.ux * fwdOut, ez = next.az + next.uz * fwdOut;

    if (nextIdx === i && isMergeCorner[i]) {
      const chord = Math.hypot(ex - sx, ez - sz);
      if (chord < 0.05) continue;
      const h = Math.min((backIn + fwdOut) * 0.45, chord * 0.48);
      corners[i] = {
        backIn, fwdOut, skipEndSeg: i, sx, sz,
        c1x: sx + prev.ux * h, c1z: sz + prev.uz * h,
        c2x: ex - next.ux * h, c2z: ez - next.uz * h,
        ex, ez,
        steps: Math.max(4, Math.min(16, Math.ceil((backIn + fwdOut) / 0.4))),
      };
      continue;
    }

    const absTurn = Math.abs(wrapAngle(next.heading - prev.heading));
    corners[i] = makeAntiCuspCubic(sx, sz, prev.ux, prev.uz, ex, ez, next.ux, next.uz, backIn, fwdOut, nextIdx, absTurn);
  }

  const outX: number[] = [];
  const outZ: number[] = [];
  const outH: number[] = [];
  const nodeDist = new Float32Array(n);
  let runningDist = 0;

  const pushPt = (x: number, z: number, h: number): void => {
    const k = outX.length;
    if (k > 0) {
      const d = Math.hypot(x - outX[k - 1]!, z - outZ[k - 1]!);
      if (d < 1e-4) { outH[k - 1] = h; return; }
      runningDist += d;
    }
    outX.push(x);
    outZ.push(z);
    outH.push(h);
  };

  let segIdx = 0;
  while (segIdx < m) {
    const seg = segs[segIdx]!;
    const segStartDist = runningDist;
    const startTrim = desiredFwd[segIdx]!;
    const nextCorner = segIdx + 1 < m ? corners[segIdx + 1] : null;
    const endTrim = nextCorner ? nextCorner.backIn : 0;
    const sx = seg.ax + seg.ux * startTrim, sz = seg.az + seg.uz * startTrim;
    const ex = seg.bx - seg.ux * endTrim, ez = seg.bz - seg.uz * endTrim;

    if (segIdx === 0) {
      pushPt(sx, sz, seg.heading);
      nodeDist[0] = 0;
    } else if (!corners[segIdx] && !bridgeStub[segIdx - 1]) {
      pushPt(sx, sz, seg.heading);
    }
    if (startTrim + endTrim < seg.len - 1e-3) {
      pushPt(ex, ez, seg.heading);
    }

    const segEndDist = runningDist;
    // Fill nodeDist (evenly for old recordings, else where each node lies) for any coalesced interior nodes on this straight segment.
    const spanNodes = Math.max(1, seg.endNode - seg.startNode);
    for (let ni = seg.startNode + 1; ni < seg.endNode; ni++) {
      const [px, pz] = nodeCoords[ni]!, along = (px - sx) * seg.ux + (pz - sz) * seg.uz;
      nodeDist[ni] = segStartDist + (nodesByLength ? Math.max(0, Math.min(segEndDist - segStartDist, along)) : ((segEndDist - segStartDist) * (ni - seg.startNode)) / spanNodes);
    }

    if (nextCorner) {
      const beforeIdx = outX.length;
      sampleCubic(
        nextCorner.sx, nextCorner.sz, nextCorner.c1x, nextCorner.c1z,
        nextCorner.c2x, nextCorner.c2z, nextCorner.ex, nextCorner.ez,
        nextCorner.steps, outX, outZ, outH,
      );
      let curveLen = 0;
      for (let k = Math.max(1, beforeIdx); k < outX.length; k++) {
        curveLen += Math.hypot(outX[k]! - outX[k - 1]!, outZ[k]! - outZ[k - 1]!);
      }
      runningDist += curveLen;
      const midDist = runningDist - curveLen * 0.5;
      const endSeg = segs[nextCorner.skipEndSeg]!;
      for (let ni = seg.endNode; ni <= endSeg.startNode; ni++) nodeDist[ni] = midDist;
      segIdx = nextCorner.skipEndSeg;
    } else {
      nodeDist[seg.endNode] = runningDist;
      segIdx++;
    }
  }

  if (outX.length < 2) return null;
  const count = outX.length, points = new Float32Array(count * 2), cumLen = new Float32Array(count), headings = new Float32Array(count);
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, dist = 0;
  for (let i = 0; i < count; i++) {
    const x = outX[i]!, z = outZ[i]!;
    points[i * 2] = x; points[i * 2 + 1] = z; headings[i] = outH[i]!;
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    if (i > 0) dist += Math.hypot(x - outX[i - 1]!, z - outZ[i - 1]!);
    cumLen[i] = dist;
  }
  return dist >= 1e-3 ? { points, cumLen, headings, length: dist, minX, maxX, minZ, maxZ, nodeDist } : null;
}

/** Samples position and C1-smooth heading along a pre-smoothed lane curve. */
export function sampleSmoothedLaneCurve(
  points: Float32Array, cumLen: Float32Array, headings: Float32Array, distance: number,
): [x: number, y: number, z: number, heading: number] {
  let lo = 0, hi = cumLen.length - 2;
  while (lo < hi) { const mid = (lo + hi + 1) >>> 1; if (cumLen[mid]! <= distance) lo = mid; else hi = mid - 1; }
  const d0 = cumLen[lo]!, d1 = cumLen[lo + 1]!, t = Math.max(0, Math.min(1, (distance - d0) / Math.max(1e-6, d1 - d0)));
  const ax = points[lo * 2]!, az = points[lo * 2 + 1]!, bx = points[(lo + 1) * 2]!, bz = points[(lo + 1) * 2 + 1]!;
  return [ax + (bx - ax) * t, ROAD_Y, az + (bz - az) * t, headings[lo]! + wrapAngle(headings[lo + 1]! - headings[lo]!) * t];
}

/** Where a car is drawn a share `f` of the way between two steps: round a corner on a curve, so it goes where it points. */
export function betweenSteps(car: Readonly<Record<"prevX" | "prevZ" | "prevCos" | "prevSin" | "x" | "z" | "cos" | "sin", number>>, f: number): readonly [x: number, z: number, heading: number] {
  const { prevX, prevZ, prevCos, prevSin, cos, sin } = car, dx = car.x - prevX, dz = car.z - prevZ, far = Math.hypot(dx, dz), turn = prevCos * cos + prevSin * sin;
  if (turn > .985 || turn < -.85 || dx * prevCos + dz * prevSin < -.2 * far || dx * cos + dz * sin < -.8 * far || far < 1e-3) {
    const flip = turn < -.85 ? -1 : 1;
    return [prevX + dx * f, prevZ + dz * f, Math.atan2(prevSin * flip + (sin - prevSin * flip) * f, prevCos * flip + (cos - prevCos * flip) * f)];
  }
  // A tight curve, so it does not swing out into what stands beside the corner.
  const g = 1 - f, pull = far * .3, a = pull * f * g * g, b = -pull * f * f * g, on = f * f * (3 - 2 * f), va = pull * g * (1 - 3 * f), vb = pull * f * (3 * f - 2), v = 6 * f * g;
  return [prevX + dx * on + prevCos * a + cos * b, prevZ + dz * on + prevSin * a + sin * b, Math.atan2(dz * v + prevSin * va + sin * vb, dx * v + prevCos * va + cos * vb)];
}
