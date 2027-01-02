// A society with everything in it: also people who decide for themselves, and the morning they live before the first step.
import { personalParts } from "./personal-parts.ts";
import { morningOf } from "./society-morning-run.ts";
import type { SocietyModule } from "./society-payload.ts";
import { createSociety, type SocietyOptions } from "./society-run.ts";

export { WORLD_RECORD, type AgentHistory, type BodyGo, type Decision, type HistoryMessage, type SocietyEvent, type SocietyOptions, type WorldObservation } from "./society-run.ts";
/** What these people bring to their first step; undefined when they begin with their day. */
export const morningBefore = (mind: SocietyModule, options: SocietyOptions) => morningOf(options, config => createSociety(mind, config, personalParts, undefined, true));
export const startSociety = async (mind: SocietyModule, options: SocietyOptions) => createSociety(mind, options, personalParts, await morningBefore(mind, options));
