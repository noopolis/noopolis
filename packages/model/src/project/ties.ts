// Ties between people: family and partners hold both ways, so one tie stands for both ends and is never added twice;
// a household offers the ties its members are likely to have.
import { uid } from "./model.ts";
import type { Person, Relation, Society, Team } from "./schema.ts";

// Kinds that hold both ways: Gijs is Lieke's partner exactly when Lieke is his.
const MUTUAL = new Set(["family", "partner", "is family of", "is partnered with", "is sibling of"]);

export const isMutualTie = (kind: string): boolean => MUTUAL.has(kind.trim().toLowerCase());

/** The tie of `kind` between `a` and `b`: from a to b, or either way when the kind holds both ways. */
export function tieBetween(s: Society, a: string, b: string, kind: string): Relation | undefined {
  const same = (r: Relation): boolean => r.type.trim().toLowerCase() === kind.trim().toLowerCase();
  return s.relations.find((r) => same(r) && ((r.from === a && r.to === b) || (isMutualTie(kind) && r.from === b && r.to === a)));
}

/** Adds a tie from `from` to `to`, or returns the one already there (the other way round counts for a mutual kind). */
export function addTie(s: Society, from: string, to: string, kind: string): { tie: Relation; added: boolean } {
  const existing = tieBetween(s, from, to, kind);
  if (existing) return { tie: existing, added: false };
  const tie: Relation = { id: uid("tie"), from, to, type: kind.trim(), note: "" };
  s.relations.push(tie);
  return { tie, added: true };
}

const NOUNS: Readonly<Record<string, string>> = { partner: "partners", family: "family", "is family of": "family",
  "is partnered with": "partners", "is sibling of": "siblings" };

/** The tie in a sentence: "Gijs and Lieke are partners." both ways, else "Gijs manages Lieke." */
export function tieSentence(from: string, kind: string, to: string): string {
  const key = kind.trim().toLowerCase();
  return isMutualTie(key) ? from + " and " + to + " are " + (NOUNS[key] ?? key) + "." : from + " " + key + " " + to + ".";
}

/** Two people of one household and the tie a household suggests: two adults are partners, anyone else is family. */
export interface HouseholdPair { a: Person; b: Person; suggested: "Partner" | "Family"; tie: Relation | undefined }

/** Every pair in `home` with the family or partner tie they already have, if any. */
export function householdPairs(s: Society, home: Team): HouseholdPair[] {
  const people = s.people.filter((p) => p.teamIds.includes(home.id));
  const adults = people.filter((p) => p.householdRole !== "child");
  const pairs: HouseholdPair[] = [];
  for (const [i, a] of people.entries())
    for (const b of people.slice(i + 1)) {
      const suggested = adults.length === 2 && adults.includes(a) && adults.includes(b) ? "Partner" : "Family";
      pairs.push({ a, b, suggested, tie: tieBetween(s, a.id, b.id, "Partner") ?? tieBetween(s, a.id, b.id, "Family") });
    }
  return pairs;
}
