// @ts-check
// The Node implementation of #picks: Our picks alone, so the home page carries no registry. Vite serves the same
// export from scripts/vite-marketplace.ts.
import { registryPicks } from "@noopolis/model";
import { registryEntries } from "./marketplace.js";

export const ourPicks = registryPicks(registryEntries);
