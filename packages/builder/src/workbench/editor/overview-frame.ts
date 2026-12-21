// What the world beside the Team graph overview frames in Split: the household and the two places it leans on most
// (the bank and the city hall come first), so their pins show together, as the board's Split does.
import type { Society } from "@noopolis/model";
import { teamOverview } from "./team-overview.ts";

const PLACES = 2;

export function overviewFrame(s: Society): string[] {
  const overview = teamOverview(s);
  return overview ? [overview.household.id, ...overview.places.slice(0, PLACES).map((place) => place.id)] : [];
}
