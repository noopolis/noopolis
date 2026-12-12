// Who meets whom in a tick. Someone arriving in a stair or the courtyard talks to up to 3 people already there or
// arriving with them, picked by a seeded draw; someone joining the Dia queue talks to the resident just ahead, if that
// resident joined at most two ticks earlier (otherwise strangers stand between them); members of a flat at home meet at
// lunch and dinner. A pair meets once per tick and once per stay together.
import { drawUnitForStream } from "../population/sha256.ts";
import type { RumorBuilding } from "./building.ts";
import type { RumorChannel } from "./config.ts";
import { placeOf, type RumorSchedule } from "./schedule.ts";

export interface RumorEncounter { readonly a: number; readonly b: number; readonly channel: RumorChannel }

const TALK_CAP = 3, LINE_GAP = 2;

/** The encounters of tick `t`, in a fixed order. */
export function rumorEncounters(building: RumorBuilding, schedule: RumorSchedule, t: number, seed = ""): RumorEncounter[] {
  const out: RumorEncounter[] = [], seen = new Set<string>();
  const meet = (a: number, b: number, channel: RumorChannel): void => {
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    if (a === b || seen.has(key)) return;
    seen.add(key);
    out.push({ a: Math.min(a, b), b: Math.max(a, b), channel });
  };
  const arrived = (who: number): boolean => t === 0 || placeOf(schedule, t - 1, who) !== placeOf(schedule, t, who);
  for (const place of ["stair-a", "stair-b", "courtyard"] as const) {
    const here: number[] = [];
    for (let who = 0; who < schedule.people; who++) if (placeOf(schedule, t, who) === place) here.push(who);
    for (const who of here) {
      if (!arrived(who)) continue;
      const others = here.filter((o) => o !== who)
        .map((o) => ({ o, d: drawUnitForStream(`${seed}|talk|${t}|${who}|${o}`) })).sort((x, y) => x.d - y.d);
      for (const { o } of others.slice(0, TALK_CAP)) meet(who, o, place);
    }
  }
  // The queue: the order people joined it, ties by resident order.
  const joined = new Map<number, number>();
  for (let who = 0; who < schedule.people; who++) {
    if (placeOf(schedule, t, who) !== "line") continue;
    let since = t;
    while (since > 0 && placeOf(schedule, since - 1, who) === "line") since--;
    joined.set(who, since);
  }
  for (const [who, since] of joined) {
    if (since !== t) continue;
    let ahead = -1, aheadSince = -1;
    for (const [other, otherSince] of joined) {
      if (other === who || otherSince > t || (otherSince === t && other > who)) continue;
      if (otherSince > aheadSince || (otherSince === aheadSince && other > ahead)) { ahead = other; aheadSince = otherSince; }
    }
    if (ahead >= 0 && t - aheadSince <= LINE_GAP) meet(who, ahead, "line");
  }
  if (schedule.meals.includes(t)) for (const flat of building.flats) {
    const home = flat.members.filter((m) => placeOf(schedule, t, m) === "home");
    for (let i = 0; i < home.length; i++) for (let j = i + 1; j < home.length; j++) meet(home[i] ?? 0, home[j] ?? 0, "home");
  }
  return out;
}
