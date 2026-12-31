// Which library person someone of the simulation is: chosen once from their id by the sex, age, skin and hair the
// people look already gives them (look-person-traits.ts), then coloured toward their own skin and hair. The same id is
// the same person in the same clothes at every distance and all day.
import { unitOf } from "../look-kit.ts";
import type { ProfileLook } from "../../../core/index.ts";
import { personOf, type Person } from "../look-person-traits.ts";
import { CHILD, fileOf } from "./child.ts";
import type { LiveLooks } from "../../../core/index.ts";
import type { Carry, Choice, Figure } from "./frame.ts";
import type { LibraryPerson, Triple } from "./pack.ts";

const linear = (v: number): number => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
const each = (of: (i: 0 | 1 | 2) => number): Triple => [of(0), of(1), of(2)];
const colour = (packed: number): Triple => [linear((packed >> 16 & 255) / 255), linear((packed >> 8 & 255) / 255), linear((packed & 255) / 255)];
const luma = ([r, g, b]: Triple): number => .2126 * r + .7152 * g + .0722 * b;
const hexes = (list: string): Triple[] => list.split(" ").map((hex) => colour(parseInt(hex, 16)));

// Calm street clothes; the first two in ten keep them as made.
const uppers = hexes("2b3040 33363a 55585c 7b7d7e 5c5f4c 8a7c66 54443a 5a2f33 3f4d5e a39a8b 6d7a86 46584f b9b2a6");
const lowers = hexes("2c3546 3c4a61 4a4c4f 6e6656 51463c 5b6b80 34343a");
// Black to dark brown: the hair of dark-skinned adults whose colour in the people look is fairer.
const darkHair = hexes("16110f 241a15 33251c 4a3323"), DARK_SKIN = .2, DARK_HAIR = .05;
const pale: Triple = [.56, .32, .21], deep: Triple = [.052, .026, .017];

/** The skin a camera sees for a tone of the people look, whose palest and deepest are drawn lighter and flatter. */
export function skinOf(packed: number): Triple {
  const light = Math.min(1, Math.max(0, Math.log(luma(colour(packed)) / .018) / Math.log(.78 / .018)));
  return each((i) => deep[i] * (pale[i] / deep[i]) ** light);
}

const ratio = (goal: Triple, made: Triple, low: number, high: number): Triple =>
  each((i) => Math.min(high, Math.max(low, goal[i] / Math.max(made[i], .004))));
/** Ratios up to 4 in a byte, finer toward 0. */
export const packInk = (ink: Triple): number =>
  ink.reduce((all, v, i) => all | Math.round(Math.sqrt(Math.min(4, v) / 4) * 255) << 8 * i, 0) >>> 0;
const AS_MADE = packInk([1, 1, 1]);
/** Hair takes one hue: a dark picture made four times lighter would show the coloured specks of its compression. */
export const hueOf = (made: Triple): Triple => each((i) => made[i] / luma(made));

// Who wears something over the hair, or none: only for those who do in the simulation.
const headwear: Readonly<Record<string, string>> = { "scarf-olive": "headscarf", "beanie-check": "beanie", "denim-shirt": "cap" };
export const isCovered = (id: string): boolean => id in headwear || id.startsWith("worker") || id === "hoodie-grey" || id === "windbreaker";
const covered = isCovered;
const bald = new Set(["elder-tie"]);
const long = new Set(["berlin-w-f14", "berlin-f04", "berlin-f01", "jumper-white"]);

/** The most the skin of a person is made lighter or darker: past it a face loses its shape. */
export const MOST_SKIN = 1.6;

/** How well a person of the library stands for somebody; `anyHat`: where nobody of their age wears what they do. */
function fit(p: Person, skin: Triple, hair: Triple, l: LibraryPerson, worker: boolean, anyHat: boolean): number {
  if (l.kind.includes("c") !== (p.age === "child")) return 0;
  if ((l.sex === "f") !== (p.presents === "woman")) return 0;
  if (l.kind.includes("w") !== worker) return 0;
  if (l.sex === "m" && l.kind.includes("o") !== (p.age === "elder")) return 0;
  const wears = headwear[l.id], asks = p.hair === "headscarf" ? "headscarf" : p.hat;
  if (wears ? wears !== asks : !anyHat && (asks === "headscarf" || asks === "beanie")) return 0;
  if (bald.has(l.id) && p.hair !== "bald" && p.hair !== "balding") return 0;
  // The hair of the old is made light only from hair that is nearly so already.
  const apart = Math.log(luma(skin) / luma(l.skin)), tone = covered(l.id) ? 0 : Math.log(luma(hair) / luma(l.hair));
  const cut = p.presents === "woman" && (p.hair === "long") === long.has(l.id) ? 1.6 : 1;
  const over = Math.max(0, Math.abs(apart) - Math.log(MOST_SKIN)); // What the picture may not be changed by.
  return cut * Math.exp(-2.2 * apart * apart - 6 * over * over - (p.age === "elder" ? 2.5 : .5) * tone * tone) + 1e-4;
}

/** The person that fits an id; with `without`, the next best that still fits, if there is one. `profile`: what a named
 *  agent's profile settles (sex, age, chosen skin, hair and clothes colours). `formal`: business clothes stay as made. */
