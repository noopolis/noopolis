import type { Person, Society } from "./schema.ts";

export interface ParentContact {
  id: string;
  title?: "mother" | "father";
}

/** One tie of one person, as the design states it. `inward` marks a tie somebody else holds to this
 * person: with "Is parent of" the other is then the parent. Unrated ties have no strength. */
export interface PersonalTie {
  other: string;
  type: string;
  strength?: number;
  note?: string;
  inward?: true;
}

const words = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().match(/[\p{L}'’-]+/gu) ?? [];

/** A parent tie alone says nothing about the title a person uses. Match
 * an explicit title and unique first name in the child's own profile,
 * never a guess from someone's appearance, gender or occupation. */
function familyTitles(parents: readonly Person[], story: string): ParentContact[] {
  const names = parents.map(p => words(p.name)[0]);
  const titles = new Map<string, Set<"mother" | "father">>();
  for (const phrase of story.split(/[.!?;:,\n]/u)) {
    const tokens = words(phrase);
    for (const [i, token] of tokens.entries()) {
      const name = tokens[i + 1];
      if (!name || !["mother", "mom", "mum", "madre", "mama", "father", "dad", "padre", "papa"].includes(token)) continue;
      const found = titles.get(name) ?? new Set<"mother" | "father">();
      found.add(["father", "dad", "padre", "papa"].includes(token) ? "father" : "mother");
      titles.set(name, found);
    }
  }
  return parents.map(({ id }, i) => {
    const name = names[i];
    const found = name && names.indexOf(name) === names.lastIndexOf(name) ? titles.get(name) : undefined;
    const title = found?.size === 1 ? [...found][0] : undefined;
    return title ? { id, title } : { id };
  });
}

export type Pronoun = "he" | "she";
const oneOf = (he: boolean, she: boolean): Pronoun | undefined => he === she ? undefined : he ? "he" : "she";
/** How the design itself speaks of somebody of the family: the pronoun that their own portrait uses nearly always, or the words
 * of the parent tie ("Father and daughter"). It is read, never guessed from a name, a look or a trade. */
function pronounIn(person: Person, role: "parent" | "child" | "other", note: string): Pronoun | undefined {
  const count = (r: RegExp) => ((person.soul ?? "") + " " + person.story).match(r)?.length ?? 0;
  const he = count(/\b(?:he|his|him|himself)\b/gi), she = count(/\b(?:she|her|hers|herself)\b/gi);
  return oneOf(he >= 3 && he >= 4 * she, she >= 3 && she >= 4 * he)
    ?? (role === "parent" ? oneOf(/\b(?:father|dad|papa)\b/i.test(note), /\b(?:mother|mom|mum|mama)\b/i.test(note))
      : role === "child" ? oneOf(/\bson\b/i.test(note), /\bdaughter\b/i.test(note)) : undefined);
}

/** The same acquaintance, tie, trait, goal, family and life record for both world drivers. */
export function socialContacts(project: Society, person: Person) {
  const knows = [...new Set([
    ...project.relations.flatMap(tie => tie.from === person.id ? [tie.to] : tie.to === person.id ? [tie.from] : []),
    ...project.people.filter(other => other.id !== person.id && other.teamIds.some(id => person.teamIds.includes(id))).map(other => other.id),
  ])];
  const parents = new Set(project.relations.flatMap(tie =>
    tie.to === person.id && tie.type === "Is parent of" ? [tie.from]
      : tie.from === person.id && tie.type === "Is child of" ? [tie.to] : []));
  const family = project.people.filter(p => p.id !== person.id && parents.has(p.id));
  const people = new Set(project.people.map(p => p.id));
  const ties = project.relations.flatMap((tie): PersonalTie[] => {
    const inward = tie.to === person.id, other = inward ? tie.from : tie.to;
    if ((!inward && tie.from !== person.id) || other === person.id || !people.has(other)) return [];
    return [{ other, type: tie.type, ...(tie.strength !== undefined && { strength: tie.strength }),
      ...(tie.note.trim() && { note: tie.note.trim() }), ...(inward && { inward: true }) }];
  });
  const pronouns: Record<string, Pronoun> = {};
  for (const tie of ties) {
    const family = /^Is (?:(parent|child)|sibling|partnered)|^Partner$/.exec(tie.type), other = family && project.people.find(p => p.id === tie.other);
    const role = !family?.[1] ? "other" : (family[1] === "parent") === !!tie.inward ? "parent" : "child";
    const pronoun = other && pronounIn(other, role, tie.note ?? "");
    if (pronoun) pronouns[tie.other] = pronoun;
  }
  return { knows, ...(ties.length && { ties }), ...(person.traits?.length && { traits: person.traits }), ...(person["life"] !== undefined && { life: person["life"] }), ...(person.goal.trim() && { goal: person.goal.trim() }), ...(family.length && { parents: familyTitles(family, person.story) }), ...(Object.keys(pronouns).length && { pronouns }) };
}

/** The voice sheets that stand with the people of a scene, as their saved lives do. */
export const voiceSheets = (project: Society): readonly unknown[] => project.people.flatMap(person => person["voiceSheet"] === undefined ? [] : [person["voiceSheet"]]);
