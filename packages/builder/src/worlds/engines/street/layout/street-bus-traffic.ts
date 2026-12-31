// Traffic-aware surface bus and tram motion on the shared road-driver SIM_STEP grid:
// buses follow their real scheduled polyline path and stops, yield to cars and other buses,
// steer cleanly around parked vehicles blocking their lane, and register their exact swept
// (prev -> next) footprints so following and crossing cars keep clear on every 30 Hz frame.
import { ROAD_Y } from "./city-map-levels.ts";
import { metres, VEHICLE_SIZES } from "../../../shared/layout/index.ts";
import { standAtStop, stopAhead, noteStop, stopsAfterJump, stopWords, type DueStop } from "./street-bus-stops.ts";
import { SIM_STEP, type GridBody, type RoadDrivers } from "./street-car-following.ts";
import type { BusLine, LinePose } from "./street-bus-lines.ts";
import type { RoadRoom } from "./street-road-room.ts";
import type { RoadDriveSide } from "./street-route-loops.ts";
import { gapBetween, hitsBodies } from "./street-transit-bodies.ts";
import type { RoadTrafficPose } from "./street-traffic-types.ts";
export type { RoadTrafficPose } from "./street-traffic-types.ts";

interface PathPt { x: number; z: number; h: number; s: number }
interface TransitTrack {
  readonly id: string; readonly isTram: boolean; readonly long: number; readonly wide: number;
  path: PathPt[]; dist: number; swerve: number; speed: number;
  x: number; z: number; cos: number; sin: number; h: number;
  prevX: number; prevZ: number; prevCos: number; prevSin: number; prevH: number;
  /** Where the session has it, and the same place on its line as it is driven. */
  rawX: number; rawZ: number; line: BusLine | undefined; lineAt: number; goalAt: number;
  schedX: number; schedZ: number; schedH: number; schedTick: number; vx: number; vz: number;
  targetX: number; targetZ: number; targetH: number;
  seenAt: number; stepped: boolean; stops: DueStop[]; trail: readonly (readonly number[])[]; frac: number;
}
interface TransitState {
  tracks: Map<string, TransitTrack>;
  steppedTick: number | undefined;
  stamp: number;
}

const stateByDriver = new WeakMap<() => void, TransitState>();
/** A longer way than this along its line within one picture is a jump. */
const NEXT = 30;
const MAX_BUS_SWERVE_M = 4.6, MAX_TRAM_SHIFT_M = 1.48;
const BRAKE_MPS2 = 3.6, ACCEL_MPS2 = 2.4, GAP_M = 1.4, SIDE_M = .16, PASS_M = .34;
const wrapAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
// A symmetrical vehicle reversing 180 degrees at a terminus stays on its road/rail axis instead of swinging 90 degrees sideways.
const boxAlignedPrevH = (prevH: number, h: number): number => Math.abs(wrapAngle(h - prevH)) > 2.2 ? prevH + Math.PI : prevH;
const mixBoxHeading = (prevH: number, h: number, alpha: number): number => {
  let dh = wrapAngle(h - prevH);
  if (Math.abs(dh) > 2.2) dh -= Math.sign(dh) * Math.PI;
  return prevH + dh * alpha;
};

const transitBox = (p: RoadTrafficPose): { length: number; width: number } => {
  if (p.vehicleModel === "double-decker-bus") return VEHICLE_SIZES["double-decker-bus"];
  const key = (p.mode === "car" || p.mode === "drive" ? "sedan" : p.mode) as keyof typeof VEHICLE_SIZES;
  return VEHICLE_SIZES[key] ?? VEHICLE_SIZES.bus;
};

