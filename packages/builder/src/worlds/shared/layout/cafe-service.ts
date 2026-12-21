// A counter café's service as the view draws it, for a café with a maker fixed at its counter (a stationary body) and
// a runner who walks the room. Each guest's visit runs in rounds: the runner walks to the table and takes the order,
// rings it up at the till (the sale lands there), the maker grinds, tamps, pulls the shot, steams the milk and sets
// the cup on the pass, the runner carries it to the table, the guest drinks it, and later the runner clears the empty
// cup. One runner and one maker each do one thing at a time, in the order things are asked of them. Everything follows
// from when each guest arrived and left, in world seconds, so a replay or a seek draws the same moment. Looks only:
// the session's sales and wages are the mind run's (society-use.ts).
import { brewDuration, type Brew } from "./barista-motion.ts";
import { baristaTasks, type BaristaTask } from "./barista-gait.ts";
import type { Point3 } from "./interior-types.ts";

/** Where the runner goes: its own post, the pass before the maker, the till, or beside a guest's table. */
export type ServiceSpot = "post" | "pass" | "till" | { guest: string };
/** A walk between two spots: its length in scene units and the pose `distance` along it. */
export interface ServiceWalk { length: number; at(distance: number): { at: Point3; heading: number } }
export interface ServiceGuest { id: string; since: number; until?: number | undefined }
export interface ServiceSetup {
  route(from: ServiceSpot, to: ServiceSpot): ServiceWalk;
  /** The runner's walking pace in scene units a second. */
  speed: number;
}

export type GuestStage = "seated" | "ordering" | "paying" | "making" | "on the pass" | "carried" | "drinking" | "finished" | "cleared";
export type Carried = "full" | "empty";
export interface RunnerNow { at: Point3; heading: number; moving: boolean; walked: number; carrying?: Carried | undefined; doing: string }
export interface CupNow { guest: string; where: "pass" | "carried" | "table"; full: boolean }
export interface ServiceNow {
  /** The maker's task and its work phase sine. */
  task: BaristaTask; phase: number; brew: Brew;
  /** The runner's pose while on an errand; at its post otherwise (undefined). */
  runner?: RunnerNow | undefined;
  cups: CupNow[];
  /** Seconds since the last sale was rung up at the till, while it shows. */
  sale?: number | undefined;
  stages: Record<string, GuestStage>;
}

// Seconds: a guest settles before the first order, then a round every half hour while it stays.
export const SERVICE = Object.freeze({ settle: 40, round: 1800, order: 6, ring: 4, pick: 2, set: 2, drink: 720, clearAfter: 1200, saleShows: 4 });
// The maker's steps for one drink, in order, and how long each takes and one stroke of it lasts.
export const MAKING: readonly (readonly [BaristaTask, number, number])[] = [["grind", 8, 1.2], ["tamp", 5, .9], ["pull", 12, 3], ["steam", 10, 1.6], ["place", brewDuration - 35, 2]];
const makingTime = MAKING.reduce((sum, [, seconds]) => sum + seconds, 0);

type Leg = { start: number; end: number; doing: string; carrying?: Carried | undefined } & ({ walk: ServiceWalk } | { stay: ServiceSpot });
interface Round { guest: string; asked?: number; ordered?: number; rung?: number; ready?: number; picked?: number; served?: number; cleared?: number; madeFrom?: number }

