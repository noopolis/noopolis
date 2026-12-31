import { groceryWalk, GROCERY_XY } from "@noopolis/model";
import { inspectShopSection, shopSectionCoords, type ShopFloor, type ShopSection } from "./society-shop-browse.ts";
import type { World, WorldPlace } from "./society-world.ts";

export interface ShopHooks {
  onSpot?: (agent: string, place: string, room: string) => void;
  onInspect?: (agent: string, memoryLine: string) => void;
  onShopSense?: (agent: string, placeName: string, sectionName: string, stocked: readonly string[], empty: readonly string[], moved: readonly { label: string; category: string; from: string }[]) => void;
}

type Options = ShopHooks & {
  world: World;
  acted: (agent: string, text: string) => void;
  wake: (agent: string, why: string) => void;
};

/** Travel commits now. Only arrival reveals the shelf, customers and stock
 * at that time. Neither the walk nor a distant request moves a companion. */
export function walkAisle(options: Options, id: string, place: WorldPlace, floor: ShopFloor, section: ShopSection) {
  const { world } = options;
  const person = world.of(id), origin = person.spot;
  const from = shopSectionCoords(floor, origin) ?? GROCERY_XY.entrance;
  const { seconds } = groceryWalk(from, section.xy);
  const passing = "on the way to " + section.name;

  function reach() {
    Object.assign(person, { spot: section.name, since: world.time(), outside: false, sitting: false });
    world.log("spot", { agent: id, place: place.id, spot: section.name });
    options.onSpot?.(id, place.id, section.name);
    const present = [...world.state.keys()].filter(other => other !== id && world.nextTo(id, other));
    for (const other of present) options.wake(other, "entered aisle");
    const view = inspectShopSection(place.name, section, world.minute());
    if (!world.isStaff(id, place) && section.id !== "checkout") {
      if (view.moved.length || view.empty.length) {
        const facts = view.moved.map(m => m.label + " moved from " + m.from);
        if (view.empty.length) facts.push("out of stock: " + view.empty.join(", "));
        options.onInspect?.(id, place.name + ", " + section.name + " — " + facts.join("; ") + ".");
      }
      options.onShopSense?.(id, place.name, section.name, view.stocked, view.empty, view.moved);
    }
    return "At " + section.name + ". " + view.text + (present.length ? " Here: " + present.map(world.nameOf).join(", ") + "." : "");
  }

  if (!seconds) return reach();
  world.offers = world.offers.filter(o => o.from !== id && o.to !== id);
  Object.assign(person, { spot: passing, since: world.time(), outside: false, sitting: false });
  world.roomWalks.set(id, {
    start: world.seconds(), seconds, from, to: section.xy, destination: section.name,
    active: () => world.placeOf(id) === place && person.spot === passing && !world.sleeping(id),
    settle(cancelled) {
      if (!cancelled) world.notify(id, reach(), "browsing");
      else if (world.placeOf(id) === place && person.spot === passing) {
        person.spot = origin;
        if (origin) options.onSpot?.(id, place.id, origin);
      }
    },
  });
  world.log("spot", { agent: id, place: place.id, spot: passing, aisleTo: section.name, walkSec: seconds });
  options.onSpot?.(id, place.id, passing);
  options.acted(id, "walks to " + section.name);
  return "You start walking to " + section.name + ". About " + seconds + "s to get there.";
}
