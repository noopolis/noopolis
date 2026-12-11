// Whether the world draws an agent as a woman or a man: read from how its profile speaks of it (the pronouns in its
// story, goal and instructions). Looks only; a profile that names neither leaves the body to its id's own seed.

/** How a person body presents: its face, hair, beard and build follow it. */
export type Presentation = "woman" | "man";

interface Profile { story?: string | undefined; goal?: string | undefined; instructions?: string | undefined }

const her = /\b(she|her|hers|herself)\b/gi, him = /\b(he|him|his|himself)\b/gi;

/** The presentation a profile's pronouns give, or undefined when they give none or tie. */
export function presentationOf(person: Profile): Presentation | undefined {
  const text = [person.story, person.goal, person.instructions].filter(Boolean).join(" ");
  const shes = text.match(her)?.length ?? 0, hes = text.match(him)?.length ?? 0;
  return shes > hes ? "woman" : hes > shes ? "man" : undefined;
}

/** Each agent's presentation by id, read once per profile edit. */
export function presentations(people: readonly ({ id: string } & Profile)[]): ReadonlyMap<string, Presentation> {
  const known = new Map<string, Presentation>();
  for (const person of people) {
    const shown = presentationOf(person);
    if (shown) known.set(person.id, shown);
  }
  return known;
}
