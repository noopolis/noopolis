// The dressed Romans of the Colosseum: finished bodies in the dress of a rank, each with several heads. The building hands
// over its house; until their file is in, everybody there keeps the old figure. The streets of its city wear them too.
import type { OutfitId } from "@noopolis/model";
import { unitOf } from "../look-kit.ts";
import { personOf } from "../look-person-traits.ts";
import { CHILD, withChildren } from "./child.ts";
import { hueOf, packInk } from "./choice.ts";
import type { ProfileLook } from "../../../core/index.ts";
import { guest, holding, type Choice, type Figure, type Library } from "./frame.ts";
import type { LibraryPerson, PeopleData, Triple } from "./pack.ts";
import { framesOf, type HouseFrame } from "./house-frame.ts";
import type { Puppet } from "./puppet.ts";

/** Wool as it grows and the dyes of the time, linear: never pure white. Russet is madder on dark wool, for the thin edges: a lighter red glows there in the sun. */
const WOOL = { undyed: [.37, .30, .205], pale: [.53, .475, .375], cream: [.47, .405, .295], ochre: [.33, .19, .065], brown: [.13, .078, .045], umber: [.075, .048, .032], grey: [.085, .08, .075], madder: [.21, .05, .033], russet: [.115, .034, .024], woad: [.075, .105, .15], purple: [.085, .012, .05], crimson: [.135, .024, .018], teal: [.022, .068, .088], wet: [.05, .042, .032] } as const satisfies Record<string, Triple>;
type Wool = keyof typeof WOOL;
/** The body, the main cloth and the second one: stripe, trim or mantle. */
interface Look { readonly body: string; readonly upper: readonly Wool[]; readonly lower?: readonly Wool[]; readonly young?: boolean }
export const ROMANS = {
  senator: { body: "toga", upper: ["pale"], lower: ["purple"] },
  knight: { body: "toga", upper: ["pale", "cream"], lower: ["pale"] },
  citizen: { body: "toga", upper: ["cream", "undyed", "cream", "pale", "undyed"], lower: ["pale"] },
  elder: { body: "elder", upper: ["ochre", "madder", "undyed", "woad"], lower: ["umber"] },
  belted: { body: "belted", upper: ["undyed", "brown", "grey", "ochre"], lower: ["umber", "russet"] },
  poor: { body: "belted", upper: ["brown", "grey", "umber", "brown", "undyed"], lower: ["umber"] },
  worker: { body: "work", upper: ["grey", "brown", "umber"] },
  matron: { body: "palla", upper: ["cream"], lower: ["umber", "undyed"] },
  dyed: { body: "palla", upper: ["pale", "undyed"], lower: ["madder", "woad", "ochre"] },
  dress: { body: "dress", upper: ["undyed", "cream", "ochre"], lower: ["woad", "russet"] },
  rower: { body: "work", upper: ["undyed", "brown", "undyed", "umber", "ochre"] },
  mate: { body: "belted", upper: ["undyed", "cream", "brown"], lower: ["umber"] },
  corinthian: { body: "belted", upper: ["crimson"], lower: ["umber"] },
  corcyrean: { body: "belted", upper: ["teal"], lower: ["umber"] },
  soaked: { body: "belted", upper: ["wet"], lower: ["wet"] },
  soakedrower: { body: "work", upper: ["wet"] },
  murmillo: { body: "belted", upper: ["undyed", "cream", "ochre"], lower: ["umber"] },
  thraex: { body: "belted", upper: ["madder", "madder", "woad"], lower: ["umber"] },
  player: { body: "belted", upper: ["ochre", "madder", "teal", "pale"], lower: ["russet", "ochre"] },
  pallium: { body: "toga", upper: ["ochre", "madder", "woad", "cream"], lower: ["ochre", "madder", "woad", "cream"] },
  boy: { body: "belted", upper: ["cream", "undyed", "ochre", "brown"], lower: ["umber", "russet"], young: true },
  girl: { body: "dress", upper: ["cream", "undyed", "ochre", "madder"], lower: ["woad", "russet"], young: true },
  linen: { body: "belted", upper: ["pale"], lower: ["pale"] },
  chiton: { body: "belted", upper: ["pale", "cream", "undyed", "ochre"], lower: ["russet", "woad", "umber"] },
  exomis: { body: "work", upper: ["undyed", "brown", "umber", "grey"] },
  peplos: { body: "dress", upper: ["pale", "cream", "ochre", "madder"], lower: ["woad", "russet", "umber"] },
  himation: { body: "palla", upper: ["pale", "cream"], lower: ["ochre", "woad", "umber"] },
} as const satisfies Record<string, Look>;
export type RomanLook = keyof typeof ROMANS;
/** Black, brown, chestnut and gone grey; and how much lighter or darker the skin is than the head was made. */
const HAIR: readonly Triple[] = [[.020, .013, .009], [.045, .026, .015], [.072, .038, .018], [.29, .245, .19]], SKIN = [.84, 1, 1.18];
/** The red of the skin below which somebody is dark, linear. */
const DARK = .12;
export const TINTS = HAIR.length * SKIN.length;

