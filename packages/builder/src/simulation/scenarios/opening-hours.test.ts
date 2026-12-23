import assert from "node:assert/strict";
import { test } from "vitest";
import { validateSociety } from "@noopolis/model";
import { registryWorld } from "../catalog/index.ts";
import { projectFiles } from "../export/index.ts";
import { sessionInput } from "../live/index.ts";
import { loadEngine } from "../world/world-test-support.ts";

const { createSession } = await loadEngine();
const CITIES = ["amsterdam", "amsterdam-ndsm", "athens", "berlin", "berlin-alexanderplatz", "berlin-zehlendorf", "buenos-aires-almagro",
  "florence", "new-york", "new-york-times-square", "paris", "pompeii", "rome", "tokyo"];
const HOURS = [0.5, 6, 12, 18, 22, 23.5];

for (const city of CITIES) test(city + " opens at any hour of the day", { timeout: 600_000 }, () => {
  const society = registryWorld("society/" + city);
  assert.ok(society, city + " is in the registry");
  for (const hour of HOURS) {
    const project = validateSociety({ ...society, liveSession: { ...society.liveSession, startMinute: hour * 60 } });
    const session = createSession(sessionInput(projectFiles(project)));
    assert.equal(session.step().sample.tick, 0, city + " at " + hour);
  }
});
