import { packageLabel, pantryStaple, type Item } from "@noopolis/model";
import type { Option } from "./personal-choice.ts";
import { handsFull } from "./society-carrying.ts";
import { homePropNames } from "./society-home-rooms.ts";
import { pantryNeeds } from "./society-pantry.ts";
import { portable } from "./society-portable.ts";
import { canPrepare, inUse, isPlate, seats } from "./society-servings.ts";
import { basketTotal } from "./society-shop-checkout.ts";
import type { World } from "./society-world.ts";

/** One thing an act depends on, in the world's own terms: which object, at which place, in which state. */
export interface Blocker {
  object: string;
  place: string;
  /** Its state as this person sees it now. Undefined when it is out of sight. */
  state: (world: World) => string | undefined;
  /** Whether a name somebody says means this object. */
  named: (label: string) => boolean;
}

const HERE = "here", MISSING = "missing";
type Portable = ReturnType<World["propContext"]>;
const held = (label: string): Item => ({ id: "", kind: "tool", label, count: 1 });
const supply = (object: string, is: (item: Item) => boolean, have: (context: Portable) => boolean) => ({ object, is, have });
const PAPER = supply("paper", portable.paper, c => c.paper.length > 0), PENCILS = supply("pencils", portable.drawingTool, c => c.drawing.length > 0);
const SUPPLIES: Readonly<Record<string, readonly ReturnType<typeof supply>[]>> = {
  draw: [PAPER, PENCILS], sketch: [PAPER, PENCILS],
  read: [supply("book", portable.readable, c => c.books.length > 0)],
  "use laptop": [supply("laptop", portable.laptop, c => c.laptops.length > 0)],
  "cut cardboard": [supply("cardboard", portable.cardboard, c => c.cardboard.length > 0), supply("scissors", portable.shears, c => c.scissors)],
};

const plain = (text: string) => text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().trim();
const one = (word: string) => word.replace(/(?<=\w{3})s$/, "");
/** "pencils" means the colored pencils, and "a pencil" too. */
const sameItem = (label: string, item: string) => {
  const [a, b] = [plain(label), plain(item)], staple = pantryStaple(item);
  return one(a) === one(b) || one(a) === one(b.split(" ").at(-1) ?? "") || (!!staple && pantryStaple(label) === staple);
};
const oneOf = (names: readonly string[]) => (label: string) => names.some(name => one(plain(name)) === one(label));
// A note such as "made 4m ago" grows older by itself. That is not news.
const ageless = (line: string) => line.replace(/\d+ ?(?:s|m|min|h)\b/g, "");

/** The food an action takes. Any one of these is enough. */
function food(world: World, id: string, action: string, place: string): Blocker[] {
  const plainAction = action.replace(/ \d+ portions$/, ""), broad = !plainAction.startsWith("make ");
  const meant = (staple: string, label: string) => staple === "prepared" ? label === "meal" || isPlate({ label, use: "eat" }) : pantryStaple(label) === staple;
  return pantryNeeds(plainAction).map(staple => ({ object: staple, place,
    named: label => meant(staple, label) || broad && /^(?:food|groceries|snacks?)$/.test(label),
    state: w => {
      const enough = canPrepare(w, id, action)
        ?? ([...w.targets(id).fields["take.item"] ?? [], ...w.of(id).items.map(packageLabel)].some(label => meant(staple, plain(label))) || undefined);
      return enough === undefined ? undefined : enough ? HERE : MISSING;
    } }));
}

function thing(world: World, id: string, o: Option, place: string): Blocker {
  const name = o.params.thing ?? "", item = /^restock (.+)$/.exec(o.params.action ?? "")?.[1];
  // A kettle is also called by what comes out of it, but somebody who talks about coffee does not mean the kettle.
  const names = homePropNames(name).filter(alias => !pantryStaple(alias));
  return { object: item ?? name, place, named: label => oneOf(names)(label) || !!item && sameItem(label, item),
    state: w => {
      const busy = inUse(w, id, name), seat = seats(w, id).find(s => s.thing === name);
      if (busy) return "used by " + busy.by;
      if (seat && !seat.free && !seat.takenBy.includes(id)) return "taken";
      const entry = w.wakeInput(id, { reach: [], posts: [], messages: 0 }).things.find(line => line === name || line.startsWith(name + ":") || line.startsWith(name + " ("));
      return entry && ageless(entry);
    } };
}

