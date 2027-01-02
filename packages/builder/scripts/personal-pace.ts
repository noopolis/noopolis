import { checkpoint } from "./personal-checkpoint.ts";
import type { HabitProfile } from "./society-sleep.ts";
import type { Option, Persona, SessionLength } from "./personal-types.ts";
export type { SessionLength } from "./personal-types.ts";
import { hash } from "./society-bodies.ts";


const ongoing = new Set(["draw", "sketch", "read", "watch", "play", "practice", "sew mask", "hem", "use laptop", "write", "rest", "look outside"]);
const paced = new Set([...ongoing, "cook", "cut cardboard", "make mate", "make tea", "make coffee", "wash face", "wash hands", "write list", "pour cup"]);


export function morning(seed: string, id: string, p: Persona) {
  const draw = (tag: string) => hash(seed + "/" + id + "/morning/" + tag) / 4294967296;
  const seen = new Map<string, number>();
  const effort = new Map<string, number>();
  let working: { goal: string; since: number; elapsed: number; length: number } | undefined;
  const absorbed = draw("absorbed") < .3 + .5 * p.diligence;
  function length(o: Option, base: number, initial: boolean): SessionLength | undefined {
    const action = o.params.action;
    if (!action || !paced.has(action) || !base) return;
    const open = ongoing.has(action);
    const variation = draw((seen.get(action) ?? 0) + "/" + action);
    if (action === "pour cup") {
      const seconds = p.habit === "mate" ? 16 : p.habit === "coffee" ? 8 : 12;
      return { action, durationSec: Math.round(seconds * (.8 + .5 * variation + .4 * p.diligence)), elapsedSec: 0 };
    }
    const scale = open ? .55 + .9 * p.diligence + .95 * variation : .8 + .4 * variation;
    const total = Math.round(base * scale);
    const elapsedSec = initial && absorbed && open ? Math.floor(total * (.2 + .65 * draw("elapsed"))) : 0;
    return { action, durationSec: total - elapsedSec, elapsedSec };
  }
  function remember(o: Option, now: number) {
    if (o.verb !== "use") return;
    const action = o.params.action!;
    seen.set(action, (seen.get(action) ?? 0) + 1);
    if (o.session && !o.session.sips) working = { goal:o.goal, since:now, elapsed:o.session.elapsedSec, length:o.session.durationSec };
  }
  function update(now: number, active: boolean) {
    if (!working || active) return;
    const time = Math.max(0, Math.min(now - working.since, working.length)) + working.elapsed;
    effort.set(working.goal, (effort.get(working.goal) ?? 0) + time);
    working = undefined;
  }
  function taste(goal: string, recovered=false) {
    const prior = recovered ? 0 : (effort.get(goal) ?? 0) / 120;
    const curiosity = goal === "read" || goal === "watch" || goal === "look outside";
    return (curiosity ? 2 * draw("pastime/" + goal) - 1.4 : 0) - Math.min(4, prior);
  }
  function otherPastime(uses: Record<string,readonly string[]>, preference: (goal:string)=>number) {
    for (const actions of Object.values(uses)) for (const goal of actions) {
      if (goal !== "look outside" && goal !== "watch") continue;
      if (seen.has(goal) || goal === "watch" && taste(goal) < -.8) continue;
      if (preference(goal) > preference("drawing")) return true;
    }
    return false;
  }
  // A large hot drink lasts longer. Absorption also spaces out the sips.
  const sips = (p.habit === "mate" ? 3 : 4) + Math.round(2 * p.openness);
  const sipInterval = Math.round(38 + 22 * p.diligence + (absorbed ? 9 : 0));
  return { length, clock:checkpoint({seen,effort},()=>({working}),state=>{({working}=state);}), remember, update, taste, absorbed, seen, otherPastime, sips, sipInterval,
    firstDelay: Math.floor((12 + 80 * draw("pace")) * (1.15 - .5 * p.diligence)),
    appetite: draw("appetite"), washing: draw("washed") };
}


/** A usual waking window is a habit, never evidence of an actual awakening. */
export function washTime(profile: HabitProfile, minute: number) {
  const local = minute % 1440;
  return local >= profile.wakeStartMin && local <= profile.wakeEndMin + 30
    || local >= profile.bedtimeMin - 45 && local <= profile.bedtimeMin;
}
