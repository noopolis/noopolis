import type { Drive, Needs, Persona } from "./personal-types.ts";
import type { WorldPlace } from "./society-world.ts";

/** What a person can do while nothing is asked at the own post. Waiting is an act too: one leans, looks out, thinks.
 * Every act is something that this place, the people in sight or the own things allow. Who does which one comes from the
 * own needs, nature and worries, and from how much of it there was just now. */
export interface Waiting { goal: string; act: string; drive: Drive; why: [fact: string, points: number][] }
interface Here { spot: string; shop: boolean; others: number; items: readonly { label: string }[]; needs: Needs; worried: boolean }
export function waitingActs({ spot, shop, others, items, needs, worried }: Here, p: Persona): Waiting[] {
  const till = /checkout|till|counter/i.test(spot), flask = items.map(i => /\b(?:thermos|flask|water bottle)\b/i.exec(i.label)?.[0]).find(Boolean);
  const acts: Waiting[] = [
    { goal: "free/wait/lean", act: till ? "lean on the counter" : shop ? "lean on the shelf" : "sit and wait", drive: "tiredness", why: [["a long time on my feet", 1.6 * needs.tiredness]] },
    { goal: "free/wait/street", act: "look out at the street", drive: "curiosity", why: [["what goes on outside", p.openness]] },
    { goal: "free/wait/think", act: "think something over", drive: "curiosity", why: [worried ? ["something is on my mind", 1.8] : ["time to think", .8 - .6 * p.sociability]] },
  ];
  if (shop && others) acts.push({ goal: "free/wait/people", act: "watch the people in the shop", drive: "curiosity", why: [["people are here", 1.4 * p.sociability]] });
  if (flask) acts.push({ goal: "free/wait/drink", act: "drink from the " + flask.toLowerCase(), drive: "comfort", why: [["something warm of my own", .2]] });
  return acts;
}
/** At a post with something open to do while waiting, nobody just stands there without a thought. */
export function waitsWithAnAct<T extends { verb: string; goal: string; why?: unknown }>(legal: T[]) {
  if (legal.some(o => o.goal.startsWith("free/wait/"))) for (let i = legal.length - 1; i >= 0; i--) if (legal[i]!.verb === "wait" && !legal[i]!.why) legal.splice(i, 1);
}
/** What this person is waiting for, in the own words of a wait. */
export function waitingFor(place: WorldPlace | undefined, { busy, listening, post }: { busy: boolean; listening: boolean; post: boolean }) {
  return busy ? "finish current work" : listening ? "listen for reply" : place && post ? "on duty at " + place.name : place?.kind !== "home" ? "watch for activity" : "short rest";
}
