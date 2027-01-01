import type { Option, Persona } from "./personal-choice.ts";
import { hash } from "./society-bodies.ts";

export interface SessionLength {
  action: string;
  durationSec: number;
  elapsedSec: number;
}

const ongoing = new Set(["draw", "sketch", "read", "watch", "play", "practice", "sew mask", "hem", "use laptop", "write", "rest", "look outside"]);
const paced = new Set([...ongoing, "cook", "cut cardboard", "make mate", "make tea", "make coffee", "wash face", "wash hands", "write list", "pour cup"]);
const tempo = true, started = true, interests = true;

export function morning(seed: string, id: string, p: Persona) {
  const draw = (tag: string) => hash(seed + "/" + id + "/morning/" + tag) / 4294967296;
  const seen = new Map<string, number>();
  const effort = new Map<string, number>();
  let working: { action: string; goal: string; since: number; elapsed: number; length: number } | undefined;
  const absorbed = started && draw("absorbed") < .3 + .5 * p.diligence;
  function length(o: Option, base: number, initial: boolean): SessionLength | undefined {
    const action = o.params.action;
    if (!action || !paced.has(action) || !base) return;
    const open = ongoing.has(action);
    const variation = draw(action + "/" + (seen.get(action) ?? 0));
    const scale = !tempo ? 1 : open ? .55 + .9 * p.diligence + .95 * variation : .8 + .4 * variation;
    const total = Math.round(base * scale);
    const elapsedSec = initial && absorbed && open ? Math.floor(total * (.2 + .65 * draw("elapsed"))) : 0;
    return { action, durationSec: total - elapsedSec, elapsedSec };
  }
  function remember(o: Option, now: number) {
    if (o.verb !== "use") return;
    const action = o.params.action!;
    seen.set(action, (seen.get(action) ?? 0) + 1);
    if (o.session) working = { action, goal:o.goal, since:now, elapsed:o.session.elapsedSec, length:o.session.durationSec };
  }
  function update(now: number, active: boolean) {
    if (!working || active) return;
    const time = Math.max(0, Math.min(now - working.since, working.length)) + working.elapsed;
    effort.set(working.goal, (effort.get(working.goal) ?? 0) + time);
    working = undefined;
  }
  function taste(goal: string) {
    if (!interests) return 0;
    const prior = (effort.get(goal) ?? 0) / 120;
    const curiosity = goal === "read" || goal === "watch" || goal === "look outside";
    return (curiosity ? 2 * draw("pastime/" + goal) - 1.4 : 0) - Math.min(4, prior);
  }
  return { length, remember, update, taste, interests, absorbed, started, seen,
    firstDelay: Math.floor((12 + 80 * draw("pace")) * (1.15 - .5 * p.diligence)),
    appetite: draw("appetite"), washing: draw("washed") };
}
