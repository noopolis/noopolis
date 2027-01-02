import { checkpoint, type Checkpoint } from "./personal-checkpoint.ts";
import type { World } from "./society-world.ts";
import type { Option, PersonalFacts } from "./personal-choice.ts";
import { blockers, tells, type Blocked } from "./personal-blockers.ts";
import { inUse, type InUse } from "./society-servings.ts";
import { refusedByWords } from "./personal-refusals-words.ts";

interface Refused { option: Option; why: string; at: number; about: Blocked[]; inUse?: InUse | undefined; retryAt?: number | undefined; from?: string | undefined }

/** A refused act as it is saved: what the world shows of an object is read again from the act. */
type Saved = Omit<Refused, "about"> & { about: Pick<Blocked, "object" | "place" | "was" | "known">[] };

interface Kept {
  clock: Checkpoint;
  note(world: World, o: Option, why: string, comfort?: number): void;
  open(world: World, legal: readonly Option[]): { legal: Option[]; refused: NonNullable<PersonalFacts["refused"]>[number][] };
}

/** What a person keeps of refused acts, as the rules of the run say. */
export function refusedActs(id: string): Kept {
  let kept: Kept | undefined, saved = checkpoint({ held: [] }, () => ({}), () => {}).save();
  // The rules are known with the world, and a saved morning comes before the first look at it.
  const of = (world: World): Kept => {
    if (kept) return kept;
    kept = world.changes.blockers ? byObject(id) : refusedByWords(id);
    kept.clock.load(saved);
    return kept;
  };
  return { clock: { save: () => kept?.clock.save() ?? saved, load(text) { saved = text; kept = undefined; } },
    note: (world, ...rest) => of(world).note(world, ...rest), open: (world, legal) => of(world).open(world, legal) };
}

/** An act the world refused stays off the list until this person sees or hears that the object in the way has changed.
 * Only a door found occupied allows a later fresh check without news. */
function byObject(id: string): Kept {
  const held = new Map<string, Refused>(), rows: [string, Saved][] = [];
  const key = (o: Option) => JSON.stringify([o.verb, Object.entries(o.params).sort(), o.speech?.act, o.speech?.topic, o.speech?.fact]).replace(/ for \d+ min/, "");
  // A trip starts from a place, and a walk inside from a room. From somewhere else the same way can work.
  const start = (world: World, trip: boolean) => trip ? world.placeOf(id)?.id : world.zoneOf(id);
  const changed = (world: World, r: Refused) => r.about.some(b => {
    const now = b.state(world);
    return now !== undefined && now !== b.was;
  });
  const told = (world: World, r: Refused) => world.of(id).heard.some(l => l.band === "clear" && (l.untilSec ?? 0) <= world.seconds() && (l.untilSec ?? 0) > r.at
    && r.about.some(b => tells(world, world.placeOf(id)?.id ?? "", b, l.text)));
  const wake = (world: World): void => {
    for (const [act, r] of rows.splice(0)) {
      const now = blockers(world, id, r.option, r.about);
      held.set(act, { ...r, about: now, ...(r.inUse && { inUse: { ...r.inUse, taskId: "before/" + r.inUse.taskId } }) });
    }
  };
  return {
    clock: { save: () => checkpoint({ held: [...held].map(([act, r]) => [act, { ...r, about: r.about.map(({ object, place, was, known }) => ({ object, place, was, known })) }]) }, () => ({}), () => {}).save(),
      load(text) { held.clear(); checkpoint({ held: rows }, () => ({}), () => {}).load(text); } },
    note(world: World, o: Option, why: string, comfort = 0) {
      const door = o.verb === "go" && o.params.to === "bathroom" && why.startsWith("The bathroom door is shut.");
      wake(world);
      held.set(key(o), { option: o, why, at: world.seconds(), about: blockers(world, id, o),
        inUse: o.params.thing ? inUse(world, id, o.params.thing) : undefined,
        retryAt: door ? world.seconds() + Math.ceil(300 - 180 * comfort) : undefined,
        from: o.verb === "go" ? start(world, o.finish) : undefined });
    },
    /** What is left to choose from, and the reasons that still stand. */
    open(world: World, legal: readonly Option[]) {
      wake(world);
      if (!held.size) return { legal: [...legal], refused: [] };
      const here = new Map(legal.map(o => [key(o), o]));
      for (const [act, r] of held) {
        // Another room shows other things, so what is in view counts only where the act is possible.
        const possible = here.get(act), moved = r.from && possible && r.from !== start(world, possible.finish);
        if (r.retryAt !== undefined ? world.seconds() >= r.retryAt : moved || possible && changed(world, r) || told(world, r)) held.delete(act);
      }
      const goals = new Set([...held.values()].map(r => r.option.goal));
      return { legal: legal.filter(o => !held.has(key(o)) && !(o.verb === "go" && !o.finish && goals.has(o.goal))),
        refused: [...held.values()].map(({ option: o, why, about, inUse }) => ({ act: [o.verb, ...Object.values(o.params)].join(" "), why,
          about: about.map(({ object, place, was, known }) => ({ object, place, state: known ? was : "unknown" })),
          ...(inUse && { inUse: { thing: inUse.thing, by: inUse.by, taskId: inUse.taskId } }) })) };
    },
  };
}
