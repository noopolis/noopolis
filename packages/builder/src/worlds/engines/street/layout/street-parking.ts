import { StreetGraph } from "../../../shared/layout/street-paths-graph.ts";
import type { StreetEdge } from "../../../shared/layout/street-paths-graph.ts";
import { clearanceArea, corridor, parkingClearance, parkingObstacles, rectangle } from "../../../shared/layout/street-parking-geometry.ts";
import type { Point3 } from "../../../shared/layout/street-turns.ts";

export type Transform = (point: Point3) => Point3;

/** A curbside bay with its walking, entry and departure geometry. */
export interface StreetParkingBay {
  id: string;
  area: string;
  kind?: "car" | "bicycle";
  rack?: string;
  at: Point3;
  heading: number;
  length: number;
  width: number;
  foot: Point3;
  enter: Point3;
  leave: Point3;
  approach: Point3[];
  departure: Point3[];
}

/** The part of a street network the parking planner reads and extends. */
export interface ParkingNetwork {
  road: StreetGraph;
  walk: StreetGraph;
  track: StreetGraph;
  river: StreetGraph;
  ports: Map<string, { parkingArea?: string | undefined }>;
  parking: Map<string, StreetParkingBay>;
  stops?: { rail?: readonly { walk: Point3; ride: Point3; forecourt?: boolean; station?: boolean }[] };
  parkingReady?: boolean;
  parkingArea?: string;
  roman?: boolean | undefined;
}

export interface ParkingBuilding { x: number; z: number; shell?: { width: number; depth: number } | undefined }

export interface ParkingOptions {
  accessSurface?: "entrance";
  scale?: number;
  buildings?: Iterable<ParkingBuilding>;
  area?: string;
  bounds?: [number, number, number, number] | undefined;
  water?: [number, number] | undefined;
  waterBands?: { left: number; right: number; z: number; halfWidth: number }[];
}

interface Segment {
  axis: string; ux: number; uz: number; c: number; sign: number; lo: number; hi: number; edge: StreetEdge;
}
interface Run extends Segment { parts: Segment[] }

const epsilon = .00001;
const dist = (a: Point3, b: Point3) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
const along = (run: Run | Segment, p: Point3) => p[0] * run.ux + p[2] * run.uz;

// Merge connected, parallel pieces for measuring curb length, retaining the actual graph edges and their elevations.
function runs(edges: StreetEdge[], eligible: string[], directed: boolean): Run[] {
  const lines = new Map<string, Segment[]>();
  for (const edge of edges) {
    if (!eligible.includes(edge.surface)) continue;
    const { from: a, to: b } = edge;
    const dx = b[0] - a[0], dz = b[2] - a[2], length = Math.hypot(dx, dz);
    if (length < epsilon) continue;
    const dir = Math.abs(dx) < epsilon ? Math.sign(dz) : Math.sign(dx);
    const ux = dir * dx / length, uz = dir * dz / length, sign = directed ? dir : 1;
    const axis = [Math.round(ux * 10000), Math.round(uz * 10000)].join("/");
    const c = -a[0] * uz + a[2] * ux, start = a[0] * ux + a[2] * uz, end = b[0] * ux + b[2] * uz;
    const key = [axis, Math.round(c * 10000), sign].join("/");
    if (!lines.has(key)) lines.set(key, []);
    lines.get(key)!.push({ axis, ux, uz, c, sign, lo: Math.min(start, end), hi: Math.max(start, end), edge });
  }
  const result: Run[] = [];
  for (const segments of lines.values()) {
    let run: Run | undefined;
    for (const s of segments.sort((a, b) => a.lo - b.lo)) {
      if (!run || s.lo > run.hi + epsilon) {
        run = { ...s, parts: [] };
        result.push(run);
      }
      run.parts.push(s);
      run.hi = Math.max(run.hi, s.hi);
    }
  }
  return result;
}

function pin(run: Run, at: number, pins: Map<StreetEdge, Point3[]>): Point3 {
  const part = run.parts.find(p => at >= p.lo - epsilon && at <= p.hi + epsilon)!;
  const { from, to } = part.edge, t = (at - along(run, from)) / (along(run, to) - along(run, from));
  const p = from.map((v, i) => v + (to[i]! - v) * Math.max(0, Math.min(1, t))) as Point3;
  if (!pins.has(part.edge)) pins.set(part.edge, []);
  pins.get(part.edge)!.push(p);
  return p;
}

