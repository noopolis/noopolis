// The way people take between two places, read from the timetable alone: on foot, or by the lines of one mode with
// the walks and changes between them. The world's own planner answers the same question while it runs. This one
// answers it for the trips that were under way when a session opens.
import type { LiveWorld } from "./live-routines.ts";
import { openingWalks } from "./opening-walks.ts";

/** One ride of a way, in ticks: the walk before it, the way to the stop, the ride and the way out, between two places.
 *  `lines` serve it side by side, each with its share of the people. */
export interface WayRide {
  from: string; to: string; walk: number; access: number; travel: number; exit: number; gap: number;
  lines: { line: string; board: string; alight: string; share: number }[];
}
/** `ticks` in all with an ordinary wait at each stop; `walk` is what is left on foot after the last ride. */
export interface Way { ticks: number; mode: string; rides: WayRide[]; walk: number }

/** A line as the world declares it. */
export interface Service { mode?: string; capacity?: number; stops: { id: string; travel_ticks?: number; dwell_ticks?: number }[] }
interface Ride { line: string; board: string; alight: string; gap: number; ticks: number; access: number; travel: number; exit: number }
/** Every line of one mode that joins two places directly. */
interface Link { from: string; to: string; mode: string; ticks: number; access: number; travel: number; exit: number; wait: number; rides: Ride[] }
export interface Travel { walkSpeed: number; modes: Readonly<Record<string, number>>; planner: boolean }

const CHANGES = 3;

