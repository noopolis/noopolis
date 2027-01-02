// What only people who decide for themselves need. A run gets it handed in, so the worker of any other page stays without it.
import { collectMorning, restoreMorning, settleMorning } from "./personal-morning.ts";
import { personalRuntime } from "./personal-runtime.ts";
import { loadFood, saveFood } from "./society-made-morning.ts";
import { saveMarket } from "./society-market-morning.ts";
import { trackPortable } from "./society-portable-morning.ts";

export const personalParts = { collectMorning, restoreMorning, settleMorning, personalRuntime, loadFood, saveFood, saveMarket, trackPortable };
export type PersonalParts = typeof personalParts;