const sampleTrail = (trail: readonly (readonly number[])[], amount: number): [number, number, number] => {
  if (trail.length === 1) return [trail[0]![0]!, trail[0]![2]!, trail[0]![3] ?? 0];
  const off = Math.max(0, Math.min(1, amount)) * (trail.length - 1);
  const lo = Math.min(trail.length - 2, Math.floor(off)), f = off - lo;
  const a = trail[lo]!, b = trail[lo + 1]!, dh = wrapAngle((b[3] ?? 0) - (a[3] ?? 0));
  return [a[0]! + (b[0]! - a[0]!) * f, a[2]! + (b[2]! - a[2]!) * f, (a[3] ?? 0) + dh * f];
};

const appendPath = (path: PathPt[], x: number, z: number, h: number): void => {
  const last = path[path.length - 1];
  if (!last) { path.push({ x, z, h, s: 0 }); return; }
  const dx = x - last.x, dz = z - last.z, step = Math.hypot(dx, dz);
  if (step < .08) { last.h = h; return; }
  const segH = Math.atan2(dz, dx);
  // Reject tiny backward/jitter steps so the recorded path stays strictly monotone along the route.
  if (Math.cos(segH - h) < -.3 && step < 1.2) return;
  const ptH = step > .4 && Math.cos(segH - h) > .7 ? segH : h;
  path.push({ x, z, h: ptH, s: last.s + step });
};

/** How far its target lies beyond the noted path. */
const toGoal = (tr: TransitTrack, last: PathPt): number => tr.line && tr.goalAt > tr.lineAt && tr.goalAt - tr.lineAt < NEXT ? tr.goalAt - tr.lineAt : Math.hypot(tr.targetX - last.x, tr.targetZ - last.z);

const sampleTrack = (tr: TransitTrack, d: number): [number, number, number] => {
  const path = tr.path, first = path[0]!, last = path[path.length - 1]!;
  if (d <= first.s) return [first.x, first.z, first.h];
  if (d >= last.s) {
    const ext = toGoal(tr, last);
    if (ext < 1e-4) return [last.x, last.z, last.h];
    const f = Math.min(1, (d - last.s) / ext);
    if (tr.line && tr.goalAt > tr.lineAt && tr.goalAt - tr.lineAt < NEXT) { const [x, z, h] = tr.line.at(tr.lineAt + ext * f); return [x, z, h]; }
    return [last.x + (tr.targetX - last.x) * f, last.z + (tr.targetZ - last.z) * f, mixBoxHeading(last.h, tr.targetH, f)];
  }
  let lo = 0, hi = path.length - 2;
  while (lo < hi) { const mid = (lo + hi + 1) >>> 1; if (path[mid]!.s <= d) lo = mid; else hi = mid - 1; }
  const a = path[lo]!, b = path[lo + 1]!, f = (d - a.s) / Math.max(1e-6, b.s - a.s);
  return [a.x + (b.x - a.x) * f, a.z + (b.z - a.z) * f, mixBoxHeading(a.h, b.h, f)];
};

const poseOf = (pt: readonly [number, number, number], swerve: number, dSw = 0, way = 0): [number, number, number, number, number] => {
  const [bx, bz, bh] = pt, bc = Math.cos(bh), bs = Math.sin(bh);
  const h = bh + (Math.abs(dSw) > 1e-5 && way > 1e-4 ? Math.max(-.06, Math.min(.06, Math.atan2(dSw, Math.max(way, 1.2)))) : 0);
  return [bx - bs * swerve, bz + bc * swerve, Math.cos(h), Math.sin(h), h];
};

/** Manages surface bus and tram motion synchronized to `drivers`'s `SIM_STEP` grid and interpolation alpha. */
export interface RoadTransitController {
  bodies(): readonly { readonly x: number; readonly z: number; readonly long: number; readonly wide: number }[];
  step(roadTick: number, fresh: boolean, includeMoving: boolean, drivers: RoadDrivers): void;
  apply<T extends RoadTrafficPose>(base: readonly T[], drivers: RoadDrivers): readonly (T | RoadTrafficPose)[];
}

