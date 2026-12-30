// The dressed Romans of the Colosseum: finished bodies in the dress of a rank, each with several heads. The building hands
// over its house; until their file is in, everybody there keeps the old figure. Only the building's own chunk loads this.
import { packInk } from "./choice.ts";
import type { Choice, Library } from "./frame.ts";
import type { LibraryPerson, Triple } from "./pack.ts";
import { guest } from "./gate.ts";
import { framesOf, type HouseFrame } from "./house-frame.ts";

/** Wool as it grows and the dyes of the time, linear: never pure white. */
const WOOL = { undyed: [.37, .30, .205], pale: [.53, .475, .375], cream: [.47, .405, .295], ochre: [.33, .19, .065], brown: [.13, .078, .045], umber: [.075, .048, .032], grey: [.085, .08, .075], madder: [.21, .05, .033], woad: [.075, .105, .15], purple: [.085, .012, .05] } as const satisfies Record<string, Triple>;
type Wool = keyof typeof WOOL;
/** The body, the main cloth and the second one: stripe, trim or mantle. */
interface Look { readonly body: string; readonly upper: readonly Wool[]; readonly lower?: readonly Wool[] }
export const ROMANS = {
  senator: { body: "toga", upper: ["pale"], lower: ["purple"] },
  knight: { body: "toga", upper: ["pale", "cream"], lower: ["pale"] },
  citizen: { body: "toga", upper: ["cream", "undyed", "cream", "pale", "undyed"], lower: ["pale"] },
  elder: { body: "elder", upper: ["ochre", "madder", "undyed", "woad"], lower: ["umber"] },
  belted: { body: "belted", upper: ["undyed", "brown", "grey", "ochre"], lower: ["umber", "madder"] },
  poor: { body: "belted", upper: ["brown", "grey", "umber", "brown", "undyed"], lower: ["umber"] },
  worker: { body: "work", upper: ["grey", "brown", "umber"] },
  matron: { body: "palla", upper: ["cream"], lower: ["umber", "undyed"] },
  dyed: { body: "palla", upper: ["pale", "undyed"], lower: ["madder", "woad", "ochre"] },
  dress: { body: "dress", upper: ["undyed", "cream", "ochre"], lower: ["woad", "madder"] },
} as const satisfies Record<string, Look>;
export type RomanLook = keyof typeof ROMANS;
/** Black, brown, chestnut and gone grey; and how much lighter or darker the skin is than the head was made. */
const HAIR: readonly Triple[] = [[.020, .013, .009], [.045, .026, .015], [.095, .050, .022], [.21, .19, .165]], SKIN = [.84, 1, 1.18];
export const TINTS = HAIR.length * SKIN.length;

let library: Library | undefined, asked = false, holds = false;
/** The heads of a body, once the file is in. */
const headsOf = (body: string): readonly LibraryPerson[] => library!.data.persons.filter(({ id }) => id.startsWith(`roman-${body}-`));

/** Asks for the file; whether it is in. `again` draws once it is. */
export function romansIn(again: () => void): boolean {
  if (!asked) { asked = true; void load().then(again); }
  return !!library;
}
/** The heads that go with a dress, and the body they share. */
export const headsFor = (look: RomanLook): { readonly group: string; readonly count: number } => { const group = ROMANS[look].body; return { group, count: headsOf(group).length }; };

const times = ([r, g, b]: Triple, k: number): Triple => [r * k, g * k, b * k], ratio = (goal: number, made: number): number => Math.min(4, goal / Math.max(made, .004));
const ink = (goal: Triple, made: Triple): number => packInk([ratio(goal[0], made[0]), ratio(goal[1], made[1]), ratio(goal[2], made[2])]);
const pick = <T>(list: readonly T[], roll: number): T => list[Math.min(list.length - 1, Math.floor(roll * list.length))]!;

/** Somebody of a dress, a head and its colours. `rolls`: main cloth, second cloth, size and time, 0 to 1. */
export function romanOf(look: RomanLook, head: number, tint: number, [cloth, trim, size, time]: readonly [number, number, number, number]): Choice {
  const l: Look = ROMANS[look], person = headsOf(l.body)[head]!, tone = SKIN[tint % SKIN.length]!;
  // The old stay grey, whatever the colour.
  const old = person.kind.includes("o"), hair = old ? HAIR[3]! : HAIR[Math.floor(tint / SKIN.length)]!, shade = old ? .6 + .16 * Math.floor(tint / SKIN.length) : 1, wool = WOOL[pick(l.upper, cloth)], worn = .9 + .2 * ((cloth * 7.3) % 1);
  return { person, carry: "none", size: .955 + .08 * size, offset: time * 40, inks: [packInk([tone, tone * (tone > 1 ? .985 : 1), tone * (tone > 1 ? .96 : 1)]), ink(times(hair, shade), person.hair),
    ink(times(wool, worn), person.upper), l.lower ? ink(WOOL[pick(l.lower, trim)], person.lower) : packInk([1, 1, 1])] };
}

/** Hands over the house as this frame shows it; whether it is drawn, so nobody else has to stand in. */
export function seatRomans(house: HouseFrame): boolean {
  if (library) { framesOf.set(house.walkers, house); guest.now = { library, figures: house.walkers }; }
  return holds;
}

async function load(): Promise<void> {
  const bytes = await (await import("#library-people")).loadPeopleFile("romans");
  if (!bytes) return;
  const [{ readPeople }, { houseCrowd }, { figureCrown: crown }] = await Promise.all([import("./pack.ts"), import("./house-crowd.ts"), import("./crown.ts")]);
  library = { data: await readPeople(bytes), Crowd: houseCrowd((now) => { holds = now; }), crown };
}
