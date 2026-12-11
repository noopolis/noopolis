// The kind of place a group is when the design names none: read from its name ("Jordaan Bakery" is a bakery), so a
// place a user adds keeps the hours and rooms of its kind before its kind is picked.
import type { Team } from "./schema.ts";

const KINDS: readonly (readonly [RegExp, string])[] = [
  [/bakery|bakehouse|patisserie|boulangerie|bakkerij/iu, "bakery"],
  [/caf[eé]|coffee|espresso|tea ?room|koffie/iu, "cafe"],
  [/restaurant|bistro|diner|canteen|eatery|trattoria|brasserie/iu, "restaurant"],
  [/\bbar\b|\bpub\b|tavern|brewery|kroeg/iu, "bar"],
  [/school|college|academy|kindergarten|nursery|universit/iu, "school"],
  [/grocer|supermarket|deli\b|green ?grocer|butcher|cheese/iu, "grocery"],
  [/market|bazaar|markt/iu, "market"],
  [/pharmacy|chemist|apotheek/iu, "pharmacy"],
  [/clinic|doctor|surgery|dentist|health/iu, "clinic"],
  [/hospital|ziekenhuis/iu, "hospital"],
  [/library|bibliotheek/iu, "library"],
  [/museum|gallery/iu, "museum"],
  [/cinema|movie|filmhuis/iu, "cinema"],
  [/\bgym\b|fitness/iu, "gym"],
  [/\bbank\b/iu, "bank"],
  [/post office/iu, "post-office"],
  [/workshop|garage|repair/iu, "workshop"],
  [/office|agency|studio|firm|bureau|kantoor/iu, "office"],
];

/** The kind a place name reads as, such as `bakery` for "Jordaan Bakery"; undefined when the name says none. */
export function kindOfName(name: string): string | undefined {
  return KINDS.find(([pattern]) => pattern.test(name))?.[1];
}

/** What a place is used as: its chosen building use, else the kind its name reads as. */
export const placeUseOf = (team: Pick<Team, "buildingUse" | "name">): string | undefined =>
  team.buildingUse ?? kindOfName(team.name);