/** Poses a scene can show at once: the men of eight ships, and the arms of a third of them. */
const LIVE = 210;
/** What fighters of the two fleets bear, one near body each (files/roman-arms-<n>.bin). */
export const armsOf = (fleet: number): Choice => ({ person: { id: `roman-arms-${fleet + 1}` } as LibraryPerson, carry: "none", size: 1, offset: 0, inks: PLAIN });

let library: Library | undefined, puppets: ((person: LibraryPerson) => Puppet | undefined) | undefined, asked = false;
/** Heads whose hair is one smooth cap: nobody wears them, near by it looks like rubber. */
const CAPS: readonly string[] = ["roman-toga-2", "roman-toga-5", "roman-toga-8", "roman-toga-11"];
/** Each library has one ordered list of heads per body and age, shared by every matching dress. */
const heads = new WeakMap<Library, Map<string, readonly LibraryPerson[]>>();
function headsOf({ body, young = false }: Look): readonly LibraryPerson[] {
  const people = library!, key = young ? `child-${body}` : body;
  let groups = heads.get(people);
  if (!groups) heads.set(people, groups = new Map());
  let group = groups.get(key);
  if (!group) {
    group = people.data.persons.filter(({ id, kind }) => id.startsWith(`roman-${body}-`) && !CAPS.includes(id) && kind.includes("c") === young);
    groups.set(key, group);
  }
  return group;
}

/** The body of a person for a scene to pose, once the file is in; none for bodies without joints. */
export const puppetOf = (person: LibraryPerson): Puppet | undefined => puppets?.(person);

/** Asks for the file; whether it is in. `again` draws once it is. */
export function romansIn(again: () => void): boolean {
  if (!asked) { asked = guest.waiting = true; void load().catch(() => {}).then(() => { guest.waiting = false; again(); }); }
  return !!library;
}
/** The heads that go with a dress, and the body they share. */
export const headsFor = (look: RomanLook): { readonly group: string; readonly count: number } => { const l: Look = ROMANS[look]; return { group: l.body, count: headsOf(l).length }; };

const times = ([r, g, b]: Triple, k: number): Triple => [r * k, g * k, b * k], ratio = (goal: number, made: number): number => Math.min(4, goal / Math.max(made, .004));
const ink = (goal: Triple, made: Triple): number => packInk([ratio(goal[0], made[0]), ratio(goal[1], made[1]), ratio(goal[2], made[2])]);
const pick = <T>(list: readonly T[], roll: number): T => list[Math.min(list.length - 1, Math.floor(roll * list.length))]!;

const PLAIN = [packInk([1, 1, 1]), packInk([1, 1, 1]), packInk([1, 1, 1]), packInk([1, 1, 1])] as const;

/** Somebody of a dress, a head and its colours. `rolls`: main cloth, second cloth, size and time, 0 to 1. */
export function romanOf(look: RomanLook, head: number, tint: number, [cloth, trim, size, time]: readonly [number, number, number, number]): Choice {
  const l: Look = ROMANS[look], person = headsOf(l)[head]!, tone = SKIN[tint % SKIN.length]!;
  // The old stay grey, whatever the colour; who is dark of skin has black or dark brown hair.
  const old = person.kind.includes("o"), own = Math.floor(tint / SKIN.length), hair = old ? HAIR[3]! : HAIR[person.skin[0] < DARK ? own % 2 : own]!, shade = old ? .6 + .16 * own : 1, wool = WOOL[pick(l.upper, cloth)], worn = .9 + .2 * ((cloth * 7.3) % 1);
  // Hair of one hue: a dark picture made grey would show the coloured specks of its compression.
  const hue = packInk(hueOf(person.hair)), hold = (paint: number, i: number): number => (paint | (hue >> 8 * i & 255) << 24) >>> 0;
  return { person, carry: "none", size: (.955 + .08 * size) * (l.young ? CHILD : 1), offset: time * 40, inks: [hold(packInk([tone, tone * (tone > 1 ? .985 : 1), tone * (tone > 1 ? .96 : 1)]), 0), ink(times(hair, shade), person.hair),
    hold(ink(times(wool, worn), person.upper), 1), hold(l.lower ? ink(WOOL[pick(l.lower, trim)], person.lower) : packInk([1, 1, 1]), 2)] };
}

