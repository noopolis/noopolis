import { checkpoint } from "./personal-checkpoint.ts";
import type { World } from "./society-world.ts";
import type { Option } from "./personal-choice.ts";
import { inUse, type InUse } from "./society-servings.ts";

const COMMON = new Set("a an and are at first for from has have hand hands here in into is it more need no nobody not of on one or our out put some something that the their them there they thing things this to up with you your".split(" "));
const wordsOf = (text: string) => text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().match(/[\p{L}\d]+/gu) ?? [];
/** "draw" is about a drawing book, and "pencil" about pencils. */
const same = (a: string, b: string) => a === b || (a.length > 3 && b.startsWith(a)) || (b.length > 3 && a.startsWith(b));

/** What this person sees and holds right now, one short line each. Nothing here knows more than they do. */
function inView(world: World, id: string) {
  const { things, holding, people } = world.wakeInput(id, { reach: [], posts: [], messages: 0 });
  return [...things, ...holding.map(h => "holding " + h), ...people.map(p => p.name + " " + p.at),
    ...[...world.workInSight(id).exclusive].map(thing => thing + " in use"), "in the " + (world.zoneOf(id) ?? "open")];
}

/** Before rule 25. An act the world refused stays off the list until this person sees, holds or hears something new about
 * the reason. Only a door found occupied allows a later fresh check without news. */
export function refusedByWords(id: string) {
  const held = new Map<string, { goal: string; act: string; why: string; about: string[]; seen: string; at: number; retryAt?: number; from?: string | undefined; inUse?: InUse | undefined }>();
  const key = (o: Option) => JSON.stringify([o.verb, Object.entries(o.params).sort(), o.speech?.act, o.speech?.topic, o.speech?.fact]).replace(/ for \d+ min/, "");
  const concerns = (about: readonly string[], text: string) => wordsOf(text).some(w => about.some(a => same(a, w)));
  // A note such as "made 4m ago" grows older by itself. That is not news.
  const seen = (about: readonly string[], lines: readonly string[]) => lines.filter(l => concerns(about, l)).map(l => l.replace(/\d+ ?(?:s|m|min|h)\b/g, "")).sort().join("\n");
  return {
    clock: checkpoint({ held }, () => ({}), () => {}),
    note(world: World, o: Option, why: string, comfort = 0) {
      const about = [...new Set(wordsOf(why + " " + (o.params.to ?? "")))].filter(w => !COMMON.has(w));
      const busy = o.params.thing ? inUse(world, id, o.params.thing) : undefined;
      const door = o.verb === "go" && o.params.to === "bathroom" && why.startsWith("The bathroom door is shut.");
      held.set(key(o), { ...(door && { retryAt: world.seconds() + Math.ceil(300 - 180 * comfort) }), ...(busy && { inUse: busy }), goal: o.goal, act: [o.verb, ...Object.values(o.params)].join(" "), why, about, seen: seen(about, inView(world, id)), at: world.seconds(),
        // From another place the same trip can work.
        ...(o.verb === "go" && o.finish && { from: world.placeOf(id)?.id }) });
    },
    /** What is left to choose from, and the reasons that still stand. */
    open(world: World, legal: readonly Option[]) {
      if (!held.size) return { legal: [...legal], refused: [] };
      const lines = inView(world, id), heard = world.of(id).heard, here = new Set(legal.map(key));
      // Another room shows other things, so what is in view counts only where the act is possible.
      const released = (r: { inUse?: InUse | undefined }) => r.inUse && inUse(world, id, r.inUse.thing)?.taskId !== r.inUse.taskId;
      for (const [act, r] of held) {
        if (r.retryAt !== undefined) {
          if (world.seconds() >= r.retryAt) held.delete(act);
          continue;
        }
        if ((here.has(act) && released(r)) || (r.from && r.from !== world.placeOf(id)?.id) || heard.some(l => l.band === "clear" && (l.untilSec ?? 0) <= world.seconds() && (l.untilSec ?? 0) > r.at && concerns(r.about, l.text)) || (here.has(act) && seen(r.about, lines) !== r.seen)) held.delete(act);
      }
      const goals = new Set([...held.values()].map(r => r.goal));
      return { legal: legal.filter(o => !held.has(key(o)) && !(o.verb === "go" && !o.finish && goals.has(o.goal))),
        refused: [...held.values()].map(({ act, why, inUse }) => ({ act, why, ...(inUse && { inUse: { thing:inUse.thing, by:inUse.by, taskId:inUse.taskId } }) })) };
    },
  };
}
