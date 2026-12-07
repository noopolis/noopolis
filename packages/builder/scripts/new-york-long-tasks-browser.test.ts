// Guards that Midtown Manhattan, New York never freezes the page: from navigation through its first live tick,
// opening the Empire State Building in cutaway and panning, the main thread runs no stall past the reference workload
// (city-budget-driver.ts).
import { test } from "vitest";
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../src/simulation/catalog/index.ts";
import { driver } from "./chrome-driver.ts";
import { assertNoLongTasks } from "./city-budget-driver.ts";

test("Midtown Manhattan, New York opens, plays, opens the Empire State Building and pans with no long task on the main thread", { skip: !driver, timeout: 40000 }, async (t) => {
  await assertNoLongTasks(t, validateSociety(registryDocument("society/new-york")), "empire-state");
});