function subdivide(graph: StreetGraph, pins: Map<StreetEdge, Point3[]>): StreetGraph {
  const result = new StreetGraph(graph.directed, graph.modes);
  for (const edge of graph.edges) {
    const points = (pins.get(edge) || []).sort((a, b) => dist(edge.from, a) - dist(edge.from, b));
    let from = edge.from;
    for (const to of [...points, edge.to]) { result.link(from, to, edge.surface, edge.section, edge); from = to; }
  }
  return result;
}

// A private car is 2.40 by 1.16 model metres. The bay leaves clearance around the entire body.
export function prepareStreetParking(network: ParkingNetwork, { scale = 1, buildings = [], area = "", bounds, water, waterBands = [], accessSurface }: ParkingOptions = {}): void {
  if (network.parkingReady) return;
  network.parkingReady = true;
  network.parking ??= new Map();
  const lanes = runs(network.road.edges, ["lane", "road", "quay", "ring-road", "shared-street"], true);
  if (!lanes.length) return;
  const sidewalks = runs(network.walk.edges, ["sidewalk", "footpath", "pavement"], false);
  const occupied = parkingObstacles(), crossingBuffer = parkingObstacles(), spaces = parkingClearance();
  const length = (network.roman ? 3.22 : 2.48) * scale, width = 1.22 * scale;
  const pull = length * 1.13, pitch = pull * 2 + .05 * scale;
  for (const e of network.road.edges) occupied.add(corridor(e.from, e.to, .66 * scale));
  for (const e of network.track.edges) occupied.add(corridor(e.from, e.to, .68 * scale));
  for (const e of network.river.edges) occupied.add(corridor(e.from, e.to, .5 * scale));
  for (const e of network.walk.edges) {
    occupied.add(corridor(e.from, e.to, e.surface === "crossing" && !e.transfer ? .54 : .34));
    if (e.surface === "crossing" && !e.transfer) crossingBuffer.add(corridor(e.from, e.to, 2.2 * scale));
  }
  // Reserve each rail forecourt across its shelter half-width (2.86m station pavilion or 1.82m stop shelter in
  // furnishStop) plus flanking waiting-grid columns (0.88m pitch in street-waiting-space).
  for (const stop of network.stops?.rail ?? []) {
    if (!stop.forecourt) continue;
    const dx = stop.walk[0] - stop.ride[0], dz = stop.walk[2] - stop.ride[2], d = Math.hypot(dx, dz);
    if (!d) continue;
    const nx = dx / d, nz = dz / d, halfSpan = (stop.station ? 2.86 + 4 * .88 : 1.82 + .88) * scale;
    crossingBuffer.add(rectangle(stop.walk[0] + nx * 1.8 * scale, stop.walk[2] + nz * 1.8 * scale, nx, nz, 1.9 * scale, halfSpan));
  }
  for (const { x, z, shell } of buildings) if (shell)
    occupied.add(rectangle(x, z, 1, 0, shell.width / 2 + .08, shell.depth / 2 + .08));
  if (water && bounds) occupied.add(rectangle((water[0] + water[1]) / 2, (bounds[2] + bounds[3]) / 2, 1, 0,
    (water[1] - water[0]) / 2, (bounds[3] - bounds[2]) / 2));
  for (const { left, right, z, halfWidth } of waterBands)
    occupied.add(rectangle((left + right) / 2, z, 1, 0, (right - left) / 2, halfWidth));
  const footPins = new Map<StreetEdge, Point3[]>(), roadPins = new Map<StreetEdge, Point3[]>();
  function placeBays(bayLength: number, bayWidth: number, pull: number, pitch: number, prefix: string, kind: "car" | "bicycle", offStreet: boolean, skipEvery = 0): void {
    let placed = 0;
    for (const lane of lanes) for (const sidewalk of sidewalks) {
      if (sidewalk.axis !== lane.axis) continue;
      const side = Math.sign(sidewalk.c - lane.c), gap = Math.abs(sidewalk.c - lane.c);
      if ((lane.edge.surface !== "quay" && side !== lane.sign) || gap > 4.6 * scale) continue;
      const roadside = .66 * scale + bayWidth / 2 + .055, pavement = .34 + bayWidth / 2 + .055;
      if (!offStreet && gap < roadside + pavement) continue;
      const normal = offStreet
        ? sidewalk.c + side * (.34 + bayWidth / 2 + .14 * scale)
        : lane.c + side * (roadside + (gap - roadside - pavement) / 2);
      const endInset = offStreet ? 4.2 * scale : .3 * scale;
      const lo = Math.max(lane.lo, sidewalk.lo) + pull + endInset;
      const hi = Math.min(lane.hi, sidewalk.hi) - pull - endInset;
      const heading = Math.atan2(lane.uz * lane.sign, lane.ux * lane.sign);
      const point = (along: number, cross: number, y: number): Point3 => [along * lane.ux - cross * lane.uz, y, along * lane.uz + cross * lane.ux];
      for (let along = lo; along <= hi + epsilon;) {
        const center = point(along, normal, 0);
        const [body, turn] = clearanceArea(center, heading, bayLength, bayWidth, point(along + pull, lane.c, 0));
        const pad = offStreet
          ? rectangle(center[0], center[2], Math.cos(heading), Math.sin(heading), bayLength / 2 + .1 * scale, bayWidth / 2 + .08 * scale)
          : body;
        const [l, r, n, f] = pad.bounds;
        const fits = !bounds || l >= bounds[0] && r <= bounds[1] && n >= bounds[2] && f <= bounds[3];
        if (!fits || occupied.touches(pad) || (offStreet && crossingBuffer.touches(pad)) || !spaces.clear(body, turn)) { along += .42 * scale; continue; }
        placed++;
        if (skipEvery > 0 && placed % skipEvery === 0) { along += pitch; continue; }
        const enter = pin(lane, along - lane.sign * pull, roadPins);
        const leave = pin(lane, along + lane.sign * pull, roadPins);
        const foot = pin(sidewalk, along, footPins);
        center[1] = offStreet ? foot[1] : (enter[1] + leave[1]) / 2;
        const path = (end: Point3, dir: number): Point3[] => {
          const offset = (t: number, lateral: number, y: number) =>
            point(along + dir * lane.sign * pull * t, normal + (lane.c - normal) * lateral, y);
          const pts = offStreet
            ? [center, offset(.24, 0, center[1]), offset(.78, 1, end[1]), end]
            : [center, offset(.20, 0, center[1] + (end[1] - center[1]) * .20),
                offset(.80, 1, center[1] + (end[1] - center[1]) * .80), end];
          return dir < 0 ? pts.reverse() : pts;
        };
        const id = prefix + "/" + Math.round(center[0] * 1000) + "/" + Math.round(center[2] * 1000);
        network.parking.set(id, { id, area, ...(kind === "bicycle" ? { kind } : {}), at: center, heading, length: bayLength, width: bayWidth,
          foot, enter, leave, approach: path(enter, -1), departure: path(leave, 1) });
        spaces.reserve(body, turn);
        along += pitch;
      }
    }
  }
  function placeBikeRacks(): void {
    const bikeLength = 1.76 * scale, bikeWidth = .66 * scale, stallPitch = .82 * scale;
    const bikePull = bikeLength * .9, clearRadius = Math.hypot(bikeLength / 2, bikeWidth / 2) + .14 * scale;
    for (const lane of lanes) for (const sidewalk of sidewalks) {
      if (sidewalk.axis !== lane.axis) continue;
      const side = Math.sign(sidewalk.c - lane.c), gap = Math.abs(sidewalk.c - lane.c);
      if ((lane.edge.surface !== "quay" && side !== lane.sign) || gap > 4.6 * scale) continue;
      const normal = sidewalk.c + side * (.34 + bikeLength / 2 + .17 * scale);
      const heading = Math.atan2(-side * lane.ux, side * lane.uz);
      const lo = Math.max(lane.lo, sidewalk.lo) + bikePull + 2.4 * scale;
      const hi = Math.min(lane.hi, sidewalk.hi) - bikePull - 2.4 * scale;
      const point = (along: number, cross: number, y: number): Point3 => [along * lane.ux - cross * lane.uz, y, along * lane.uz + cross * lane.ux];
      // Account for roundRoadTurns' 0.38m corner trim so bicycles pull completely clear of adjacent rack stalls before turning.
      const clearCross = normal - side * (bikeLength / 2 + clearRadius + .38);
      const outCross = side > 0 ? Math.max(lane.c, clearCross) : Math.min(lane.c, clearCross);
      for (let along = lo; along <= hi + epsilon;) {
        let stalls: {
          stallAlong: number;
          center: Point3;
          body: ReturnType<typeof rectangle>;
          turnEnter: ReturnType<typeof rectangle>;
          turnLeave: ReturnType<typeof rectangle>;
        }[] = [];
        for (const target of [4, 3]) {
          const halfSpan = ((target - 1) * stallPitch) / 2;
          const rackCenterAlong = along + halfSpan;
          if (rackCenterAlong + halfSpan > hi + epsilon) continue;
          const rackCenter = point(rackCenterAlong, normal, 0);
          const pad = rectangle(
            rackCenter[0], rackCenter[2], Math.cos(heading), Math.sin(heading),
            bikeLength / 2 + .12 * scale, (target * stallPitch) / 2 + .16 * scale,
          );
          const [l, r, n, f] = pad.bounds;
          const fits = !bounds || l >= bounds[0] && r <= bounds[1] && n >= bounds[2] && f <= bounds[3];
          if (!fits || occupied.touches(pad) || crossingBuffer.touches(pad)) continue;
          const candidate: typeof stalls = [];
          let clear = true;
          for (let i = 0; i < target; i++) {
            const stallAlong = along + i * stallPitch;
            const center = point(stallAlong, normal, 0);
            const [body, turnEnter] = clearanceArea(center, heading, bikeLength, bikeWidth, point(stallAlong - lane.sign * bikePull, lane.c, 0));
            const [, turnLeave] = clearanceArea(center, heading, bikeLength, bikeWidth, point(stallAlong + lane.sign * bikePull, lane.c, 0));
            if (!spaces.clear(body, turnEnter) || !spaces.clear(body, turnLeave)) { clear = false; break; }
            candidate.push({ stallAlong, center, body, turnEnter, turnLeave });
          }
          if (clear) { stalls = candidate; break; }
        }
        if (!stalls.length) { along += .42 * scale; continue; }
        const mid = stalls[Math.floor(stalls.length / 2)]!.center;
        const rackId = "rack/" + Math.round(mid[0] * 1000) + "/" + Math.round(mid[2] * 1000);
        for (const { stallAlong, center, body, turnEnter, turnLeave } of stalls) {
          const enter = pin(lane, stallAlong - lane.sign * bikePull, roadPins);
          const leave = pin(lane, stallAlong + lane.sign * bikePull, roadPins);
          const foot = pin(sidewalk, stallAlong, footPins);
          center[1] = foot[1];
          const approach: Point3[] = [enter, point(stallAlong, outCross, (center[1] + enter[1]) / 2), center];
          const departure: Point3[] = [center, point(stallAlong, outCross, (center[1] + leave[1]) / 2), leave];
          const id = "bike/" + Math.round(center[0] * 1000) + "/" + Math.round(center[2] * 1000);
          network.parking.set(id, {
            id, area, kind: "bicycle", rack: rackId, at: center, heading, length: bikeLength, width: bikeWidth,
            foot, enter, leave, approach, departure,
          });
          spaces.reserve(body, turnEnter);
          spaces.reserve(body, turnLeave);
        }
        along += stalls.length * stallPitch + 8.5 * scale;
      }
    }
  }
  placeBays(length, width, pull, pitch, "bay", "car", false, network.roman ? 0 : 4);
  if (!network.roman) placeBikeRacks();
  if (!network.parking.size) return;
  network.walk = subdivide(network.walk, footPins);
  network.road = subdivide(network.road, roadPins);
  for (const slot of network.parking.values()) network.walk.link(slot.foot, slot.at, accessSurface ?? "parking-access",
    undefined, accessSurface && { transfer: "parking-access" });
  for (const port of network.ports.values()) port.parkingArea = area;
  network.parkingArea = area;
}

export function placeParking(slot: StreetParkingBay, scope: string, transform: Transform): StreetParkingBay {
  const at = transform(slot.at), { heading } = slot, dx = Math.cos(heading), dz = Math.sin(heading);
  const axis = transform([slot.at[0] + dx, slot.at[1], slot.at[2] + dz]);
  const cross = transform([slot.at[0] - dz, slot.at[1], slot.at[2] + dx]);
  return { ...slot, id: scope + "/" + slot.id, area: scope + "/" + slot.area,
    ...(slot.rack ? { rack: scope + "/" + slot.rack } : {}), at,
    heading: Math.atan2(axis[2] - at[2], axis[0] - at[0]), length: slot.length * dist(at, axis), width: slot.width * dist(at, cross),
    foot: transform(slot.foot), enter: transform(slot.enter), leave: transform(slot.leave),
    approach: slot.approach.map(transform), departure: slot.departure.map(transform) };
}
