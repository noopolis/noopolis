// What a What if branch needs from the page: a worker of its own for each arm, each arm's money spec (the agents,
// places, packages and seed a mind run of the saved design starts with, and arm B's places to take over at the
// moment) and the paused run's actual money, which every arm opens on.
import { installedPackages, type Society } from "@noopolis/model";
import { liveMoneyOf, type LiveMoney } from "../../simulation/live/index.ts";
import { askMind, hasMindWorker, mindPlaces, profileRunAgents } from "./society-minds.ts";

export const branchArmWorker = (arm: string): Worker =>
  new Worker(new URL("../../../scripts/branch-arm-worker.ts", import.meta.url), { type: "module", name: "Noopolis What if arm " + arm });

export const branchSalesSpec = (design: Society, changed?: Society) => ({ agents: profileRunAgents(design), places: mindPlaces(design),
  packages: installedPackages(design), seed: design.id, ...(changed && { changed: mindPlaces(changed) }) });

/** The paused run's money now, read from its mind worker; null when the project has no run or the reply is not whole. */
export async function readLiveMoney(projectId: string): Promise<LiveMoney | null> {
  if (!hasMindWorker(projectId)) return null;
  return liveMoneyOf(await askMind(projectId, { op: "money" }).catch(() => null));
}
