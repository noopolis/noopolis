import { test } from "vitest";
import { buenosAiresHousehold } from "./buenos-aires-household.ts";
import { driver } from "./chrome-driver.ts";
import { assertLoadBudget } from "./city-budget-driver.ts";
import { QUIET_REFERENCE_MS } from "./workload-driver.ts";

test("paged Buenos Aires draws the map and starts the household within budget", { skip: !driver, timeout: 60000 }, async context => {
  await assertLoadBudget(context, buenosAiresHousehold(), { map: 700 / QUIET_REFERENCE_MS, live: 1500 / QUIET_REFERENCE_MS });
});
