import { checkpoint } from "./personal-checkpoint.ts";
// Dishes that stand around, as one person sees them. Whether they do something about it is their own matter: how much order means to them,
// how tired they are, whose dishes these are and whose home it is. Nobody knows here what another person means to do.
import { CARRY, WASH, dishesSeen } from "./society-dishes.ts";
import { relationTo } from "./personal-expression.ts";
import type { AgentMindSpec } from "./society-bodies.ts";
import type { Persona } from "./personal-types.ts";
import type { World } from "./society-world.ts";

export interface DishWork { room: string; label: string; seconds: number; why: [fact: string, points: number][] }

export function dishWork(spec: AgentMindSpec, p: Persona, draw: (key: string) => number) {
  const { id } = spec, child = (spec.age ?? 18) < 13, pace = .75 + .5 * draw("dishes/pace");
  /** Rooms where I last saw dishes of my own. Somebody may have cleared them since, which I find out when I go there. */
  const left = new Map<string, number>();
  const notice = (world: World, room: string, tiredness: number): DishWork | undefined => {
    const seen = dishesSeen(world, id), own = seen.filter(d => d.of === id).length, home = world.placeOf(id)?.id === spec.home;
    if (own && home) left.set(room, own); else left.delete(room);
    const tired: [string, number] = ["tired", -1.3 * tiredness];
    if (!seen.length) {
      const back = child ? undefined : [...left.keys()][0];
      return back && home ? { room: back, label: WASH, seconds: 0, why: [["my own dishes", .4 + 1.2 * p.diligence], tired] } : undefined;
    }
    // Somebody is at it. I see that.
    if (world.workInSight(id).entries.some(e => e.agent !== id && (e.action === WASH || e.action === CARRY))) return;
    const mine = seen.find(d => relationTo(spec, d.of) === "child"), other = seen.find(d => d.of !== id && d !== mine), name = (who: string) => world.nameOf(who).split(" ")[0]!;
    const whose: [string, number][] = [...own ? [["my own dishes", .4 + 1.2 * p.diligence] as [string, number]] : [], ...mine ? [["dishes of my child " + name(mine.of), .2 + p.diligence] as [string, number]] : [],
      ...other ? [["dishes of " + name(other.of), 1.6 * p.diligence - .9] as [string, number]] : []];
    const why = [whose.sort((a, b) => b[1] - a[1])[0]!, tired];
    if (seen.length > 1) why.push(["they pile up", Math.min(1, .2 * (seen.length - 1)) * 1.5 * p.diligence]);
    if (child) why.push(["the grown-ups do that", -2.5]);
    if (!home) why.push(["I am a guest here", -1.2]);
    const wash = room === "kitchen";
    return { room, label: wash ? WASH : CARRY, seconds: Math.round(wash ? pace * Math.min(900, 80 + 55 * seen.length) : 60 + 8 * seen.length), why };
  };
  return Object.assign(notice,{clock:checkpoint({left},()=>({}),()=>{})});
}