/** Everything the act depends on that the world can tell apart. The last one is always the object of the act itself. */
function needs(world: World, id: string, o: Option): Blocker[] {
  const here = world.placeOf(id), place = here?.id ?? "", to = o.params.to ?? "", item = o.params.item ?? "";
  const hands: Blocker = { object: "my hands", place, named: () => false, state: w => handsFull(w.of(id)) ? "full" : HERE };
  if (o.verb === "use") return [
    ...(here?.kind === "home" ? food(world, id, o.params.action ?? "", place) : []),
    ...(SUPPLIES[o.params.action ?? ""] ?? []).map(({ object, is, have }): Blocker => ({ object, place,
      named: label => is(held(label)), state: w => have(w.propContext(id)) ? HERE : MISSING })),
    ...(o.params.action === "pour cup" ? [hands] : []), thing(world, id, o, place)];
  if (o.verb === "take") return [hands, { object: item, place, named: label => sameItem(label, item), state: w => {
    if (portable.laptop(held(item)) && w.propContext(id).laptopBusy) return "in use";
    const from = [...w.offers.filter(x => x.to === id).map(x => ({ by: x.from, item: x.item })), ...w.left.filter(x => x.place === place).map(x => ({ by: x.spot, item: x.item }))]
      .filter(x => packageLabel(x.item) === item).map(x => [x.by, x.item.id, x.item.count].join("/"));
    return w.targets(id).fields["take.item"]?.includes(item) ? ["here", ...from].join(" ") : undefined;
  } }];
  const person = [...world.handles].find(([, handle]) => "@" + handle === to)?.[0];
  if (person) return [{ object: world.nameOf(person), place, named: oneOf([world.nameOf(person)]),
    state: w => !w.nextTo(id, person) ? "away" : handsFull(w.of(person)) ? "hands full" : HERE }];
  const target = world.places.get(o.goal.startsWith("visit/") ? o.goal.slice(6) : "") ?? [...world.places.values()].find(p => p.name === to);
  const way: Blocker = { object: to || o.verb, place: target?.id ?? place, state: () => HERE,
    named: oneOf([to, ...(target ? [target.name, target.label, ...(world.isStaff(id, target) ? ["work"] : [])] : [])].filter(Boolean).map(plain)) };
  const floor = world.shopFloor(here);
  return [...(floor ? [{ ...hands, object: "my basket", state: (w: World) => basketTotal(w.shopFloor(w.placeOf(id)) ?? floor, id) > 0 ? "unpaid" : HERE }] : []),
    ...(target ? [{ ...way, state: (w: World) => w.refusal(id, target.id) ? "closed" : HERE }] : []), way];
}

type Was = { object: string; place: string; was: string; known: boolean };
/** What stood in the way of a refused act. When the world shows nothing, it is the object itself, for a reason nobody can see.
 * `before` are the objects as they were saved with an earlier look at the same act. */
export function blockers(world: World, id: string, o: Option, before?: readonly Was[]) {
  if (before) {
    const all = needs(world, id, o);
    return before.flatMap(({ object, place, was, known }) => all.filter(need => need.object === object).slice(0, 1).map(need => ({ ...need, place, was, known })));
  }
  const all = needs(world, id, o).map(need => ({ need, was: need.state(world) })), own = all.at(-1);
  const known = all.slice(0, -1).filter(({ was }) => was !== HERE).map(({ need, was = MISSING }) => ({ ...need, was, known: true }));
  return known.length || !own ? known : [{ ...own.need, was: own.was ?? MISSING, known: own.was === undefined || /^(?:used by|taken|in use|away|hands full)/.test(own.was) }];
}
export type Blocked = ReturnType<typeof blockers>[number];

const NOT = /\b(?:no|not|none|never|nothing|nobody|without|(?:ran |run )?out of|ran out|gone|empty|finished|used up|missing|shut|closed|broken|busy|occupied|taken|full(?! of)|needs?|wants?)\b|n['’]t\b/g;
const BROUGHT = /\b(?:bought|brought|got|getting|picked|from)\b/;

/** Whether this line says that the object is there again. Words count only as names of objects and places, and as yes or no.
 * A question or a wish says nothing about the world. "No longer closed" says open. */
export function tells(world: World, place: string, b: Blocked, line: string): boolean {
  for (const sentence of plain(line).match(/[^.!?]+[.!?]*/g) ?? []) {
    if (sentence.includes("?")) continue;
    for (const clause of sentence.split(/[,;:]|\b(?:but|and|so)\b/)) {
      const words = clause.replace(/\b(?:hey|hi|hello|thanks|cheers|sorry|morning|sure|yes) mate\b/, "").match(/[\p{L}\d]+/gu) ?? [];
      const says = (means: (label: string) => boolean) => words.some((_, at) => [1, 2, 3, 4].some(n => at + n <= words.length && means(words.slice(at, at + n).join(" "))));
      if (words.length < 2 || !says(b.named) || (clause.match(NOT)?.length ?? 0) % 2) continue;
      const elsewhere = [...world.places.values()].some(p => p.id !== place && p.id !== b.place && says(oneOf([plain(p.name)])));
      if (!elsewhere || BROUGHT.test(clause)) return true;
    }
  }
  return false;
}
