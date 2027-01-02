import type { World } from "./society-world.ts";
import type { Option, PersonalFacts, Persona } from "./personal-types.ts";
import { outdoorSeconds } from "./society-outdoor.ts";

export function outdoorPastime(w: World, id: string, p: Persona, menu: ReturnType<World["targets"]>,
  due: PersonalFacts["due"], add: (o: Option) => void) {
  if (w.activeTasks.has(id) || w.fixed(id) || w.offers.some(o => o.from === id)) return;
  const me = w.of(id), now = w.seconds();
  for (const action of menu.dependent?.["use.action"]?.options.surroundings ?? []) {
    const stretch = action === "stretch";
    if (!stretch && action !== "watch the surroundings") continue;
    const rest = stretch ? 3600 : 2400 * (2 - p.openness);
    const requiresSec = outdoorSeconds(action, w.walkMps(id), now);
    if (now - (me.finished?.get(action) ?? -Infinity) < rest || due && due.seconds < requiresSec) continue;
    add({verb: "use", params: {thing: "surroundings", action}, goal: action, drive: stretch ? "comfort" : "curiosity", requiresSec, finish: true});
  }
}
