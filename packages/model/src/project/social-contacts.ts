import type { Person, Society } from "./schema.ts";

export interface ParentContact {
  id: string;
  title?: "mother" | "father";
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

/** The same acquaintance and family information for both world drivers. */
export function socialContacts(project: Society, person: Person) {
  const knows = [...new Set([
    ...project.relations.flatMap(tie => tie.from === person.id ? [tie.to] : tie.to === person.id ? [tie.from] : []),
    ...project.people.filter(other => other.id !== person.id && other.teamIds.some(id => person.teamIds.includes(id))).map(other => other.id),
  ])];
  const parents = new Set(project.relations.flatMap(tie =>
    tie.to === person.id && tie.type === "Is parent of" ? [tie.from]
      : tie.from === person.id && tie.type === "Is child of" ? [tie.to] : []));
  const family = project.people.filter(p => p.id !== person.id && parents.has(p.id));
  return { knows, ...(family.length && { parents: familyTitles(family, person.story) }) };
}
