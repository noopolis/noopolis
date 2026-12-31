// How the cars in view drive to their places on a fixed road-tick grid (SIM_STEP), with linear interpolation between
// steps so continuous playback and post-jump warm-up share identical physics at every frame rate and playback speed.
import { besideLane, boxOverlap, gapTo, hashId, isCyclist, poseAt, roomToBend, standing, type Claim, type GridBody } from "./street-box-overlap.ts";
import type { Drive, DrivenCar, RoadDrivers, RoadSpot, RouteHop } from "./street-drive.ts";
import { betweenSteps } from "./street-road-curves.ts";
export type { Drive, DrivenCar, GridBody, RoadDrivers, RoadSpot, RouteHop };
interface Body extends GridBody {
  x: number; z: number; prevX: number; prevZ: number; cos: number; sin: number; prevCos: number; prevSin: number;
  long: number; wide: number; speed: number; hidden: boolean; turn: number; passable: boolean; incident?: boolean; delayed?: boolean; mark: number; at: number;
  cellMinX: number; cellMaxX: number; cellMinZ: number; cellMaxZ: number;
}
interface Seen extends DrivenCar, Body {
  place: number; stuck: number; avoid: number; routeIdx: number; prevRouteIdx: number;
  prevDist: number; prevTravel: number; prevSwerve: number; prevHidden: boolean;
}

/** A step of the clock longer than this (ticks) is a jump to another moment. */
export const JUMP = 3;
/** Fixed physics step in road ticks so playback and post-jump warm-up integrate identically. */
export const SIM_STEP = .5;
const CELL = 9, CATCH_UP = 1.32, FOLLOW = .85, SWEEP = [.2, .4, .5, .6, .8] as const;
const BRAKE_MPS2 = 3.4, PULL_AWAY_MPS2 = 2.4, GAP_M = 1.4, SIDE_M = .16, PASS_M = .32, PARKED_M = .1, BIKE_M = .4, MAX_SWERVE_M = 4.8, GIVE_WAY_M = 5.5, LOCKED = 5;
/** Where a car may join a street, metres on and metres aside: at the junction first, the rest once it has waited. */
const HOPS: readonly (readonly [ahead: number, swerve: number])[] = [[0, 0], [1, 0], [1.5, 0], [2, 0], [2.5, 0], [0, -1.2], [0, 1.2], [0, -2.4], [0, 2.4]];

