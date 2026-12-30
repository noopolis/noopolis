import assert from "node:assert/strict";
import { test } from "vitest";
import { prepareSession } from "../../../../simulation/live/index.ts";
import { doralG20Summit } from "../../../../simulation/summit/index.ts";
import { loadEngine } from "../../../../simulation/world/world-test-support.ts";
import { useMeasuredDoral } from "./doral-venue-test-support.ts";

test("the measured resort clears both lunch walks and returns the morning group on time", async () => {
  useMeasuredDoral();
  const { input, error } = prepareSession(doralG20Summit());
  assert.ok(input, error);
  const { minutesPerTick } = input;
  assert.ok(minutesPerTick);
  const session = (await loadEngine()).createSession(input);
  // Check between samples as well. A five-second step can cross the entire corner of a lodge.
  const positions = new Map<string, [number, number]>();
  const next = () => {
    const people = session.step().frame.agents;
    for (const p of people) {
      if (!p.at || p.mode !== "walk") { positions.delete(p.id); continue; }
      assert.ok(p.at[0] !== undefined && p.at[2] !== undefined, p.id);
      const x = (p.at[0] + 151.5) * 2.4, z = (p.at[2] + 13.5) * 2.4;
      const [u, v] = positions.get(p.id) ?? [x, z], dx = x - u, dz = z - v;
      positions.set(p.id, [x, z]);
      for (const [a, b] of [[-58.56, 146.4], [-65.04, 144.96]] as const) {
        const f = Math.max(0, Math.min(1, ((a - u) * dx + (b - v) * dz) / (dx * dx + dz * dz || 1)));
        assert.ok(Math.hypot(u + dx * f - a, v + dz * f - b) >= .375, p.id);
      }
    }
    return people;
  };
  const at = (minute: number) => {
    const target = Math.round((minute - input.settings.startMinute) / minutesPerTick);
    while (session.tick < target - 1) next();
    return next();
  };
  const morning = at(750).filter(p => p.place?.startsWith("legends-ballroom")).map(p => p.id).sort();
  assert.equal(morning.length, 13);
  assert.ok(at(840).every(p => p.mode !== "walk" || p.navigation !== "crowded"));
  for (const minute of [863, 915]) {
    const people = at(minute);
    assert.deepEqual(people.filter(p => p.place?.startsWith("legends-ballroom")).map(p => p.id).sort(), morning);
    assert.deepEqual(people.filter(p => p.mode === "walk" && p.navigation === "crowded"), []);
  }
}, 60_000);
