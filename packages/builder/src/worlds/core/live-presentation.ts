// How the world draws a person body from its profile: a woman or a man by how its profile speaks of it (the pronouns
// in its story, goal and instructions), its age in years, and the hair, skin, glasses and clothes its appearance
// picks or describes (@noopolis/model appearance.ts). Looks only; what a profile leaves out stays the id's own seed.
import { appearanceOf, type Appearance, type AppearancePicks, type Clothes } from "@noopolis/model";

/** How a person body presents: its face, hair, beard and build follow it. */
export type Presentation = "woman" | "man";

interface Profile { story?: string | undefined; goal?: string | undefined; instructions?: string | undefined }

/** What a profile gives a person body, with one key for every look that shares it. */
export interface ProfileLook {
  presents?: Presentation;
  years?: number;
  picks: AppearancePicks;
  key: string;
}

/** What a window figure's lingerie is made of, as colours: the set and its trim, whether it glows under the window's
 * black light (white and neon fabric), the stockings and shoes, her lipstick and whether her figure is the fuller one. */
export interface WindowOutfit { set: string; trim: string; glow: boolean; stockings?: string; shoes: string; lips: string; full: boolean }

/** A crowd figure that wears a body and clothes of its own where it stands (a red-light window's figure): a person of
 * the profile's presentation and age, in the garments given. A pose carries it as `dressed`. */
export interface DressedFigure { profile: ProfileLook; clothes: Clothes; outfit?: WindowOutfit }

const her = /\b(she|her|hers|herself)\b/gi, him = /\b(he|him|his|himself)\b/gi;

/** The presentation a profile's pronouns give, or undefined when they give none or tie. */
export function presentationOf(person: Profile): Presentation | undefined {
  const text = [person.story, person.goal, person.instructions].filter(Boolean).join(" ");
  const shes = text.match(her)?.length ?? 0, hes = text.match(him)?.length ?? 0;
  return shes > hes ? "woman" : hes > shes ? "man" : undefined;
}

/** A profile's look, or undefined when it gives the body nothing. */
export function profileLookOf(person: Profile & { age?: number | undefined; appearance?: Appearance | undefined }): ProfileLook | undefined {
  const presents = presentationOf(person), picks = appearanceOf(person), years = person.age;
  const parts = Object.entries(picks).map(([k, v]) => k + "=" + String(v));
  if (!presents && years === undefined && !parts.length) return undefined;
  return { ...(presents && { presents }), ...(years !== undefined && { years }), picks, key: [presents ?? "", years ?? "", ...parts].join(";") };
}

/** Each agent's profile look by id, read once per profile edit. */
export function profileLooks(people: readonly ({ id: string } & Parameters<typeof profileLookOf>[0])[]): ReadonlyMap<string, ProfileLook> {
  const known = new Map<string, ProfileLook>();
  for (const person of people) {
    const look = profileLookOf(person);
    if (look) known.set(person.id, look);
  }
  return known;
}
