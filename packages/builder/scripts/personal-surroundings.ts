import { reachOf, spotDistance } from "@noopolis/model";
import { jobs, customers } from "./society-work-stock.ts";
import { seats, servings } from "./society-servings.ts";
import type { World } from "./society-world.ts";
import type { Nearby, Option, PersonalFacts } from "./personal-types.ts";

export function surroundings(w: World, id:string): Nearby {
  // The clerk knows the aisle signs. A visible gap motivates checking the reserve when acting.
  const place = w.placeOf(id);
  const aisles = place && w.isStaff(id,place) ? w.shopFloor(place)?.sections.filter(s=>s.id !== "checkout").map(s=>s.name) : undefined;
  const work = jobs(w,id,true).map(({thing,action,item,have,seconds})=>({thing,action,item,have,seconds}));
  return { jobs:work, aisles:aisles ?? [], guests:customers(w,id).map(({at})=>({at})), servings:servings(w,id), seats:seats(w,id) };
}

/** Only an actual option can have an effect. Stock behind the shop does not reveal the condition of a shelf. */
export function localDuties(nearest: Nearby, room:string, choices: readonly string[], uses: Readonly<Record<string, readonly string[]>>,
  recent: PersonalFacts["recent"], fixed: boolean): Option[] {
  const options: Option[] = [];
  for (const j of nearest.jobs) {
    if (!uses[j.thing]?.includes(j.action)) continue;
    options.push({ verb:"use", params:{ thing:j.thing, action:j.action }, goal:"work/" + j.item,
      drive:"duty", finish:true, requiresSec:j.seconds, motive:j.have ? "replenish " + j.item : "out of " + j.item });
  }
  for (const action of uses.shelf ?? []) if (action.startsWith("restock ") && !nearest.jobs.some(j => j.action === action))
    options.push({verb:"use",params:{thing:"shelf", action},goal:"work/" + action,drive:"duty",finish:true,motive:"gap on the shelf"});
  if (fixed || !nearest.aisles.length) return options;
  const waiting = nearest.guests.some(g => g.at === "checkout");
  if (room !== "checkout" && waiting && choices.includes("checkout")) {
    options.push({ verb:"go", params:{to:"checkout"}, goal:"serve", drive:"duty", finish:true, motive:"customer at checkout" });
    return options;
  }
  if (waiting || options.length) return options;
  const visited = recent.filter(r => r.ok && r.goal.startsWith("inspect/"));
  const homeward = room !== "checkout" && visited.length && choices.includes("checkout");
  if (homeward) {
    options.push({ verb:"go",params:{to:"checkout"},goal:"return",drive:"duty",finish:true,motive:"return to the till" });
  } else if (!visited.length) {
    for (const to of nearest.aisles) {
      if (choices.includes(to) && to !== room)
        options.push({verb:"go",params:{to},goal:"inspect/" + to,drive:"duty",finish:true,motive:"check shelf before restocking"});
    }
  }
  return options;
}

export function mealAtHand(nearest: Nearby) {
  return nearest.servings.find(s => s.kind === "meal" && s.portions > 0);
}
export function readyDrink(nearest: Nearby, beverage: string) {
  return nearest.servings.find(s => s.kind === "drink" && s.item === beverage && s.portions > 0);
}

export function inReach(world: World, id: string, other: string) {
  const place = world.placeOf(id);
  return !!place && other !== id && world.inSight(id, other) && !world.sleeping(other)
    && (place.kind === "home" ? world.roomOf(id) === world.roomOf(other)
      : spotDistance(world.earshot(id), world.earshot(other)) <= reachOf("normal", 1, place.setup.quiet));
}
