// Guards that NDSM Wharf, Amsterdam never freezes the page: from navigation through its first live tick, opening the
// NDSM-loods in cutaway and panning, the main thread runs no stall past the reference workload (city-budget-driver.ts).
import { test } from "vitest";
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../src/simulation/catalog/index.ts";
import { driver } from "./chrome-driver.ts";
import { assertNoLongTasks } from "./city-budget-driver.ts";

test("NDSM Wharf, Amsterdam opens, plays, opens the NDSM-loods and pans with no long task on the main thread", { skip: !driver, timeout: 40000 }, async (t) => {
  await assertNoLongTasks(t, validateSociety(registryDocument("society/amsterdam-ndsm")), "ndsm-studio");
});
