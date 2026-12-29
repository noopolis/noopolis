// How a skin dresses its agents. Looks only: an outfit never changes what an agent does, where it goes or what
// the session compiles. A skin keys outfits by civic role first, then by the kind of place an agent works in,
// and gives everyone else its civilian outfit (or one of a few everyday variants). Engines draw one garment set
// per outfit id and never ask which skin they are in.
import { z } from "zod";
import { civicPlaceKindIds, isCivicPlaceKind, type CivicPlaceKind } from "../project/place-kinds.ts";
import { romanPeriodOutfits } from "./roman-period-outfits.ts";

// The costumes a skin dresses roles in. A person's civic role picks one through its `dress`; unset means civilian.
export const characterRoleIds = ["civilian", "police", "government", "judge"] as const;
export type CharacterRole = (typeof characterRoleIds)[number];

// The garment sets an engine can draw over a robot body.
export const outfitIds = [
  // Today's bare robot.
  "plain",
  // Modern dress: everyday clothes, a police uniform with a cap, a suit and tie, a judge's robe.
  "casual", "police-uniform", "suit", "judge-robe",
  // Roman dress, each with sandals: a belted tunic, a citizen's toga, the purple-bordered toga praetexta with a
  // laurel wreath, a magistrate's toga, a stola under a palla, a worker's cloak and the vigiles' kit with a bucket.
  "tunic", "toga", "toga-praetexta", "magistrate-toga", "stola-palla", "worker-cloak", "vigiles-kit",
  // Classical Greek dress: chiton, citizen himation, archon himation with wreath, dikastes cloak, Doric peplos,
  // artisan exomis, and the Scythian public archers' patterned tunic and trousers.
  "chiton", "himation", "archon-himation", "dikastes-cloak", "peplos", "exomis", "scythian-archer",
  // Roman dress of Pompeii in AD 79 by role and means (roman-period-outfits.ts).
  ...romanPeriodOutfits,
] as const;
export type OutfitId = (typeof outfitIds)[number];

export const roleDressingSchema = z.strictObject({ outfit: z.enum(outfitIds) });

export const characterDressingSchema = z.strictObject({
  // The outfit of each civic role. A skin dresses every role in the catalog.
  roles: z.partialRecord(z.enum(characterRoleIds), roleDressingSchema),
  // For agents with no civic role: the outfit of the staff of a kind of place (a curia's staff in the toga praetexta).
  places: z.partialRecord(z.enum(civicPlaceKindIds), z.enum(outfitIds)).optional(),
  // Everyday variants for civilians, chosen by agent id, so a street is not one uniform.
  variety: z.array(z.enum(outfitIds)).optional(),
  // Dress a whole city of one period: every person by role, wealth and age, the unnamed crowd by a stable share
  // (roman-period-dress.ts). Unset keeps the plain role, place and variety rules above.
  period: z.enum(["roman-ad79", "roman-ad320"]).optional(),
});
export type CharacterDressing = z.infer<typeof characterDressingSchema>;

// FNV-1a: the same agent always draws the same variant.
export function dressHash(id: string): number {
  let n = 2166136261;
  for (const ch of id) n = Math.imul(n ^ ch.charCodeAt(0), 16777619);
  return n >>> 0;
}

export interface DressedAgent { id: string; civicRole?: CharacterRole | undefined }

/**
 * The outfit a skin gives one agent: its civic role's, else the outfit of the civic places it works in, else a
 * civilian outfit. Undefined when the skin dresses no one, so the engine draws today's bare robot.
 */
export function outfitOf(dressing: CharacterDressing | undefined, agent: DressedAgent,
  workplaces: readonly string[] = []): OutfitId | undefined {
  if (!dressing) return undefined;
  const role = agent.civicRole && agent.civicRole !== "civilian" ? dressing.roles[agent.civicRole]?.outfit : undefined;
  if (role) return role;
  const place = workplaces.filter((use): use is CivicPlaceKind => isCivicPlaceKind(use)).map((use) => dressing.places?.[use]).find(Boolean);
  if (place) return place;
  const civilian = dressing.roles.civilian?.outfit;
  const choices = [...(civilian ? [civilian] : []), ...(dressing.variety ?? [])];
  return choices.length ? choices[dressHash(agent.id) % choices.length] : undefined;
}