export function prepareRoadTransit(
  base: readonly RoadTrafficPose[],
  drivers: RoadDrivers,
  driveSide: RoadDriveSide,
  renderTick: number,
  sessionTick: number,
  pace: number,
  tickSeconds: number,
  scale: number,
  reset: boolean,
  roomAt?: RoadRoom,
  lines?: ReadonlyMap<string, BusLine>,
): RoadTransitController {
  const key = drivers.clear, dm = metres(1) * scale, side = driveSide === "left" ? -1 : 1;
  let state = stateByDriver.get(key);
  if (!state || reset) { state = { tracks: new Map(), steppedTick: undefined, stamp: 0 }; stateByDriver.set(key, state); }
  const stamp = ++state.stamp;
  const targetTick = renderTick <= 0 ? 0 : Math.ceil(renderTick / SIM_STEP - 1e-9) * SIM_STEP;
  const dtRoad = Math.max(0, targetTick - renderTick), dtSession = dtRoad / Math.max(1e-6, pace);
  const frac = sessionTick - Math.floor(sessionTick);

  const surface: { pose: RoadTrafficPose; id: string; isTram: boolean; x: number; z: number; h: number }[] = [];
  for (let i = 0; i < base.length; i++) {
    const p = base[i]!;
    if (p.parked || p.offstage || (p as { underground?: boolean }).underground || !p.at || p.at.length < 3) continue;
    if (Math.abs((p.at[1] ?? ROAD_Y) - ROAD_Y) > .48) continue;
    if (p.mode !== "bus" && p.mode !== "tram") continue;
    surface.push({ pose: p, id: p.id ?? `transit/${i}`, isTram: p.mode === "tram", x: p.at[0]!, z: p.at[2]!, h: p.heading ?? p.at[3] ?? 0 });
  }
  surface.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  for (const item of surface) {
    const { pose, id, isTram, x, z, h } = item;
    const trail = (pose as { trail?: readonly (readonly number[])[] }).trail;
    let tx = x, tz = z, th = h;
    let prevTrack = state.tracks.get(id);
    if (prevTrack && Math.hypot(x - prevTrack.rawX, z - prevTrack.rawZ) > 25) { state.tracks.delete(id); prevTrack = undefined; }
    let vx = 0, vz = 0;
    if (prevTrack) {
      const dt = renderTick - prevTrack.schedTick;
      if (dt > 1e-5 && dt < 3) { vx = (x - prevTrack.rawX) / dt; vz = (z - prevTrack.rawZ) / dt; }
      else if (Math.abs(dt) <= 1e-5) { vx = prevTrack.vx; vz = prevTrack.vz; }
    }
    if (trail && trail.length >= 2 && frac > 1e-5 && dtSession > 0) {
      const atNow = sampleTrail(trail, frac);
      if (Math.hypot(atNow[0] - x, atNow[1] - z) < .35) {
        const fNext = frac + dtSession;
        if (fNext <= 1) {
          const fut = sampleTrail(trail, fNext);
          tx = fut[0]; tz = fut[1]; th = fut[2];
        } else {
          const end = sampleTrail(trail, 1), pre = sampleTrail(trail, Math.max(0, 1 - Math.min(.15, dtSession)));
          const segD = Math.hypot(end[0] - pre[0], end[1] - pre[1]), over = Math.min(2.5, (fNext - 1) / Math.max(1e-4, Math.min(.15, dtSession)) * segD);
          const dir = segD > .05 ? Math.atan2(end[1] - pre[1], end[0] - pre[0]) : end[2];
          tx = end[0] + Math.cos(dir) * over; tz = end[1] + Math.sin(dir) * over; th = end[2];
        }
      }
    } else if (dtRoad > 0 && (vx || vz)) {
      const step = Math.hypot(vx * dtRoad, vz * dtRoad), cap = Math.min(step, 3.5);
      if (step > 1e-4) { tx = x + vx * dtRoad * (cap / step); tz = z + vz * dtRoad * (cap / step); }
    }
    const line = isTram ? undefined : lines?.get(String(pose.service)), lineAt = line?.find(x, z, h, prevTrack?.lineAt) ?? 0, goalAt = line?.find(tx, tz, th, lineAt) ?? 0;
    const here: LinePose = line?.at(lineAt) ?? [x, z, h], [targetX, targetZ, targetH] = line?.at(goalAt) ?? [tx, tz, th];
    if (!prevTrack) {
      const box = transitBox(pose), [X, Z, H] = here, c = Math.cos(H), s = Math.sin(H);
      prevTrack = {
        id, isTram, long: box.length * dm / 2, wide: box.width * dm / 2,
        path: [{ x: X, z: Z, h: H, s: 0 }], dist: 0, swerve: 0, speed: Math.hypot(vx, vz),
        x: X, z: Z, cos: c, sin: s, h: H, prevX: X, prevZ: Z, prevCos: c, prevSin: s, prevH: H,
        rawX: x, rawZ: z, line, lineAt, goalAt, schedX: X, schedZ: Z, schedH: H, schedTick: renderTick, vx, vz, targetX, targetZ, targetH,
        seenAt: stamp, stepped: false, stops: [], trail: [], frac,
      };
      state.tracks.set(id, prevTrack);
    } else {
      // Its way since the last picture, round every corner between.
      if (line && lineAt - prevTrack.lineAt < NEXT) for (let d = prevTrack.lineAt + 1; d < lineAt; d++) appendPath(prevTrack.path, ...line.at(d));
      appendPath(prevTrack.path, ...here);
      Object.assign(prevTrack, { rawX: x, rawZ: z, line, lineAt, goalAt, schedX: here[0], schedZ: here[1], schedH: here[2], schedTick: renderTick, vx, vz, targetX, targetZ, targetH, seenAt: stamp });
    }
    prevTrack.trail = trail ?? []; prevTrack.frac = frac;
    noteStop(prevTrack.stops, pose as { stop?: unknown; stopName?: unknown }, prevTrack.path[prevTrack.path.length - 1]!.s, renderTick);
  }
  for (const [id, tr] of state.tracks) if (tr.seenAt !== stamp) state.tracks.delete(id);

  const active = surface.map((s) => state!.tracks.get(s.id)!);
  const separateInitial = (tr: TransitTrack, near: (x: number, z: number) => readonly GridBody[], atRoad: number): void => {
    const pad = .14 * dm, bodies = near(tr.x, tr.z);
    if (!hitsBodies(bodies, atRoad, tr.x, tr.z, tr.cos, tr.sin, tr.long, tr.wide, pad)) return;
    // First try lateral clearance (into road center for buses, onto drive-side rail for opposite-direction trams).
    const maxLat = (tr.isTram || tr.line ? MAX_TRAM_SHIFT_M : MAX_BUS_SWERVE_M) * dm;
    const latStep = .35 * dm;
    const room = tr.isTram ? undefined : roomAt?.(tr.x, tr.z, tr.h, tr.long, tr.wide), left = room?.[2] ?? -Infinity, right = room?.[3] ?? Infinity;
    const besides = (low: number, high: number): boolean => {
      for (let m = latStep; m <= maxLat + 1e-6; m += latStep) for (const sw of [-side * m, side * m]) if (sw >= low && sw <= high) {
        const p = poseOf([tr.x, tr.z, tr.h], sw);
        if (hitsBodies(bodies, atRoad, p[0], p[1], p[2], p[3], tr.long, tr.wide, pad)) continue;
        tr.swerve = sw; tr.x = p[0]; tr.z = p[1]; tr.prevX = p[0]; tr.prevZ = p[1]; return true;
      }
      return false;
    };
    const hasIncident = bodies.some((o) => !o.hidden && o.incident && hitsBodies([o], atRoad, tr.x, tr.z, tr.cos, tr.sin, tr.long, tr.wide, pad));
    // At its stop it does not step aside: it queues until the place is free. Behind a crash it waits as well.
    if (!hasIncident && !(tr.line && tr.stops[0]?.open) && besides(left, right)) return;
    // Otherwise hold back the way it came, so that trailing buses and trams queue behind leaders or junctions.
    const way: LinePose[] = [[tr.x, tr.z, tr.h]];
    const waits = (next: LinePose): boolean => {
      way.unshift(next);
      const [x, z, h] = next, c = Math.cos(h), sn = Math.sin(h);
      if (Math.hypot(x - tr.x, z - tr.z) < .5 * dm || hitsBodies(near(x, z), atRoad, x, z, c, sn, tr.long, tr.wide, pad)) return false;
      const path: PathPt[] = [];
      for (const pt of way) appendPath(path, ...pt);
      const back = path[path.length - 1]!.s;
      tr.x = tr.prevX = x; tr.z = tr.prevZ = z; tr.h = tr.prevH = h; tr.cos = tr.prevCos = c; tr.sin = tr.prevSin = sn;
      tr.path = path.concat(tr.path.slice(1).map((pt) => ({ ...pt, s: pt.s + back })));
      for (const due of tr.stops) due.at += back;
      tr.dist = 0; return true;
    };
    if (tr.line) { for (let back = 1; back <= 400; back++) if (waits(tr.line.at(tr.lineAt - back * dm))) return; return; }
    if (tr.trail.length > 1) for (let f = tr.frac - .02; f > 0; f -= .02) if (waits(sampleTrail(tr.trail, f))) return;
    for (let back = 1; back <= 400; back++) if (waits([way[0]![0] - Math.cos(way[0]![2]) * dm, way[0]![1] - Math.sin(way[0]![2]) * dm, way[0]![2]])) return;
  };

  return {
    bodies: () => active,
    step(roadTick, fresh, includeMoving, driversArg) {
      const st = state!;
      if (fresh) {
        if (!includeMoving) {
          for (const tr of active) tr.stepped = false;
          st.steppedTick = roadTick;
          return;
        }
        for (const tr of active) {
          if (!tr.stepped) {
            const c = Math.cos(tr.schedH), s = Math.sin(tr.schedH);
            tr.x = tr.schedX; tr.z = tr.schedZ; tr.h = tr.schedH; tr.cos = c; tr.sin = s;
            tr.swerve = 0; tr.speed = 0; tr.dist = 0; tr.path = [{ x: tr.schedX, z: tr.schedZ, h: tr.schedH, s: 0 }];
            tr.stops = stopsAfterJump(tr.stops);
            // It starts on its timetable: a car in the way is moved by the warm-up, not the bus.
            separateInitial(tr, (x, z) => (driversArg.near?.(x, z, tr.long + 14) ?? []).filter((o) => o.turn < 0), roadTick);
            tr.prevX = tr.x; tr.prevZ = tr.z; tr.prevCos = tr.cos; tr.prevSin = tr.sin; tr.prevH = tr.h;
            tr.stepped = true;
          } else {
            const near = (driversArg.near?.(tr.x, tr.z, tr.long + 14) ?? []).filter((o) => o.turn < 0 && o.incident);
            if (near.length && hitsBodies(near, roadTick, tr.x, tr.z, tr.cos, tr.sin, tr.long, tr.wide, .14 * dm)) separateInitial(tr, (x, z) => (driversArg.near?.(x, z, tr.long + 14) ?? []).filter((o) => o.turn < 0 && o.incident), roadTick);
          }
          driversArg.block(tr.x, tr.z, tr.h, tr.long * 2, tr.wide * 2, false, false, 0);
        }
        st.steppedTick = roadTick;
        return;
      }
      const prevT = st.steppedTick ?? (roadTick - SIM_STEP), dt = Math.max(1e-4, roadTick - prevT);
      const perTick = dm * tickSeconds * tickSeconds, brake = BRAKE_MPS2 * perTick, accel = ACCEL_MPS2 * perTick;
      const gapLeft = GAP_M * dm, sidePad = SIDE_M * dm, passPad = PASS_M * dm, satPad = .14 * dm, movePad = .24 * dm, passSlack = .04 * dm;
      const maxSpd = Math.max(14 * dm * tickSeconds, 2.2 * dm * Math.max(1, tickSeconds));

      for (let idx = 0; idx < active.length; idx++) {
        const tr = active[idx]!;
        const maxLat = Math.max(.18 * dm, Math.min(2 * dm * tickSeconds, .8 * dm * tickSeconds + .3 * tr.speed) * dt);
        if (!tr.stepped) {
          separateInitial(tr, (x, z) => [...driversArg.near?.(x, z, tr.long + 14) ?? []], roadTick);
          tr.stepped = true;
        }
        const lastPt = tr.path[tr.path.length - 1]!;
        const endS = lastPt.s + toGoal(tr, lastPt);
        tr.prevX = tr.x; tr.prevZ = tr.z; tr.prevCos = tr.cos; tr.prevSin = tr.sin; tr.prevH = tr.h;

        // Collect all nearby bodies from drivers (parked, already-stepped transit, and cars at prevRoad)
        // plus any not-yet-stepped transit vehicles at their prev pose.
        const gridNear = driversArg.near?.(tr.x + tr.cos * 2, tr.z + tr.sin * 2, tr.long + 16) ?? [];
        const bodies: GridBody[] = [];
        for (let i = 0; i < gridNear.length; i++) bodies.push(gridNear[i]!);
        for (let j = idx + 1; j < active.length; j++) {
          const o = active[j]!;
          if (Math.abs(o.x - tr.x) > tr.long + o.long + 12 || Math.abs(o.z - tr.z) > tr.long + o.long + 12) continue;
          bodies.push({ x: o.x, z: o.z, prevX: o.x, prevZ: o.z, cos: o.cos, sin: o.sin, prevCos: o.cos, prevSin: o.sin, long: o.long, wide: o.wide, speed: o.speed, hidden: false, turn: -2, passable: false, at: prevT });
        }

        const basePt = sampleTrack(tr, tr.dist), [bx, bz, bh] = basePt, bc = Math.cos(bh), bs = Math.sin(bh);
        const maxSw = (tr.isTram ? MAX_TRAM_SHIFT_M : MAX_BUS_SWERVE_M) * dm;
        const free = tr.isTram ? undefined : roomAt?.(bx, bz, bh, tr.long, tr.wide);
        // As for the cars: 0 its own half of the street, 2 the whole street to pass a parked vehicle. Never more: it waits.
        let wantSw = 0, shiftL = 0, shiftR = 0, passing = 0;
        const within = (sw: number): number => Math.max(-maxSw, free?.[passing] ?? -Infinity, Math.min(maxSw, free?.[passing + 1] ?? Infinity, sw));
        for (let i = 0; i < bodies.length; i++) {
          const o = bodies[i]!;
          if (o.hidden) continue;
          const dx = o.x - bx, dz = o.z - bz, along = dx * bc + dz * bs, across = -dx * bs + dz * bc;
          const facing = bc * o.cos + bs * o.sin, absF = Math.abs(facing), sinF = Math.sqrt(Math.max(0, 1 - facing * facing));
          const oHalfL = o.long * absF + o.wide * sinF, oHalfW = o.long * sinF + o.wide * absF;
          const parked = free && o.turn === -1 && !o.speed, clear = tr.wide + oHalfW + (parked ? .2 * dm : passPad);
          if (!tr.isTram && o.turn === -1 && o.passable && along > -(tr.long + oHalfL + 1.5 * dm) && along < tr.long + oHalfL + 28 * dm && Math.abs(across) < clear) {
            // Parked vehicle in bus lane: steer toward the road-center side (-side) when centered so buses stay on carriageway.
            const fitsL = !free || across - clear + passSlack >= free[2], fitsR = !free || across + clear - passSlack <= free[3];
            passing = 2;
            const goLeft = fitsL !== fitsR ? fitsL : Math.abs(across) < .35 * dm ? side > 0 : across >= 0;
            if (goLeft) shiftL = Math.min(shiftL, across - clear);
            else shiftR = Math.max(shiftR, across + clear);
          } else if (!o.incident && facing < -.7 && along > -(tr.long + oHalfL + 1 * dm) && along < tr.long + oHalfL + 26 * dm && Math.abs(across) < clear) {
            const share = Math.min(maxSw, (clear - Math.abs(across)) * (tr.isTram ? .55 : .7));
            if (side > 0) shiftR = Math.max(shiftR, share);
            else shiftL = Math.min(shiftL, -share);
          }
        }
        if (shiftL < 0 && shiftR === 0) wantSw = within(shiftL);
        else if (shiftR > 0 && shiftL === 0) wantSw = within(shiftR);
        else if (shiftL < 0 && shiftR > 0) wantSw = within(Math.abs(shiftL) <= shiftR ? shiftL : shiftR);
        let nextSw = tr.swerve + Math.max(-maxLat, Math.min(maxLat, wantSw - tr.swerve));

        const remain = Math.max(0, endS - tr.dist);
        const schedSpd = Math.hypot(tr.vx, tr.vz);
        const catchSpd = Math.min(maxSpd, Math.max(schedSpd * 1.35, remain > 2 * dm ? 11 * dm * tickSeconds : remain / dt));
        let speed = Math.min(catchSpd, Math.max(tr.speed + accel * dt, remain / dt > 0 ? Math.min(remain / dt, 4 * dm * tickSeconds) : 0));
        const toStop = stopAhead(tr.stops, tr.dist);
        let most = Math.min(remain, toStop);
        if (toStop < remain) speed = Math.min(speed, Math.sqrt(2 * brake * toStop));
        const sx = bx - bs * nextSw, sz = bz + bc * nextSw;
        for (let i = 0; i < bodies.length; i++) {
          const o = bodies[i]!;
          if (o.hidden) continue;
          const gap = gapBetween(sx, sz, bc, bs, tr.long, tr.wide, o, sidePad);
          if (gap > 20) continue;
          const facing = bc * o.cos + bs * o.sin;
          if (facing < -.7) {
            const dx = o.x - sx, dz = o.z - sz, absF = -facing, sinF = Math.sqrt(Math.max(0, 1 - absF * absF));
            if (Math.abs(-dx * bs + dz * bc) > tr.wide + o.long * sinF + o.wide * absF + sidePad) continue;
          } else if (facing < .7) {
            const oGap = gapBetween(o.x, o.z, o.cos, o.sin, o.long, o.wide, { ...o, x: sx, z: sz, cos: bc, sin: bs, long: tr.long, wide: tr.wide }, sidePad);
            // Only yield at crossings if the other vehicle is already closer to or inside the conflict box.
            if (!o.incident && oGap < 20 && gap < oGap - .5 * dm && oGap > 2 * dm) continue;
          }
          const room = Math.max(0, gap - gapLeft), theirs = Math.max(0, o.speed * facing);
          speed = Math.min(speed, Math.sqrt(theirs * theirs + 2 * brake * room));
          most = Math.min(most, Math.max(0, gap - gapLeft / 2));
        }

        let way = Math.max(0, Math.min(most, speed * dt));
        const tryPose = (w: number, sw: number): [number, number, number, number, number] | null => {
          const p = w === 0 && sw === tr.swerve
            ? [tr.x, tr.z, tr.cos, tr.sin, tr.h] as [number, number, number, number, number]
            : poseOf(sampleTrack(tr, tr.dist + w), sw, sw - tr.swerve, w);
          const sweep = w > 0 || sw !== tr.swerve;
          return hitsBodies(bodies, roadTick, p[0], p[1], p[2], p[3], tr.long, tr.wide, satPad, sweep ? tr.x : undefined, tr.z, tr.cos, tr.sin, movePad) ? null : p;
        };

        let chosen = tryPose(way, nextSw);
        if (!chosen && nextSw !== tr.swerve) { const k = tryPose(way, tr.swerve); if (k) { chosen = k; nextSw = tr.swerve; } }
        if (!chosen && !tr.isTram && way > 0 && !bodies.some((o) => !o.hidden && o.incident && gapBetween(tr.x, tr.z, tr.cos, tr.sin, tr.long, tr.wide, o, sidePad) < 12 * dm)) {
          for (const dSw of [-side * maxLat, side * maxLat, -side * .6 * dm, side * .6 * dm]) {
            const sw = within(tr.swerve + dSw);
            const k = tryPose(way, sw); if (k) { chosen = k; nextSw = sw; break; }
          }
        }
        if (!chosen && way > 0) {
          let lo = 0, hi = way, best: [number, number, number, number, number] | null = null, bestW = 0;
          for (let it = 0; it < 5; it++) {
            const mid = (lo + hi) * .5, p = tryPose(mid, nextSw) ?? (nextSw !== tr.swerve ? tryPose(mid, tr.swerve) : null);
            if (p) { best = p; bestW = mid; lo = mid; } else hi = mid;
          }
          if (best) { chosen = best; way = bestW; }
          else { way = 0; chosen = tryPose(0, nextSw) ?? (nextSw = tr.swerve, tryPose(0, tr.swerve)); }
        }
        if (!chosen) { chosen = [tr.x, tr.z, tr.cos, tr.sin, tr.h]; nextSw = tr.swerve; way = 0; }

        standAtStop(tr.stops, tr.dist + way, way < .01, dt, 2 * dm);
        tr.dist += way; tr.swerve = nextSw; tr.speed = way / dt;
        tr.x = chosen[0]; tr.z = chosen[1]; tr.cos = chosen[2]; tr.sin = chosen[3]; tr.h = chosen[4];
        // Trim stale breadcrumbs well behind the vehicle to keep memory bounded.
        if (tr.path.length > 48 && tr.path[16]!.s < tr.dist - 25) tr.path = tr.path.slice(12);
        driversArg.block(tr.x, tr.z, tr.h, tr.long * 2, tr.wide * 2, false, false, tr.speed, [tr.prevX, tr.prevZ, boxAlignedPrevH(tr.prevH, tr.h)]);
      }
      st.steppedTick = roadTick;
    },
    apply(basePoses, driversArg) {
      const alpha = driversArg.interpAlpha?.() ?? 1;
      const byId = state!.tracks;
      if (!byId.size) return basePoses;
      return basePoses.map((p, i) => {
        if (p.parked || p.offstage || (p as { underground?: boolean }).underground || (p.mode !== "bus" && p.mode !== "tram")) return p;
        const tr = byId.get(p.id ?? `transit/${i}`);
        if (!tr || !p.at) return p;
        const ix = tr.prevX + (tr.x - tr.prevX) * alpha, iz = tr.prevZ + (tr.z - tr.prevZ) * alpha;
        const ih = mixBoxHeading(tr.prevH, tr.h, alpha);
        const stopped = tr.speed < .05 * dm * tickSeconds && Math.hypot(tr.x - tr.prevX, tr.z - tr.prevZ) < .02;
        return { ...p, at: [ix, p.at[1] ?? ROAD_Y, iz], heading: ih, waiting: stopped, moving: !stopped, ...stopWords(tr.stops) };
      });
    },
  };
}