export function choose(id: string, persons: readonly LibraryPerson[], profile?: ProfileLook, without?: undefined, child?: boolean, formal?: boolean | string): Choice;
export function choose(id: string, persons: readonly LibraryPerson[], profile: ProfileLook | undefined, without: ReadonlySet<LibraryPerson>, child?: boolean, formal?: boolean | string): Choice | undefined;
export function choose(id: string, persons: readonly LibraryPerson[], profile?: ProfileLook, without?: ReadonlySet<LibraryPerson>, child = false, formal: boolean | string = false): Choice | undefined {
  const born = personOf(id, child, profile), old = born.age === "elder", p: Person = formal && old ? { ...born, age: "adult" } : born, picks = profile?.picks, skin = skinOf(p.palette[0]!), own = colour(p.palette[1]!);
  const dark = p.age !== "elder" && luma(colour(p.palette[0]!)) < DARK_SKIN;
  const hair = dark && !picks?.hairColor && luma(own) > DARK_HAIR ? darkHair[Math.floor(unitOf(id, 88) * darkHair.length)]! : own;
  const worker = id.includes(".") && p.presents === "man" && p.age === "adult" && p.hair !== "bald" && p.hat === "none" && unitOf(id, 81) < .05;
  // Real hair is never as dark or as bright red as its colour chip.
  const grey = luma(hair) * .45 + .006, soft = each((i) => (hair[i] * .55 + grey) * (p.age === "elder" ? .62 : 1));
  const weigh = (anyHat: boolean): number[] => persons.map((l) => fit(p, skin, soft, l, worker, anyHat));
  let weights = weigh(false);
  if (!weights.some(Boolean)) weights = weigh(true);
  if (without) {
    const least = Math.max(...weights) * .04;
    weights = weights.map((w, i) => w < least || without.has(persons[i]!) ? 0 : w);
    if (!weights.some(Boolean)) return undefined;
  }
  const total = weights.reduce((a, b) => a + b, 0);
  let roll = unitOf(id, 82) * total, at = weights.length - 1;
  for (let i = 0; i < weights.length; i++) if (weights[i]! > 0 && (roll -= weights[i]!) < 0) { at = i; break; }
  while (at > 0 && !weights[at]) at--;
  const person = persons[at]!, made = worker || formal || unitOf(id, 83) < .2;
  // The light ginger swatch reads pink in sun. Tint the strands after fitting so the same person keeps the same face.
  const tint = !dark && !picks?.hairColor && p.palette[1] === 0xb4572a ? colour(0x563320) : soft;
  // As light as its picture allows, and always grey: no colour of the picture stays behind.
  const most = p.age === "elder" ? 4 : 2.6, dim = p.age === "elder" ? Math.min(1, ...soft.map((v, i) => most * Math.max(person.hair[i]!, .004) / v)) : 1;
  const dye = (list: readonly Triple[], from: Triple, salt: number, picked?: Triple): number =>
    picked && formal !== true ? packInk(ratio(picked, from, .06, 4)) : made ? AS_MADE : packInk(ratio(list[Math.floor(unitOf(id, salt) * list.length)]!, from, .25, 2.4));
  const older = person.kind.includes("o"), woman = person.sex === "f";
  const carry: Carry = older && p.cane ? "stick" : woman && (p.bag === "shoulder" || p.bag === "tote") ? "bag"
    : p.bag === "briefcase" && "casestand" in person.clips ? "case" : p.bag === "backpack" && person.clips["stand"]?.[4].back ? "back" : "none";
  const hat = covered(person.id), hue = hat ? 0 : packInk(hueOf(person.hair)), hold = (ink: number, i: number): number => (ink | (hue >> 8 * i & 255) << 24) >>> 0;
  return {
    person, carry, size: (.97 + .06 * unitOf(id, 86)) * (child ? CHILD : 1), offset: unitOf(id, 87) * 40,
    inks: [hold(packInk(ratio(skin, person.skin, 1 / MOST_SKIN, MOST_SKIN)), 0), hat || (formal && old && !picks?.hairColor) ? AS_MADE : packInk(ratio(each((i) => tint[i] * dim), person.hair, dark ? .03 : .3, most)),
      hold(dye(uppers, person.upper, 84, picks?.top && hexes(p.shirt.slice(1))[0]), 1), hold(dye(lowers, person.lower, 85, picks?.bottom && colour(p.palette[2]!)), 2)],
  };
}

/** Household-aware deterministic choice: adults first, then children, so no two residents of one home share a base scan. */
export function chooseHousehold(id: string, persons: readonly LibraryPerson[], looks?: LiveLooks, child = !!looks?.child?.(id)): Choice {
  const members = looks?.household?.(id);
  if (!looks || !members || members.length < 2) return choose(id, persons, looks?.profile?.(id), undefined, child);
  const l = looks;
  const ordered = [
    ...members.filter((m) => !l.child?.(m)),
    ...members.filter((m) => !!l.child?.(m)),
  ];
  const taken = new Set<string>();
  for (const m of ordered) {
    const isChild = m === id ? child : !!l.child?.(m);
    const pool = taken.size ? persons.filter((p) => !taken.has(fileOf(p.id))) : persons;
    const picked = choose(m, pool.length ? pool : persons, l.profile?.(m), undefined, isChild);
    if (m === id) return picked;
    taken.add(fileOf(picked.person.id));
  }
  return choose(id, persons, l.profile?.(id), undefined, child);
}

/** Remembers who everybody is, so the same id is worked out once. */
export class Choices {
  private readonly held = new Map<string, Choice>();
  of({ id, profile, child, formal, among }: Pick<Figure, "id" | "profile" | "child" | "formal" | "among">, persons: readonly LibraryPerson[]): Choice {
    const key = (child ? "c|" : "") + (profile ? id + "|" + profile.key : id) + (formal ? "|" + formal : "");
    let c = this.held.get(key);
    if (!c) {
      if (this.held.size > 40_000) this.held.clear();
      this.held.set(key, c = choose(id, among?.(persons, formal) ?? persons, profile, undefined, child, formal));
    }
    return c;
  }
}
