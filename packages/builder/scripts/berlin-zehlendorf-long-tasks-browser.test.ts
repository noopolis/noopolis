// Guards that Zehlendorf, Berlin never freezes the page: from navigation through its first live tick, opening the
// Johanneskirche in cutaway and panning, the main thread runs no stall past the reference workload (city-budget-driver.ts).
import { test } from "vitest";
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../src/simulation/catalog/index.ts";
import { driver } from "./chrome-driver.ts";
import { assertNoLongTasks } from "./city-budget-driver.ts";

test("Zehlendorf, Berlin opens, plays, opens the Johanneskirche and pans with no long task on the main thread", { skip: !driver, timeout: 40000 }, async (t) => {
  await assertNoLongTasks(t, validateSociety(registryDocument("society/berlin-zehlendorf")), "johanneskirche");
});