export function openingWays(world: LiveWorld, secondsPerTick: number, singleMode = false): (from: string, to: string, travel: Travel, without?: string) => Way | undefined {
  const services = linesOf(world);
  const running = linesRunning(world);
  const gapOf = (line: string): number => lineLoop(services[line]) / Math.max(1, running.get(line) ?? 0);
  const links = new Map<string, Link>();
  for (const route of Object.values(world.routes ?? {})) {
    const ride = route["ride"] as { line?: string; board?: string; alight?: string; access_ticks?: number; exit_ticks?: number; blocked?: unknown } | undefined;
    if (!ride?.line || !ride.board || !ride.alight || ride.blocked || !running.has(ride.line)) continue;
    const mode = services[ride.line]?.mode ?? route.mode ?? "";
    if (mode === "lift") continue;
    const key = mode + "|" + route.from + "|" + route.to, access = ride.access_ticks ?? 0;
    const travel = route.travel_ticks ?? 0, exit = ride.exit_ticks ?? 0, ticks = access + travel + exit;
    const link = links.get(key), one = { line: ride.line, board: ride.board, alight: ride.alight, gap: gapOf(ride.line), ticks, access, travel, exit };
    if (!link) links.set(key, { from: route.from, to: route.to, mode, ticks, access, travel, exit, wait: 0, rides: [one] });
    else {
      link.rides.push(one);
      if (ticks < link.ticks) Object.assign(link, { ticks, access, travel, exit });
    }
  }
  const byMode = new Map<string, Link[]>();
  for (const link of links.values()) {
    link.wait = .5 / link.rides.reduce((sum, ride) => sum + 1 / ride.gap, 0);
    const list = byMode.get(link.mode);
    if (list) list.push(link); else byMode.set(link.mode, [link]);
  }
  const metres = openingWalks(world), walk = (from: string, to: string, speed: number): number => metres(from, to) / speed / secondsPerTick;
  const nodes = (world.navigation?.["nodes"] ?? []) as number[][];
  // Changing between two stops: they are close, so a straight line and a corner will do.
  const change = (from: string, to: string, speed: number): number => {
    const a = nodes[world.places?.[from]?.["at"] as number], b = nodes[world.places?.[to]?.["at"] as number];
    return a && b ? Math.hypot(a[0]! - b[0]!, a[2]! - b[2]!) * 1.25 / speed / secondsPerTick : Infinity;
  };
  interface Step { ticks: number; cost: number; link?: Link; before?: Step; walk: number }
  // The quickest arrival at every place the allowed lines reach from here, allowing transfers across transit modes.
  const reach = (from: string, speed: number, likes: (mode: string) => number, without?: string): Map<string, Step> => {
    const walkLike = likes("walk") || 1;
    const list = [...byMode.entries()].filter(([mode]) => likes(mode) > 0 && mode !== without).flatMap(([, links]) => links);
    const stops = [...new Set(list.flatMap((link) => [link.from, link.to]))];
    const here: Step = { ticks: 0, cost: 0, walk: 0 }, arrived = new Map<string, Step>();
    let fresh = new Map<string, Step>([[from, here]]);
    for (let rides = 0; rides < CHANGES && fresh.size; rides++) {
      const at = new Map<string, Step>();
      for (const [place, step] of fresh) for (const stop of stops) {
        const onFoot = stop === place ? 0 : (rides ? change : walk)(place, stop, speed);
        if (!Number.isFinite(onFoot)) continue;
        const cost = step.cost + onFoot / walkLike;
        if (cost < (at.get(stop)?.cost ?? Infinity)) at.set(stop, { ...step, ticks: step.ticks + onFoot, cost, walk: onFoot });
      }
      fresh = new Map();
      for (const link of list) {
        const start = at.get(link.from);
        if (!start) continue;
        const leg = link.wait + link.ticks, ticks = start.ticks + leg, cost = start.cost + leg / likes(link.mode);
        if (cost >= Math.min(arrived.get(link.to)?.cost ?? Infinity, fresh.get(link.to)?.cost ?? Infinity)) continue;
        fresh.set(link.to, { ticks, cost, link, walk: 0, before: start });
      }
      for (const [place, step] of fresh) arrived.set(place, step);
    }
    return arrived;
  };
  const reachSingle = (from: string, mode: string, speed: number): Map<string, Step> => {
    const list = byMode.get(mode)!, stops = [...new Set(list.flatMap((link) => [link.from, link.to]))];
    const here: Step = { ticks: 0, cost: 0, walk: 0 }, arrived = new Map<string, Step>();
    let fresh = new Map<string, Step>([[from, here]]);
    for (let rides = 0; rides < CHANGES && fresh.size; rides++) {
      const at = new Map<string, Step>();
      for (const [place, step] of fresh) for (const stop of stops) {
        const onFoot = stop === place ? 0 : (rides ? change : walk)(place, stop, speed), ticks = step.ticks + onFoot;
        if (ticks < (at.get(stop)?.ticks ?? Infinity)) at.set(stop, { ...step, ticks, cost: ticks, walk: onFoot });
      }
      fresh = new Map();
      for (const link of list) {
        const start = at.get(link.from);
        if (!start) continue;
        const ticks = start.ticks + link.wait + link.ticks;
        if (ticks >= Math.min(arrived.get(link.to)?.ticks ?? Infinity, fresh.get(link.to)?.ticks ?? Infinity)) continue;
        fresh.set(link.to, { ticks, cost: ticks, link, walk: 0, before: start });
      }
      for (const [place, step] of fresh) arrived.set(place, step);
    }
    return arrived;
  };
  const reached = new Map<string, Map<string, Step>>(), known = new Map<string, Way | undefined>();
  const ridesOf = (step: Step): WayRide[] => {
    const rides: WayRide[] = [];
    for (let at: Step | undefined = step; at?.link; at = at.before) {
      const { from, to, access, travel, exit, wait, rides: lines } = at.link;
      rides.unshift({ from, to, walk: at.before?.walk ?? 0, access, travel, exit, gap: 2 * wait,
        lines: lines.map(({ line, board, alight, gap }) => ({ line, board, alight, share: 2 * wait / gap })) });
    }
    return rides;
  };
  return (from, to, travel, without) => {
    const speed = travel.walkSpeed, modeKey = JSON.stringify(travel.modes);
    const key = [from, to, speed, travel.planner, modeKey, without].join("|");
    if (known.has(key)) return known.get(key);
    const likes = (mode: string): number => travel.modes[mode] ?? 1;
    const walkLike = likes("walk") || 1;
    const walkTicks = likes("walk") > 0 ? walk(from, to, speed) : Infinity;
    let best: Way | undefined = { ticks: walkTicks, mode: "walk", rides: [], walk: walkTicks }, cost = walkTicks / walkLike;
    if (!travel.planner) { // A habit knows only the lines that go straight there.
      for (const mode of byMode.keys()) {
        if (likes(mode) <= 0 || mode === without) continue;
        const link = links.get(mode + "|" + from + "|" + to);
        for (const { line, board, alight, gap, ticks, access, travel: ride, exit } of link?.rides ?? []) {
          if (line === without || ticks / likes(mode) >= cost) continue;
          cost = ticks / likes(mode);
          best = { ticks, mode, walk: 0, rides: [{ from, to, walk: 0, access, travel: ride, exit, gap, lines: [{ line, board, alight, share: 1 }] }] };
        }
      }
    } else if (singleMode) {
      for (const mode of byMode.keys()) {
        if (likes(mode) <= 0 || mode === without) continue;
        const tree = [from, mode, speed].join("|");
        let steps = reached.get(tree);
        if (!steps) reached.set(tree, steps = reachSingle(from, mode, speed));
        for (const [stop, step] of steps) {
          const onFoot = stop === to ? 0 : walk(stop, to, speed), ticks = step.ticks + onFoot;
          if (ticks / likes(mode) >= cost) continue;
          cost = ticks / likes(mode);
          best = { ticks, mode, rides: ridesOf(step), walk: onFoot };
        }
      }
    } else {
      const tree = [from, speed, modeKey, without].join("|");
      let steps = reached.get(tree);
      if (!steps) reached.set(tree, steps = reach(from, speed, likes, without));
      for (const [stop, step] of steps) {
        const onFoot = stop === to ? 0 : walk(stop, to, speed);
        if (!Number.isFinite(onFoot)) continue;
        const totalCost = step.cost + onFoot / walkLike;
        if (totalCost >= cost) continue;
        cost = totalCost;
        best = { ticks: step.ticks + onFoot, mode: step.link!.mode, rides: ridesOf(step), walk: onFoot };
      }
    }
    if (!Number.isFinite(best.ticks)) best = undefined;
    known.set(key, best);
    return best;
  };
}

export const linesOf = (world: LiveWorld): Record<string, Service> => (world.services ?? {}) as Record<string, Service>;

/** How many vehicles run each line. */
export function linesRunning(world: LiveWorld): Map<string, number> {
  const running = new Map<string, number>();
  for (const body of Object.values(world.bodies ?? {}) as { service?: { line?: string } }[])
    if (body.service?.line) running.set(body.service.line, (running.get(body.service.line) ?? 0) + 1);
  return running;
}

/** The ticks a vehicle needs for one round of its line. */
export const lineLoop = (line: Service | undefined): number =>
  Math.max(1, (line?.stops ?? []).reduce((sum, stop) => sum + (stop.travel_ticks ?? 0) + (stop.dwell_ticks ?? 0), 0));