export function roadDrivers(): RoadDrivers {
  const seen = new Map<string, Seen>();
  let road: number | undefined, lastRender: number | undefined, closed: number | undefined, prevRoad = 0, alpha = 1, stepping = true, warming = false;
  let cov: [number, number, number, number] | undefined, hasDynBlock = false, hasStatBlock = false, hasIncident = false, stamp = 0;
  const grid = new Map<number, Body[]>(), claims = new Map<string, Claim>();
  const cell = (v: number): number => Math.floor(v / CELL), key = (x: number, z: number): number => x * 0x100000 + z;

  const addToGrid = (b: Body): void => {
    const r = b.long + b.wide;
    const x0 = cell(Math.min(b.x, b.prevX) - r), x1 = cell(Math.max(b.x, b.prevX) + r);
    const z0 = cell(Math.min(b.z, b.prevZ) - r), z1 = cell(Math.max(b.z, b.prevZ) + r);
    b.cellMinX = x0; b.cellMaxX = x1; b.cellMinZ = z0; b.cellMaxZ = z1;
    for (let ix = x0; ix <= x1; ix++) for (let iz = z0; iz <= z1; iz++) { const k = key(ix, iz), l = grid.get(k); if (l) l.push(b); else grid.set(k, [b]); }
  };
  const removeFromGrid = (b: Body): void => {
    for (let ix = b.cellMinX; ix <= b.cellMaxX; ix++) for (let iz = b.cellMinZ; iz <= b.cellMaxZ; iz++) {
      const k = key(ix, iz), l = grid.get(k); if (!l) continue;
      const idx = l.indexOf(b); if (idx >= 0) { l[idx] = l[l.length - 1]!; l.pop(); if (!l.length) grid.delete(k); }
    }
    b.cellMinX = 1; b.cellMaxX = 0; b.cellMinZ = 1; b.cellMaxZ = 0;
  };
  const moveInGrid = (b: Body): void => {
    const r = b.long + b.wide;
    if (cell(Math.min(b.x, b.prevX) - r) === b.cellMinX && cell(Math.max(b.x, b.prevX) + r) === b.cellMaxX
      && cell(Math.min(b.z, b.prevZ) - r) === b.cellMinZ && cell(Math.max(b.z, b.prevZ) + r) === b.cellMaxZ) return;
    removeFromGrid(b); addToGrid(b);
  };
  const found: Body[] = [], nearbyBuf: Body[] = [], queryBuf: Body[] = [];
  const nearInto = (out: Body[], x: number, z: number, reach: number): Body[] => {
    out.length = 0; const tag = ++stamp, x0 = cell(x - reach), x1 = cell(x + reach), z0 = cell(z - reach), z1 = cell(z + reach);
    for (let ix = x0; ix <= x1; ix++) for (let iz = z0; iz <= z1; iz++) {
      const l = grid.get(key(ix, iz)); if (!l) continue;
      for (let n = 0; n < l.length; n++) { const b = l[n]!; if (b.mark !== tag) { b.mark = tag; out.push(b); } }
    }
    return out;
  };

  let bikePad = 0; // How much closer than usual a car may come to cyclists while it makes way for them, -Infinity: not looked at.
  const hitsAny = (self: Body | null, x: number, z: number, c: number, s: number, long: number, wide: number, pad: number, sx?: number, sz?: number, sc?: number, ss?: number, movePad = pad, carsOnlySweep = false): boolean => {
    const all = pad, allMove = movePad;
    const list = nearInto(found, sx !== undefined ? (x + sx) * .5 : x, sz !== undefined ? (z + sz) * .5 : z, long + wide + Math.max(pad, movePad) + (sx !== undefined ? 2.5 : 1));
    for (let i = 0; i < list.length; i++) {
      const o = list[i]!;
      if (o === self || o.hidden) continue;
      const share = standing(o) ? .25 : 1, closer = isCyclist(o) ? bikePad : 0;
      pad = all * share + closer; movePad = closer ? pad : allMove * share;
      const dynMoved = o.turn === -2 && o.at === road && (o.prevX !== o.x || o.prevZ !== o.z);
      const isMoved = (o.turn >= 0 && o.at === road) || dynMoved;
      const hit = boxOverlap(x, z, c, s, long, wide, o.x, o.z, o.cos, o.sin, o.long, o.wide, pad);
      const rearEsc = self && o.incident && (o.x - self.x) * self.cos + (o.z - self.z) * self.sin < 0 && hit < boxOverlap(self.x, self.z, self.cos, self.sin, self.long, self.wide, o.x, o.z, o.cos, o.sin, o.long, o.wide, pad) - 1e-4;
      if (rearEsc) continue;
      if (hit > 0) return true;
      if (sx === undefined && dynMoved && boxOverlap(x, z, c, s, long, wide, o.prevX, o.prevZ, o.prevCos, o.prevSin, o.long, o.wide, pad) > 0) return true;
      if ((sx !== undefined || dynMoved) && (!carsOnlySweep || o.turn >= 0 || !o.passable)) {
        const sp = isMoved || closer ? movePad : Math.max(pad, movePad * .65);
        const ax0 = sx ?? x, az0 = sz ?? z, ac0 = sc ?? c, as0 = ss ?? s;
        for (let k = 0; k < SWEEP.length; k++) {
          const f = SWEEP[k]!, ax = ax0 + (x - ax0) * f, az = az0 + (z - az0) * f, ac = ac0 + (c - ac0) * f, as = as0 + (s - as0) * f, n = Math.hypot(ac, as) || 1;
          const ox = isMoved ? o.prevX + (o.x - o.prevX) * f : o.x, oz = isMoved ? o.prevZ + (o.z - o.prevZ) * f : o.z;
          const oc = isMoved ? o.prevCos + (o.cos - o.prevCos) * f : o.cos, os = isMoved ? o.prevSin + (o.sin - o.prevSin) * f : o.sin, on = Math.hypot(oc, os) || 1;
          if (boxOverlap(ax, az, ac / n, as / n, long, wide, ox, oz, oc / on, os / on, o.long, o.wide, sp) > 0) return true;
        }
      }
    }
    return false;
  };

  const clearBlocked = (keepStatic: boolean): void => {
    if (!hasDynBlock && (keepStatic || !hasStatBlock)) return;
    const minTurn = keepStatic ? -1 : 0;
    for (const [k, l] of grid) {
      let w = 0;
      for (let i = 0; i < l.length; i++) if (l[i]!.turn >= minTurn) l[w++] = l[i]!;
      if (w) l.length = w; else grid.delete(k);
    }
    hasDynBlock = false; hasIncident = false; if (!keepStatic) hasStatBlock = false;
  };

  const interpPose: DrivenCar = { dist: 0, travel: 0, speed: 0, accel: 0, swerve: 0, x: 0, z: 0, heading: 0, hidden: false };
  const readCar = (car: Seen, length: number, open: boolean, at: (dist: number) => RoadSpot): DrivenCar => {
    if (car.hidden || (car.prevHidden && !warming && alpha < 1 - 1e-6)) { interpPose.hidden = true; interpPose.dist = car.dist; return interpPose; }
    const hopped = car.prevRouteIdx !== car.routeIdx;
    let dd = hopped ? car.travel - car.prevTravel : car.dist - car.prevDist;
    if (!hopped && dd < -length * .5) dd += length;
    if (alpha >= 1 - 1e-6 || (!hopped && Math.abs(dd) < 1e-6 && Math.abs(car.swerve - car.prevSwerve) < 1e-6)) return car;
    if (!hopped && open && car.dist < car.prevDist) {
      const d = alpha < .5 ? car.prevDist : car.dist, sw = alpha < .5 ? car.prevSwerve : car.swerve, [ix, iz, , , ih] = poseAt(at(d), sw);
      return Object.assign(interpPose, { dist: d, travel: car.prevTravel + (car.travel - car.prevTravel) * alpha, speed: car.speed, accel: car.accel, swerve: sw, x: ix, z: iz, heading: ih, hidden: false });
    }
    const stepDist = dd * alpha, d = hopped ? car.dist : (car.prevDist + stepDist) % length, sw = car.prevSwerve + (car.swerve - car.prevSwerve) * alpha;
    const [ix, iz, ih] = Math.hypot(car.x - car.prevX, car.z - car.prevZ) < 6
      ? betweenSteps(car, alpha)
      : (([x, z, , , h]) => [x, z, h] as const)(poseAt(at(d), sw));
    return Object.assign(interpPose, { dist: d, travel: car.prevTravel + stepDist, speed: car.speed, accel: car.accel, swerve: sw, x: ix, z: iz, heading: ih, hidden: false });
  };

  return {
    atTick: () => road, renderAt: () => lastRender, interpAlpha: () => alpha, bounds: () => cov, closedAt: () => closed,
    cover(b) { cov = [b[0], b[1], b[2], b[3]]; },
    begin(now, keepStatic = false, warmup = false) {
      stepping = true; alpha = 1; warming = warmup; clearBlocked(keepStatic);
      if (now === road) return;
      const before = road; prevRoad = before ?? now; road = now;
      for (const [id, car] of seen) {
        if (before !== undefined && now - car.at > JUMP) { if (car.cellMinX <= car.cellMaxX) removeFromGrid(car); seen.delete(id); }
        else if (before !== undefined && car.at !== before && car.cellMinX <= car.cellMaxX) removeFromGrid(car);
      }
    },
    interp(now) { stepping = false; lastRender = now; const span = road !== undefined ? road - prevRoad : 0; alpha = span > 1e-9 ? Math.max(0, Math.min(1, (now - prevRoad) / span)) : 1; },
    clear() { seen.clear(); claims.clear(); grid.clear(); cov = undefined; hasDynBlock = false; hasStatBlock = false; hasIncident = false; road = undefined; closed = undefined; lastRender = undefined; prevRoad = 0; alpha = 1; stepping = true; },
    block(x, z, heading, length, width, passable = false, isStatic = false, speed = 0, prev, incident = false) {
      if (isStatic) hasStatBlock = true; else hasDynBlock = true; if (incident) { hasIncident = true; closed = road; }
      const c = Math.cos(heading), s = Math.sin(heading), pc = prev ? Math.cos(prev[2]) : c, ps = prev ? Math.sin(prev[2]) : s;
      addToGrid({ x, z, prevX: prev ? prev[0] : x, prevZ: prev ? prev[1] : z, cos: c, sin: s, prevCos: pc, prevSin: ps,
        long: length / 2, wide: (width ?? length / 2) / 2, speed, hidden: false, turn: isStatic ? -1 : -2, passable, incident, mark: 0, at: road ?? 0,
        cellMinX: 1, cellMaxX: 0, cellMinZ: 1, cellMaxZ: 0 });
    },
    near: (x, z, reach) => nearInto(queryBuf, x, z, reach),
    routeOf: (id) => seen.get(id)?.routeIdx,
    has: (id) => seen.has(id),
    drop(id) { const c = seen.get(id); if (c) { if (c.cellMinX <= c.cellMaxX) removeFromGrid(c); seen.delete(id); } },
    free: (x, z, heading, long, wide, pad = .08) => !hitsAny(null, x, z, Math.cos(heading), Math.sin(heading), long / 2, wide / 2, pad),
    hideOverlapping(x, z, h, l, w, pad = .08) {
      const c = Math.cos(h), s = Math.sin(h);
      for (const o of nearInto(found, x, z, l + w + pad + 2)) if (o.turn >= 0 && !o.hidden && boxOverlap(x, z, c, s, l / 2, w / 2, o.x, o.z, o.cos, o.sin, o.long, o.wide, pad) > 0) { o.hidden = true; removeFromGrid(o); }
    },
    read(id, length, open, at) { const car = seen.get(id); return car && !stepping ? readCar(car, length, open, at) : undefined; },
    enter({ id, place, long, wide, metre, pace, tickSeconds, at, red, routeIdx = 0 }, dist, hidden, initialSpeed, delayed = false) {
      const perTick = metre * tickSeconds * tickSeconds, brake = BRAKE_MPS2 * perTick;
      const light = hidden ? Infinity : red(dist, pace);
      const speed = initialSpeed !== undefined ? initialSpeed : light < Infinity ? Math.min(pace, Math.sqrt(2 * brake * Math.max(0, light))) : pace;
      const [x, z, cos, sin, heading] = poseAt(at(dist), 0);
      const car: Seen = {
        dist, travel: dist, speed, accel: 0, swerve: 0, x, z, prevX: x, prevZ: z, cos, sin, prevCos: cos, prevSin: sin, heading, hidden,
        at: road ?? 0, place, routeIdx, prevRouteIdx: routeIdx, prevDist: dist, prevTravel: dist, prevSwerve: 0, prevHidden: hidden,
        long: long / 2, wide: wide / 2, turn: hashId(id), stuck: 0, avoid: 0, passable: false, delayed, mark: 0,
        cellMinX: 1, cellMaxX: 0, cellMinZ: 1, cellMaxZ: 0,
      };
      seen.set(id, car); if (!hidden) addToGrid(car); return car;
    },
    drive({ id, place, length, pace, metre, tickSeconds, open, at, red, freeFlow, hop, room }) {
      const car = seen.get(id);
      if (!car) return undefined;
      if (!stepping) return readCar(car, length, open, at);
      if (road === undefined || road < car.at) return undefined;
      const step = road - car.at;
      if (step === 0) return car;
      car.prevDist = car.dist; car.prevTravel = car.travel; car.prevSwerve = car.swerve; car.prevHidden = car.hidden; car.prevRouteIdx = car.routeIdx;
      car.prevX = car.x; car.prevZ = car.z; car.prevCos = car.cos; car.prevSin = car.sin;
      const prevPlace = car.place;
      const moved = freeFlow ? pace * step : place - prevPlace - Math.round((place - prevPlace) / length) * length;
      car.at = road; car.place = place;
      const half = length / 2, lead = prevPlace - car.dist + half, off = freeFlow ? 0 : lead - Math.floor(lead / length) * length - half;
      if (car.hidden) {
        const entryDist = open && !hop && place < 4 ? 0 : place, spot = at(entryDist);
        if (!warming && (!open || Boolean(hop) || place >= 4) && cov && spot[0] >= cov[0] && spot[0] <= cov[1] && spot[2] >= cov[2] && spot[2] <= cov[3]) return car;
        if (hitsAny(car, spot[0], spot[2], Math.cos(spot[3]), Math.sin(spot[3]), car.long, car.wide, SIDE_M * metre)) return car;
        const [sx, sz, sc, ss, sh] = poseAt(spot, 0), light = red(entryDist, pace);
        const spd = light < Infinity ? Math.min(pace, Math.sqrt(2 * BRAKE_MPS2 * metre * tickSeconds * tickSeconds * Math.max(0, light))) : pace;
        Object.assign(car, { hidden: false, dist: entryDist, prevDist: entryDist, swerve: 0, prevSwerve: 0, speed: spd, accel: 0, stuck: 0, avoid: 0, x: sx, z: sz, prevX: sx, prevZ: sz, cos: sc, sin: ss, prevCos: sc, prevSin: ss, heading: sh });
        addToGrid(car);
        return car;
      }
      const perTick = metre * tickSeconds * tickSeconds, brake = BRAKE_MPS2 * perTick, gapLeft = GAP_M * metre;
      // A long closure can put the old slot more than half a lap ahead. Never chase it backwards.
      const wanted = car.delayed && off < 0 ? pace : moved / step + FOLLOW * off;
      if (car.delayed && car.speed > .3 * pace && off >= 0 && off < 6 * metre) car.delayed = false;
      let speed = Math.max(0, Math.min(CATCH_UP * pace, wanted, car.speed + PULL_AWAY_MPS2 * perTick * step));
      let most = Infinity, mostCars = Infinity, held = false, leaving = false; bikePad = 0;
      const light = red(car.dist, car.speed);
      if (light < Infinity) { speed = Math.min(speed, Math.sqrt(2 * brake * light)); most = mostCars = light; held = light < 2 * metre; }

      const baseSpot = at(car.dist), [bx, , bz, bh] = baseSpot, bc = Math.cos(bh), bs = Math.sin(bh);
      const free = room?.(car.dist), maxSwerve = MAX_SWERVE_M * metre;
      // Which limits hold: 0 its own half of the street, 2 the whole street to pass something parked, 4 none where that closes the street.
      let passing = 0, locked = false;
      const within = (sw: number): number => Math.max(-maxSwerve, free?.[passing] ?? -Infinity, Math.min(maxSwerve, free?.[passing + 1] ?? Infinity, sw));
      const passPad = PASS_M * metre, sidePad = SIDE_M * metre;
      const nearby = nearInto(nearbyBuf, bx + bc * 2, bz + bs * 2, 13);
      const aside = new Set<GridBody>(), ahead = (d: number): RoadSpot => at(open ? Math.min(length, car.dist + d) : (car.dist + d) % length);
      let wantSwerve = 0, shiftLeft = 0, shiftRight = 0, hasOthers = false;
      for (let i = 0; i < nearby.length; i++) {
        const other = nearby[i]!;
        if (other === car || other.hidden) continue;
        hasOthers = true;
        if (free && standing(other) && besideLane(ahead, car, other, 22 * metre, PARKED_M * metre)) { aside.add(other); continue; }
        const dx = other.x - bx, dz = other.z - bz, along = dx * bc + dz * bs, across = -dx * bs + dz * bc;
        const facing = bc * other.cos + bs * other.sin, absF = Math.abs(facing), sinF = Math.sqrt(Math.max(0, 1 - facing * facing));
        const oHalfL = other.long * absF + other.wide * sinF, oHalfW = other.long * sinF + other.wide * absF;
        const parked = free && standing(other), clear = car.wide + oHalfW + (parked ? PARKED_M * metre : passPad), rear = other.turn < 0 && other.passable && other.speed > 0 && facing > .3 ? 24 * metre : 1.2 * metre;
        if (!other.incident && (other.passable || (car.stuck >= 1 && other.speed < .05 * pace && facing < .7 && !(free && facing < -.7))) && along > -(car.long + oHalfL + rear) && along < car.long + oHalfL + 22 * metre && Math.abs(across) < clear) {
          const defLeft = across >= 0;
          const slack = .04 * metre;
          const fitsLeft = !parked || across - clear + slack >= free[2], fitsRight = !parked || across + clear - slack <= free[3];
          if (parked) passing = Math.max(passing, fitsLeft || fitsRight ? 2 : 4);
          else if (!other.passable) { if (car.stuck >= LOCKED) passing = Math.max(passing, 2); locked = true; } // two vehicles locked at a crossing
          const goLeft = fitsLeft !== fitsRight ? fitsLeft : isCyclist(other) && facing < -.7 ? defLeft : car.avoid !== 0 ? car.avoid < 0
            : car.stuck >= 1.5 ? (Math.floor((car.stuck - 1.5) / 6) % 2 === 0 ? !defLeft : defLeft)
            : (Math.abs(car.swerve) > .15 * metre ? car.swerve <= across : defLeft);
          if (goLeft) shiftLeft = Math.min(shiftLeft, across - clear);
          else shiftRight = Math.max(shiftRight, across + clear);
        } else if (!other.incident && (other.turn >= 0 || !other.passable) && facing < -.7 && along > -(car.long + oHalfL) && along < car.long + oHalfL + 22 * metre && Math.abs(across) < clear) {
          const share = clear - Math.abs(across);
          if (car.stuck > 1 && other.speed < .05 * pace) passing = 4; // face to face where the street is too narrow for two
          if (across < 0) shiftRight = Math.max(shiftRight, share);
          else shiftLeft = Math.min(shiftLeft, -share);
        }
      }
      if (shiftLeft < 0 && shiftRight === 0) wantSwerve = within(shiftLeft);
      else if (shiftRight > 0 && shiftLeft === 0) wantSwerve = within(shiftRight);
      else if (shiftLeft < 0 && shiftRight > 0) wantSwerve = within(Math.abs(shiftLeft) <= shiftRight ? shiftLeft : shiftRight);

      // Steering moves a car aside only while it rolls: one that stands creeps over.
      const maxLat = Math.max(.14 * metre, Math.min(2 * metre * tickSeconds, 1.2 * metre * tickSeconds + .3 * car.speed) * step);
      let nextSwerve = car.swerve + Math.max(-maxLat, Math.min(maxLat, wantSwerve - car.swerve));
      const sx = bx - bs * nextSwerve, sz = bz + bc * nextSwerve;

      const satPad = .11 * metre, movePad = .26 * metre, tight = .11 * metre;
      if (hasOthers) {
        const [fx, fz, fc, fs] = poseAt(at((car.dist + .5 * metre) % length), nextSwerve);
        for (let i = 0; i < nearby.length; i++) {
          const other = nearby[i]!;
          if (other === car || other.hidden || (aside.has(other) && Math.abs(nextSwerve) < .02 * metre)) continue;
          const facing = bc * other.cos + bs * other.sin;
          if (other.incident && (other.x - sx) * bc + (other.z - sz) * bs < 0) continue;
          const gap = gapTo(sx, sz, bc, bs, car.long, car.wide, other, standing(other) ? .4 * sidePad : sidePad);
          if (gap > CELL) continue;
          if (gap < -.4 * metre && boxOverlap(fx, fz, fc, fs, car.long, car.wide, other.x, other.z, other.cos, other.sin, other.long, other.wide, satPad) === 0) continue;
          if (other.turn >= 0 || !other.passable) {
            if (facing < -.7) {
              const dx = other.x - sx, dz = other.z - sz, absF = -facing, sinF = Math.sqrt(Math.max(0, 1 - absF * absF));
              if (Math.abs(-dx * bs + dz * bc) > car.wide + other.long * sinF + other.wide * absF + sidePad) continue;
            }
            if (other.turn >= 0 && facing < .7) {
              const otherGap = gapTo(other.x, other.z, other.cos, other.sin, other.long, other.wide, car, sidePad);
              if (otherGap < CELL && (gap < otherGap - .3 * metre || (Math.abs(gap - otherGap) <= .3 * metre && car.turn < other.turn))) continue;
            }
          }
          if (other.incident || (other.delayed && other.speed < .3 * pace)) car.delayed = true;
          // An oncoming cyclist in a narrow street: slowly past, as close as the handlebars allow.
          if (free && isCyclist(other) && facing < -.7 && Math.abs((other.z - sz) * bc - (other.x - sx) * bs) > car.wide + other.wide - BIKE_M * metre) { speed = Math.min(speed, .7 * pace); bikePad = -BIKE_M * metre; continue; }
          const room = Math.max(0, gap - gapLeft), theirs = Math.max(0, other.speed * facing);
          speed = Math.min(speed, Math.sqrt(theirs * theirs + 2 * brake * room));
          most = Math.min(most, Math.max(0, gap - gapLeft / 2));
          if (!isCyclist(other)) mostCars = Math.min(mostCars, Math.max(0, gap - gapLeft / 2));
        }
      }
      for (const [who, claim] of claims) {
        if (who === id || Math.abs(claim.x - sx) > CELL || Math.abs(claim.z - sz) > CELL || bc * claim.cos + bs * claim.sin < .7) continue;
        if (road - claim.at > 2 * SIM_STEP) { claims.delete(who); continue; }
        const gap = gapTo(sx, sz, bc, bs, car.long, car.wide, claim, 0);
        if (gap < 0 || gap > CELL || gap < car.speed * car.speed / (2 * brake)) continue;
        speed = Math.min(speed, Math.sqrt(2 * brake * gap)); most = Math.min(most, gap); mostCars = Math.min(mostCars, gap);
      }
      const bend = hasOthers && free ? roomToBend(ahead, car, nearby, metre, BIKE_M * metre) : Infinity;
      speed = Math.min(speed, Math.sqrt(2 * brake * bend)); most = Math.min(most, bend); mostCars = Math.min(mostCars, bend);
      let way = Math.max(0, Math.min(most, speed * step));
      // Where its street runs into another one a car waits short of the lane it joins until that is free, and from there on
      // it asks who comes behind to let it in, so nobody has to stop for its nose.
      const line = length - GIVE_WAY_M * metre - car.dist, joins = open && line <= way ? hop?.(0, car.x, car.z) : null;
      if (joins) {
        const [jx, jz, jc, js] = poseAt(joins.spot, 0), back = claims.has(id) ? 0 : 8 * metre;
        const free = !hitsAny(car, jx - jc * back, jz - js * back, jc, js, car.long + back, car.wide, satPad);
        if (!free && warming && line < -.5 * metre) { car.hidden = true; removeFromGrid(car); return car; }
        if (!warming && (free || car.stuck > 2)) claims.set(id, { x: jx, z: jz, cos: jc, sin: js, long: car.long, wide: car.wide, at: road });
        if (!free && line > -.5 * metre) way = Math.max(0, line);
      }
      if (open && car.dist + way >= length) {
        const nextHop = !warming ? hop?.(car.dist + way - length, car.x, car.z) : null;
        if (nextHop) {
          // It keeps its place aside and steers over. A car that has waited may also take the free lane a little further on.
          const [nx, nz, nc, ns] = poseAt(nextHop.spot, 0), over = nc * car.cos + ns * car.sin > .8 ? ((car.z - nz) * nc - (car.x - nx) * ns) / metre : 0, hops = car.stuck > 2 ? HOPS : HOPS.slice(0, 1);
          for (const [ahead, sw] of Math.abs(over) < MAX_SWERVE_M ? [[0, over] as const, ...hops] : hops) {
            const to = ahead ? hop!(ahead, car.x, car.z)! : nextHop, [hx, hz, hc, hs, hh] = poseAt(to.spot, sw * metre);
            if (Math.hypot(hx - car.x, hz - car.z) > (ahead ? 1.35 * pace * step : 5) || hitsAny(car, hx, hz, hc, hs, car.long, car.wide, car.stuck > 2 ? tight : satPad, car.x, car.z, car.cos, car.sin, car.stuck > 2 ? tight : movePad)) continue;
            car.routeIdx = to.route; car.dist = to.dist; car.travel += way; car.swerve = sw * metre; car.accel = (way / step - car.speed) / step; car.speed = way / step; car.stuck = 0;
            claims.delete(id); car.x = hx; car.z = hz; car.cos = hc; car.sin = hs; car.heading = hh; moveInGrid(car); return car;
          }
          way = Math.max(0, Math.min(way, length - .15 - car.dist));
        } else {
          const nextDist = car.dist + way - length, [wx, wz, wc, ws, wh] = poseAt(at(nextDist), 0);
          if (hitsAny(car, wx, wz, wc, ws, car.long, car.wide, satPad)) { car.hidden = true; car.dist = 0; car.swerve = 0; removeFromGrid(car); return car; }
          car.dist = nextDist; car.travel += way; car.swerve = 0; car.accel = (way / step - car.speed) / step; car.speed = way / step; car.stuck = 0;
          car.x = wx; car.z = wz; car.cos = wc; car.sin = ws; car.heading = wh; moveInGrid(car); return car;
        }
      }
      let chosen: [number, number, number, number, number] | null;
      const maxMove = 1.35 * pace * step;
      if (!hasOthers && way < 2 && Math.abs(car.swerve) < .2 * metre && Math.abs(nextSwerve) < .2 * metre) {
        chosen = poseAt(at((car.dist + way) % length), nextSwerve, nextSwerve - car.swerve, way);
      } else {
        const tryMove = (w: number, sw: number, swept = true, pad = satPad, moving = movePad): [number, number, number, number, number] | null => {
          const p = w === 0 && sw === car.swerve ? [car.x, car.z, car.cos, car.sin, car.heading] as [number, number, number, number, number]
            : poseAt(at((car.dist + w) % length), sw, sw - car.swerve, w);
          if (Math.hypot(p[0] - car.x, p[1] - car.z) > maxMove) return null;
          const sweep = w > 0 || sw !== car.swerve;
          return hitsAny(car, p[0], p[1], p[2], p[3], car.long, car.wide, pad, sweep ? car.x : undefined, car.z, car.cos, car.sin, moving, !swept) ? null : p;
        };
        const tryAlt = (): [number, number, number, number, number] | null => {
          if (nextSwerve === car.swerve || (car.stuck < 1 && Math.abs(wantSwerve - car.swerve) <= .3 * metre)) return null;
          const dir = -Math.sign(nextSwerve - car.swerve), alt = within(car.swerve + dir * maxLat);
          const k = tryMove(0, alt);
          if (k) { nextSwerve = alt; car.avoid = dir; }
          return k;
        };
        chosen = tryMove(way, nextSwerve);
        if (!chosen && way === 0) chosen = tryAlt();
        if (!chosen && nextSwerve !== car.swerve) { const k = tryMove(way, car.swerve); if (k) { chosen = k; nextSwerve = car.swerve; } }
        if (!chosen && way > 0) {
          for (const dSw of [-.6 * metre, .6 * metre, -maxLat, maxLat]) {
            const sw = within(car.swerve + dSw);
            if (Math.abs(sw - car.swerve) > maxLat + 1e-6) continue;
            const k = tryMove(way, sw);
            if (k) { chosen = k; nextSwerve = sw; break; }
          }
        }
        if (!chosen && way > 0) {
          let lo = 0, hi = way, best: [number, number, number, number, number] | null = null, bestW = 0;
          for (let iter = 0; iter < 4; iter++) {
            const mid = (lo + hi) / 2, p = tryMove(mid, nextSwerve);
            if (p) { best = p; bestW = mid; lo = mid; } else hi = mid;
          }
          if (best) { chosen = best; way = bestW; }
          else { way = 0; chosen = tryMove(0, nextSwerve) ?? tryAlt() ?? (nextSwerve = car.swerve, tryMove(0, car.swerve)); }
        }
        if (!chosen) {
          const onInc = nearby.some(o => o !== car && !o.hidden && o.incident && boxOverlap(car.x, car.z, car.cos, car.sin, car.long, car.wide, o.x, o.z, o.cos, o.sin, o.long, o.wide, satPad) > 0);
          if (onInc) car.delayed = true;
          const shifts = (onInc ? [car.swerve, 0] : [wantSwerve, 0, .5, -.5, 1, -1, 1.6, -1.6, 2.4, -2.4, 3.2, -3.2, 4, -4, 4.8, -4.8])
            .map((m, i) => within(onInc || i < 2 ? m : m * metre))
            .sort((a, b) => Math.abs(a - car.swerve) - Math.abs(b - car.swerve));
          for (const sw of shifts) if (Math.abs(sw - car.swerve) <= 1.5 * metre) {
            const p = tryMove(0, sw); if (p) { chosen = p; nextSwerve = sw; way = 0; break; }
          }
          if (!chosen) {
            const ws = way > 0 ? [way, 0, Math.min(most, pace * step), Math.min(most, maxMove)] : [0, Math.min(most, pace * step), Math.min(most, maxMove)];
            const clipped = hitsAny(car, car.x, car.z, car.cos, car.sin, car.long, car.wide, 0);
            escape: for (const pad of [satPad, tight]) for (const sw of shifts) for (const w of ws) {
              const p = tryMove(w, sw, !clipped, pad);
              if (p) { chosen = p; nextSwerve = sw; way = w; break escape; }
            }
          }
        }
        // Two cars that merge side by side or stand face to face leave less than the usual room: after a while the one that can go goes.
        if (way === 0) {
          const over = within(car.swerve + Math.max(-maxLat, Math.min(maxLat, wantSwerve - car.swerve))), waited = car.stuck >= 2 && !(car.delayed && hasIncident);
          // A car that already stands in the way of cyclists leaves it: standing there helps nobody.
          const inWay = nearby.some((o) => isCyclist(o) && boxOverlap(car.x, car.z, car.cos, car.sin, car.long, car.wide, o.x, o.z, o.cos, o.sin, o.long, o.wide, -BIKE_M * metre) > 0);
          const ways = [[waited ? Math.min(most, .4 * pace * step) : 0, car.swerve, -BIKE_M * metre], [0, waited || inWay ? over : car.swerve, -Infinity], [inWay ? Math.min(mostCars, .7 * pace * step) : 0, car.swerve, -Infinity]] as const;
          for (const [w, sw, bikes] of ways) {
            const usual = bikePad; bikePad = bikes;
            const p = w > .1 * metre || sw !== car.swerve ? tryMove(w, sw, true, tight, tight) : null;
            bikePad = usual;
            if (p) { chosen = p; nextSwerve = sw; way = w; leaving = inWay; break; }
          }
        }
        if (!chosen) {
          if (warming) { car.hidden = true; removeFromGrid(car); return car; }
          chosen = [car.x, car.z, car.cos, car.sin, car.heading]; nextSwerve = car.swerve; way = 0;
        }
      }
      speed = way / step;
      // Nobody sees the warm-up: a car locked at a crossing there starts again from its place.
      if (warming && locked && !way && car.stuck > 3) { car.hidden = true; removeFromGrid(car); return car; }
      car.stuck = leaving ? car.stuck : speed < .1 * pace && !held ? car.stuck + step : 0;
      if (car.stuck === 0 && Math.abs(nextSwerve) < .2 * metre) car.avoid = 0;
      car.accel = (speed - car.speed) / step; car.speed = speed; car.swerve = nextSwerve;
      car.dist = (car.dist + way) % length; car.travel += way;
      car.x = chosen[0]; car.z = chosen[1]; car.cos = chosen[2]; car.sin = chosen[3]; car.heading = chosen[4];
      moveInGrid(car);
      return car;
    },
  };
}