/** The plan of every errand and every drink up to `now`, from the guests' arrivals and departures. */
function plan(setup: ServiceSetup, guests: readonly ServiceGuest[], now: number): { legs: Leg[]; rounds: Round[]; makes: number[]; sales: number[] } {
  const legs: Leg[] = [], rounds: Round[] = [], makes: number[] = [], sales: number[] = [];
  type Job = { at: number; kind: "order" | "fetch" | "clear"; round: Round; until: number };
  const jobs: Job[] = [];
  for (const guest of [...guests].sort((a, b) => a.since - b.since || a.id.localeCompare(b.id))) {
    const until = guest.until ?? Infinity;
    for (let start = guest.since + SERVICE.settle; start < Math.min(until, now); start += SERVICE.round) {
      const round: Round = { guest: guest.id };
      rounds.push(round);
      jobs.push({ at: start, kind: "order", round, until });
    }
  }
  let runnerFree = -Infinity, makerFree = -Infinity;
  const walk = (from: ServiceSpot, to: ServiceSpot, start: number, doing: string, carrying?: Carried): number => {
    const route = setup.route(from, to), end = start + route.length / setup.speed;
    legs.push({ start, end, doing, carrying, walk: route });
    return end;
  };
  const stay = (spot: ServiceSpot, start: number, seconds: number, doing: string, carrying?: Carried): number => {
    legs.push({ start, end: start + seconds, doing, carrying, stay: spot });
    return start + seconds;
  };
  while (jobs.length) {
    jobs.sort((a, b) => a.at - b.at);
    const job = jobs.shift()!, round = job.round, table = { guest: round.guest };
    const start = Math.max(job.at, runnerFree);
    if (start > now) continue;
    if (job.kind === "order") {
      if (start >= job.until) continue;
      round.asked = start;
      let t = walk("post", table, start, "takes the order");
      round.ordered = t = stay(table, t, SERVICE.order, "takes the order");
      t = walk(table, "till", t, "rings it up");
      round.rung = t = stay("till", t, SERVICE.ring, "rings it up");
      sales.push(t);
      runnerFree = walk("till", "post", t, "back to the counter");
      round.madeFrom = Math.max(t, makerFree);
      round.ready = makerFree = round.madeFrom + makingTime;
      makes.push(round.madeFrom);
      jobs.push({ at: round.ready, kind: "fetch", round, until: job.until });
    } else if (job.kind === "fetch") {
      if (start >= job.until) continue;
      let t = walk("post", "pass", start, "fetches the cup");
      round.picked = t = stay("pass", t, SERVICE.pick, "fetches the cup");
      t = walk("pass", table, t, "serves", "full");
      round.served = t = stay(table, t, SERVICE.set, "serves", "full");
      runnerFree = walk(table, "post", t, "back to the counter");
      jobs.push({ at: Math.min(round.served + SERVICE.clearAfter, job.until + SERVICE.settle), kind: "clear", round, until: Infinity });
    } else {
      let t = walk("post", table, start, "clears the cup");
      t = stay(table, t, SERVICE.pick, "clears the cup", "empty");
      round.cleared = t;
      t = walk(table, "pass", t, "clears the cup", "empty");
      t = stay("pass", t, SERVICE.set, "clears the cup", "empty");
      runnerFree = walk("pass", "post", t, "back to the counter");
    }
    runnerFree = Math.max(runnerFree, start);
  }
  return { legs, rounds, makes, sales };
}

const after = (time: number | undefined, now: number): boolean => time !== undefined && now >= time;

/** What the café's service shows at `now` (world seconds). */
export function serviceAt(setup: ServiceSetup, guests: readonly ServiceGuest[], now: number): ServiceNow {
  const { legs, rounds, makes, sales } = plan(setup, guests, now);
  // Uninterrupted quiet periods allow a test drink. Ease back to the
  // starting mark as the runner approaches a new sale.
  const since = makes.filter(start => start + makingTime <= now).at(-1);
  const idle = now - (since === undefined ? 0 : since + makingTime);
  const until = (makes.find(start => start > now) ?? Infinity) - now;
  const time = idle % brewDuration;
  const fade = Math.max(0, Math.min(1, until / 3, idle / 2));
  const brew: Brew = { time, trial: true, blend: fade * fade * (3 - 2 * fade) };
  const out: ServiceNow = { brew, task: "idle", phase: Math.sin(now * .8), cups: [], stages: {} };
  const making = makes.find((from) => now >= from && now < from + makingTime);
  if (making !== undefined) {
    out.brew = { time: now - making, trial: false, blend: 1 };
    let t = making;
    for (const [task, seconds, stroke] of MAKING) {
      if (now < t + seconds) { out.task = task; out.phase = Math.sin(2 * Math.PI * (now - t) / stroke); break; }
      t += seconds;
    }
  }
  const leg = legs.find((entry) => now >= entry.start && now < entry.end);
  if (leg && "walk" in leg) {
    const walked = Math.min(leg.walk.length, (now - leg.start) * setup.speed), pose = leg.walk.at(walked);
    out.runner = { ...pose, moving: true, walked, carrying: leg.carrying, doing: leg.doing };
  } else if (leg && leg.stay !== "post") {
    const before = [...legs].reverse().find((entry) => entry.end <= leg.start && "walk" in entry);
    const pose = before && "walk" in before ? before.walk.at(before.walk.length) : undefined;
    if (pose) out.runner = { ...pose, moving: false, walked: 0, carrying: leg.carrying, doing: leg.doing };
  }
  const rung = sales.filter((time) => now >= time).at(-1);
  if (rung !== undefined && now - rung < SERVICE.saleShows) out.sale = now - rung;
  for (const round of rounds) {
    const guest = round.guest, cleared = after(round.cleared, now);
    if (after(round.ready, now) && !after(round.picked, now)) out.cups.push({ guest, where: "pass", full: true });
    else if (after(round.picked, now) && !after(round.served, now)) out.cups.push({ guest, where: "carried", full: true });
    else if (after(round.served, now) && !cleared) out.cups.push({ guest, where: "table", full: now < (round.served ?? 0) + SERVICE.drink });
    out.stages[guest] = cleared ? "cleared" : after(round.served, now) ? (now < (round.served ?? 0) + SERVICE.drink ? "drinking" : "finished")
      : after(round.picked, now) ? "carried" : after(round.ready, now) ? "on the pass" : after(round.rung, now) ? "making"
        : after(round.ordered, now) ? "paying" : after(round.asked, now) ? "ordering" : "seated";
  }
  return out;
}

/** The maker's task as its gait tune (barista-gait.ts). */
export const taskTune = (task: BaristaTask): number => baristaTasks[task];
