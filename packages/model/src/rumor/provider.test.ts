import { test } from "vitest";
import assert from "node:assert/strict";
import { createDynamicsProvider, rumorAddressId } from "./provider.ts";
import { runRumor } from "./run.ts";
import { SECTION_BOUNDS } from "./section.ts";

test("the provider steps the same events as a direct run and survives a JSON snapshot", () => {
  const config = { k: 1, chat: "group" as const }, direct = runRumor(config, "seed-1").events;
  const p = createDynamicsProvider(), kinds: string[] = [];
  p.initialize({ config, seed: "seed-1" });
  for (let tick = 0; tick < 300; tick++) for (const e of p.step({ tick }).events) kinds.push(`${tick}|${e.kind}|${rumorAddressId(e.source)}|${rumorAddressId(e.target)}`);
  const q = createDynamicsProvider();
  q.restore(JSON.parse(JSON.stringify(p.snapshot())));
  for (let tick = 300; tick < 864; tick++) for (const e of q.step({ tick }).events) kinds.push(`${tick}|${e.kind}|${rumorAddressId(e.source)}|${rumorAddressId(e.target)}`);
  assert.deepEqual(kinds, direct.map((e) => `${e.tick}|${e.kind}|${e.source}|${e.target}`));
});

test("every resident stands inside the section in every tick", () => {
  const p = createDynamicsProvider();
  p.initialize({ config: { k: 1, chat: "off" }, seed: "seed-2" });
  for (let tick = 0; tick < 864; tick++) {
    for (const o of p.spatial().objects) {
      const [x, y] = o.position;
      assert.ok(x >= SECTION_BOUNDS.min[0] && x <= SECTION_BOUNDS.max[0] && y >= SECTION_BOUNDS.min[1] && y <= SECTION_BOUNDS.max[1], `${o.id} at ${x},${y}`);
    }
    p.step({ tick });
  }
});
