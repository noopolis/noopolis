// Our picks for the home page: their ids, names and lines from #picks alone, so the page never loads the registry
// (picks.ts holds the chooser's full templates).
import { ourPicks } from "#picks";
import type { RegistryPick } from "@noopolis/model";

/** The picks, first pick first: each one's template id is also its committed cover's id. */
export const homePicks = (): readonly RegistryPick[] => ourPicks;
