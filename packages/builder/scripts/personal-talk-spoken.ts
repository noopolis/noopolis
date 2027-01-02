// How a person says a place, an hour, a piece of work and a dish aloud at home.
// The name of a shop and the minute of a plan are for a form, not for a kitchen.
import type { MindPlace } from "./society-bodies.ts";

const SHOPS: readonly [RegExp, string][] = [[/supermarket|grocer|kiosk|store/i, "the shop"], [/pharmac|chemist/i, "the pharmacy"], [/baker/i, "the bakery"], [/butcher/i, "the butcher's"],
  [/caf[eé]|\bbar\b/i, "the café"], [/market/i, "the market"], [/librar/i, "the library"], [/clinic|hospital|doctor/i, "the doctor's"]];
/** "Día supermarket" is "the shop", "Rosa's flat" is "Rosa's". Nothing for the own home: nobody at home plans to be there.
 * `whose`: the first name in the name of a home, so that its owner hears "your place". */
export function spokenPlace(place: Pick<MindPlace, "id" | "name" | "kind"> | undefined, home: string): { place: string; whose?: string } | undefined {
  if (!place || place.id === home) return undefined;
  const name = place.name.replace(/’/g, "'");
  if (place.kind === "home") {
    const whose = /^(\p{Lu}[\p{L}-]+)'s\b/u.exec(name)?.[1], family = /^(\p{Lu}[\p{L}-]+) (?:family|household|home)$/u.exec(name)?.[1];
    return whose ? { place: whose + "'s", whose } : { place: family ? "the " + family + (family.endsWith("s") ? "es" : "s") : name };
  }
  if (place.kind === "shop") return { place: SHOPS.find(([re]) => re.test(name))?.[1] ?? "the shop" };
  if (place.kind === "park") return { place: /plaza|square/i.test(name) ? "the square" : "the park" };
  return { place: /school|college|colegio|escuela/i.test(name) ? "school" : "work" };
}

const HOURS = ["twelve", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven"];
/** The hour as it is said across a table, to a quarter: "half past nine". */
export function spokenHour(minute: number) {
  const quarter = Math.round(minute / 15) * 15, hour = Math.floor(quarter / 60), part = quarter % 60, at = (h: number) => HOURS[h % 12]!;
  return part === 0 ? at(hour) : part === 15 ? "quarter past " + at(hour) : part === 30 ? "half past " + at(hour) : "quarter to " + at(hour + 1);
}

/** A piece of own work can stand in "I'm {doing}" when it is a short plain act: "write to her". An aim with a condition or a whole story can not. */
export const plainAct = (act: string) => act.trim().split(/\s+/).length <= 4 && !/\b(?:if|when|unless|because|while|until|somehow|still|without|nobody|anybody|so)\b/i.test(act);

/** "This vegetables" and "the lentils is" are no sentences. True when a wording fits the number of the thing in its {item}. */
export function agrees(form: string, item: string | undefined) {
  if (!item || !form.includes("{item}")) return true;
  return /[^su]s$/i.test(item) ? !/\b(?:this|that|a|an|one|much)\s+\{item\}|\{item\}(?:\s+(?:is|was|has)\b|['’]s)/i.test(form)
    : !/\b(?:these|those|few|many)\s+\{item\}|\{item\}\s+(?:are|were|have)\b/i.test(form);
}
