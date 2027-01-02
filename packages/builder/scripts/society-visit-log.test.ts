import { expect, it } from "vitest";
import { movesToday } from "./society-visit-log.ts";
import type { WorldEntry } from "./society-world.ts";

const KINDS = ["go", "arrive", "say", "board", "leave", "bank"];

/** The rule as it is meant: walk back to the session's start or to an entry from the day before. */
function byWalkingBack(record: readonly WorldEntry[], id: string, minute: number): WorldEntry[] {
  const found: WorldEntry[] = [];
  for (let i = record.length - 1; i >= 0; i -= 1) {
    const entry = record[i]!;
    if (entry.minute > minute || entry.kind === "session") break;
    if (entry["agent"] === id && ["go", "board", "leave", "arrive"].includes(entry.kind)) found.unshift(entry);
  }
  return found;
}

it("finds the same moves as a walk back through the record, over midnights, sessions and a reopened run", () => {
  const record: WorldEntry[] = [];
  let seed = 7;
  const draw = (n: number): number => (seed = (seed * 48271) % 2147483647) % n;
  for (let tick = 0, minute = 1380; tick < 3000; tick += 1) {
    minute = (minute + (draw(5) ? 0 : draw(40))) % 1440;
    record.push({ kind: draw(400) ? KINDS[draw(6)]! : "session", agent: "p" + draw(3), minute, time: "", tick });
    if (tick === 900) record.unshift({ kind: "arrive", agent: "p1", minute: 5, time: "", tick: 0 });
    for (const at of [minute, (minute + 30) % 1440, draw(1440)]) {
      const id = "p" + draw(3);
      expect(movesToday({ record }, id, at)).toEqual(byWalkingBack(record, id, at));
    }
  }
});

it("reads each entry once, however often somebody asks", () => {
  let reads = 0;
  const entries: WorldEntry[] = Array.from({ length: 4000 }, (_, tick) => ({ kind: "say", agent: "ana", minute: 600, time: "", tick }));
  const record = new Proxy(entries, { get(list, key, self) { if (typeof key === "string" && /^\d+$/.test(key)) reads += 1; return Reflect.get(list, key, self) as unknown; } });
  for (let i = 0; i < 1000; i += 1) movesToday({ record }, "ana", 600);
  expect(reads).toBeLessThan(4000 + 3 * 1000);
});