/** The dress of an outfit of the period, one of them for each person. Gladiators have none here. */
const STREET: Partial<Record<OutfitId, readonly RomanLook[]>> = {
  "tunica-poor": ["poor", "poor", "poor", "elder"], "tunica-citizen": ["belted", "belted", "belted", "elder"], tunic: ["belted"], "tunica-servus": ["worker", "poor"], "tunica-opifex": ["worker", "worker", "belted"], "worker-cloak": ["elder", "worker"],
  toga: ["citizen", "citizen", "knight"], "toga-praetexta": ["senator"], "magistrate-toga": ["senator"], "tunica-femina": ["dress", "dress", "dyed"], "stola-palla": ["matron", "dyed"], "miles-sagum": ["corinthian"], "sacerdos-linen": ["linen"], histrio: ["player"],
  // Athens. A man in a himation has no finished body yet: he goes in the chiton he wore under it. Archers keep their figure.
  chiton: ["chiton"], himation: ["chiton"], "archon-himation": ["chiton"], "dikastes-cloak": ["chiton"], exomis: ["exomis"], peplos: ["peplos", "peplos", "himation"],
};
/** What the men of Athens wear of whom nobody says it. */
const ATHENIAN = ["chiton", "himation", "exomis"] as const satisfies readonly OutfitId[], GREEK: ReadonlySet<OutfitId> = new Set([...ATHENIAN, "peplos", "archon-himation", "dikastes-cloak"]);
/** The dresses somebody may have in an outfit; none for gladiators. */
export function looksFor(id: string, outfit: OutfitId | undefined, presents?: ProfileLook["presents"]): readonly RomanLook[] | undefined {
  const woman = (): boolean => (presents ?? personOf(id, false).presents) === "woman";
  if (!outfit || GREEK.has(outfit)) return STREET[woman() ? "peplos" : !outfit || outfit === "peplos" ? pick(ATHENIAN, unitOf(id, 90)) : outfit];
  // Behind the officials in the orchestra of a theatre one in four of those who could keeps the toga; the others came in the tunic.
  if (outfit === "toga" && /^theatre\.(ima|media|summa)\./.test(id) && unitOf(id, 89) > .25) outfit = "tunica-citizen";
  // A grown figure in a child's tunic is a woman or a man of small means.
  return STREET[outfit === "tunica-puer" ? woman() ? "tunica-femina" : "tunica-citizen" : outfit];
}
/** How many of a hundred have which hair, up to and with it: black, brown, chestnut, grey. */
const HAIRED = [42, 84, 96, 100];
const street = new Map<string, Choice>();
/** Somebody of the streets: the same person in the same dress all day. */
function dress(id: string, outfit: OutfitId | undefined, presents?: ProfileLook["presents"], child = false): Choice | undefined {
  const looks = child ? [(presents ?? personOf(id, true).presents) === "woman" ? "girl" : "boy"] as const : looksFor(id, outfit, presents), key = `${child || outfit}|${presents}|${id}`;
  if (!looks) return undefined;
  let one = street.get(key);
  if (!one) {
    const roll = (salt: number): number => unitOf(id, salt), look = pick(looks, roll(91));
    if (street.size > 40_000) street.clear();
    street.set(key, one = romanOf(look, Math.floor(roll(92) * headsFor(look).count), HAIRED.findIndex((upTo) => roll(93) * 100 < upTo) * SKIN.length + Math.floor(roll(98) * SKIN.length), [roll(94), roll(95), roll(96), roll(97)]));
  }
  return one;
}

/** Whether the card of a canvas holds them. */
export const holdsRomans = (canvas: object): boolean => !!library && holding.get(canvas) === library.data;
/** Hands over the house as this frame of a canvas shows it; whether it is drawn, so nobody else has to stand in. Until the
 *  card holds them only the library goes over, to get ready: the old figures and these are never in one picture. */
export function seatRomans(house: HouseFrame, canvas: object): boolean {
  const held = holdsRomans(canvas);
  if (held) framesOf.set(house.walkers, house);
  if (library) guest.now = { library, figures: held ? house.walkers as Figure[] : [], staged: held ? house.staged : undefined };
  return held;
}

async function load(): Promise<void> {
  const { loadPeopleFile } = await import("#library-people"), [bytes, bones] = await Promise.all([loadPeopleFile("romans"), loadPeopleFile("roman-joints")]);
  if (!bytes || !bones) return;
  const [{ readPeople }, { houseCrowd }, { figureCrown: crown }, { withLive }, { Puppet, readJoints }, { withFar }] = await Promise.all([import("./pack.ts"), import("./house-crowd.ts"), import("./crown.ts"), import("./live.ts"), import("./puppet.ts"), import("./far-body.ts")]);
  const read = async (file: Uint8Array): Promise<PeopleData> => withFar(withChildren(await readPeople(file))), again = async (): Promise<Uint32Array> => (await read((await loadPeopleFile("romans"))!)).shape;
  const data = { ...withLive(await read(bytes), LIVE), again }, joints = await readJoints(bones), made = new Map<string, Puppet>();
  puppets = (person) => { let one = made.get(person.id); const rest = joints.get(person.id); if (!one && rest) made.set(person.id, one = new Puppet(person, data, rest)); return one; };
  library = { data, Crowd: houseCrowd(), crown, dress };
  guest.library = library;
}
