import { auditBehavior, buildBehaviorTrace } from "@noopolis/model";
import { expect, it } from "vitest";
import { equivalents } from "./interaction-equivalents.ts";

it("renames workpieces, tools and transfers together while a one-sided change still fails", () => {
  const agent = "martin", place = "flat", spot = "table", id = "placed/flat/0", item = "small cardboard box";
  const inventory = { tick: 0, kind: "portable-stock", items: [
    { id, place, spot, item }, { id: "s", item: "scissors", owner: agent },
  ] };
  const task = { tick: 1, kind: "used", taskId: "cut", place, room: "kitchen", agent, thing: spot, action: "cut cardboard",
    toolId: "s", materialId: id, durationSec: 10 };
  const end = { ...task, tick: 11, kind: "task_end", status: "completed" };
  const moved = { tick: 13, kind: "take", agent, place, spot, item, itemId: id, openingItem: id, count: 1 };
  const trace = buildBehaviorTrace({ worldEvents: [inventory, task, end, moved], durationSec: 20, simSecondsPerTick: 1 });
  const check = () => auditBehavior(trace).transfers.portable;
  expect(check()).toMatchObject({ checked: 5, errors: [] });
  expect(equivalents.find(e => e.name === "rename inventory identifiers")?.change(trace)).toBe(true);
  expect(check()).toMatchObject({ checked: 5, errors: [] });
  const finished = trace.tasks?.find(t => t.kind === "completed");
  if (!finished) throw Error("Missing cutting task");
  expect(finished.materialId).not.toBe(id);
  finished.materialId = id;
  expect(check().errors[0]?.summary).toContain("material");
});
