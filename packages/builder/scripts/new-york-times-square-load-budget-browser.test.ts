// Guards how soon Times Square, New York opens in the static site: its first map and first live tick within budget,
// and a second visit with no long task (city-budget-driver.ts).
import { test } from "vitest";
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../src/simulation/catalog/index.ts";
import { driver } from "./chrome-driver.ts";
import { assertLoadBudget } from "./city-budget-driver.ts";

test("Times Square, New York draws its map and plays within budget, and a second visit plays with no long task", { skip: !driver, timeout: 60000 }, async (t) => {
  await assertLoadBudget(t, validateSociety(registryDocument("society/new-york-times-square")), { map: 55, live: 110 });
});
