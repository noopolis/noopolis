import { test } from "vitest";
import { buenosAiresHousehold } from "./buenos-aires-household.ts";
import { driver } from "./chrome-driver.ts";
import { assertNoLongTasks } from "./city-budget-driver.ts";

test("paged Buenos Aires opens a home and pans without a main thread stall", { skip: !driver, timeout: 60000 }, async context => {
  await assertNoLongTasks(context, buenosAiresHousehold(), "home-mara-julian");
});
