// What a What if branch needs from the page: a worker of its own for each arm, and each arm's money spec: the agents,
// places, packages and seed a mind run of the saved design starts with, and arm B's places to take over at the moment.
import { installedPackages, type Society } from "@noopolis/model";
import { mindPlaces, profileRunAgents } from "./society-minds.ts";

export const branchArmWorker = (arm: string): Worker =>
  new Worker(new URL("../../../scripts/branch-arm-worker.ts", import.meta.url), { type: "module", name: "Noopolis What if arm " + arm });

export const branchSalesSpec = (design: Society, changed?: Society) => ({ agents: profileRunAgents(design), places: mindPlaces(design),
  packages: installedPackages(design), seed: design.id, ...(changed && { changed: mindPlaces(changed) }) });
