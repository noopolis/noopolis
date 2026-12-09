import assert from "node:assert/strict";
import { test } from "vitest";
import { parse } from "yaml";
import { compileProject } from "../export/project-export.ts";
import { streetWorldSource } from "../export/street-world-source.ts";
import { demo } from "./model.ts";
import { simulationSource, worldFiles } from "./project-config.ts";
import { simfileAgentIds, upgradeSimfileSource, upgradeSimfileWorld, type SimWorld } from "./simfile.ts";

test("simulationSource and compileProject emit Simfile 0.2 without world.grants", () => {
  const society = demo();
  const parsed = parse(simulationSource(society)) as SimWorld;
  assert.equal(parsed.simfile_version, "0.2");
  assert.equal(parsed.world?.grants, undefined);

  const exported = compileProject(society, () => ({}));
  const compiled = parse(String(exported.Simfile)) as SimWorld;
  assert.equal(compiled.simfile_version, "0.2");
  assert.equal(compiled.world?.grants, undefined);
});

test("worldFiles and upgradeSimfileSource lower 0.1 world.grants and shared anchors to 0.2 actors and access sets", () => {
  const legacy = [
    "# Shared district permissions",
    'simfile_version: "0.1"',
    "name: bus-stop-bulletin",
    "spawnfile: ../Spawnfile",
    "clock:",
    "  seed: evening-edition",
    "  tick: 1s",
    "presence:",
    "  kit: stop",
    "places:",
    "  stop:",
    "    label: Bus stop",
    "actors:",
    "  cy:",
    "    policy: commuter",
    "    grants: &commuter",
    "      senses: [sense:agenda, sense:here]",
    "      affordances: [affordance:go]",
    "  kit:",
    "    grants:",
    "      senses: [sense:here]",
    "      affordances: []",
    "cohorts:",
    "  residents:",
    "    count: 12",
    "    policy: commuter",
    "    grants: *commuter",
    "world:",
    "  id: district",
    "  grants:",
    "    dial:",
    "      entity: entity:dial",
    "      senses:",
    "        - sense:stop-board",
    "      affordances: []",
    "    kit:",
    "      entity: entity:kit",
    "      senses:",
    "        - sense:stop-board",
    "",
  ].join("\n");

  const upgradedText = upgradeSimfileSource(legacy);
  assert.match(upgradedText, /^# Shared district permissions\n/);
  assert.equal(upgradeSimfileSource(upgradedText), upgradedText, "0.2 text stays unchanged");

  const upgraded = parse(upgradedText) as SimWorld;
  assert.equal(upgraded.simfile_version, "0.2");
  assert.deepEqual(upgraded.world, { id: "district" });
  assert.deepEqual(upgraded.access, {
    commuter: { senses: ["sense:agenda", "sense:here"], affordances: ["affordance:go"] },
  });
  assert.deepEqual(upgraded.actors, {
    cy: { policy: "commuter", access: "commuter" },
    kit: { entity: "entity:kit", senses: ["sense:here", "sense:stop-board"] },
    dial: { policy: "agent", entity: "entity:dial", senses: ["sense:stop-board"] },
  });
  assert.deepEqual(upgraded.cohorts, {
    residents: { count: 12, policy: "commuter", access: "commuter" },
  });
  assert.deepEqual(simfileAgentIds(upgraded).sort(), ["dial", "kit"]);

  const society = { ...demo(), worldFiles: { "board/Simfile": legacy } };
  const board = parse(String(worldFiles(society)["board/Simfile"])) as SimWorld;
  assert.equal(board.simfile_version, "0.2");
  assert.equal(board.world?.grants, undefined);
  assert.deepEqual(board.actors?.dial, {
    policy: "agent",
    entity: "entity:dial",
    senses: ["sense:stop-board"],
  });
});

test("comment-only 0.1 Simfile upgrade rewrites only simfile_version and streetWorldSource lowers 0.1 worlds", () => {
  const commented = '# Morning edition\nsimfile_version: "0.1"\nname: press\nclock:\n  seed: press\n  tick: 1s\n# Footer comment\n';
  assert.equal(
    upgradeSimfileSource(commented),
    '# Morning edition\nsimfile_version: "0.2"\nname: press\nclock:\n  seed: press\n  tick: 1s\n# Footer comment\n',
  );

  const world = parse(streetWorldSource(upgradeSimfileWorld({
    simfile_version: "0.1",
    name: "district",
    clock: { seed: "s", tick: "1s" },
    world: { id: "district", grants: { dial: { entity: "entity:dial", senses: ["sense:stop-board"], affordances: [] } } },
  }))) as SimWorld;
  assert.equal(world.simfile_version, "0.2");
  assert.deepEqual(world.world, { id: "district" });
  assert.deepEqual(world.actors?.dial, { policy: "agent", entity: "entity:dial", senses: ["sense:stop-board"] });
});

test("upgradeSimfileSource and upgradeSimfileWorld refuse a 0.1 Simfile that declares data", () => {
  const digest = "0".repeat(64);
  const v01WithData = [
    'simfile_version: "0.1"',
    "name: bad-upgrade",
    "clock:",
    "  seed: bad",
    "  tick: 1s",
    "data:",
    "  places:",
    "    path: ./places.json",
    `    sha256: ${digest}`,
    "",
  ].join("\n");
  assert.throws(() => upgradeSimfileSource(v01WithData), /0\.2 key|simfile_version "0\.1"/);
  assert.throws(
    () => upgradeSimfileSource('simfile_version: "0.1"\nname: empty-data\nclock: { seed: s, tick: 1s }\ndata: {}\n'),
    /0\.2 key|simfile_version "0\.1"/,
  );
  assert.throws(
    () => upgradeSimfileSource('simfile_version: "0.1"\nname: null-data\nclock: { seed: s, tick: 1s }\ndata:\n'),
    /0\.2 key|simfile_version "0\.1"/,
  );
  assert.throws(
    () => upgradeSimfileWorld({
      simfile_version: "0.1",
      name: "bad-world",
      clock: { seed: "s", tick: "1s" },
      data: { places: { path: "./places.json", sha256: digest } },
    }),
    /0\.2 key|simfile_version "0\.1"/,
  );
  assert.throws(
    () => simulationSource({ ...demo(), worldFiles: { Simfile: v01WithData, "places.json": "{}" } }),
    /0\.2 key|simfile_version "0\.1"/,
  );
});
