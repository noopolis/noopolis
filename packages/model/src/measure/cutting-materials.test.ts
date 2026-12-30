import { expect, it } from "vitest";
import { cardboardSupply } from "../bundles/home-equipment.ts";
import { auditBehavior, interactionEvidence } from "./behavior-audit.ts";
import { buildBehaviorTrace } from "./index.ts";

const place = "flat", spot = "table", agent = "a", item = "large cardboard box", id = "placed/flat/0";
const tools = [{ id: "s", item: "scissors", owner: agent }, { id: "sb", item: "scissors", owner: "b" }];
const box = { id, place, spot, item };
const stock = { tick: 0, kind: "portable-stock", items: [box, ...tools] };
const work = { tick: 1, kind: "used", taskId: "cut", place, room: "kitchen", agent, thing: spot, action: "cut cardboard",
  toolId: "s", materialId: id, durationSec: 10 };
const done = { ...work, tick: 11, kind: "task_end", status: "completed" };
const take = { tick: 3, kind: "take", agent: "b", place, spot, count: 1, item, itemId: id, openingItem: id };
const make = (...worldEvents: Record<string, unknown>[]) => buildBehaviorTrace({ worldEvents, durationSec: 20, simSecondsPerTick: 1 });
const check = (...events: Record<string, unknown>[]) => auditBehavior(make(...events)).transfers.portable;

it("distinguishes a physical supply from a mention, drawing or somebody else's box", () => {
  for (const s of ["cardboard", item, "corrugated cardboard sheet", "A folded cardboard box", "piece of cardboard"])
    expect(cardboardSupply(s)).toBe(true);
  for (const s of ["cardboard garage sketches", "no cardboard", "picture of cardboard", "scissors", "a cardboard sign"])
    expect(cardboardSupply(s)).toBe(false);
  expect(check(stock, work, done)).toMatchObject({ checked: 4, errors: [], supplies: [{ recorded: true, materialId: id }] });
  for (const source of [{ ...box, item: "garage sketches" }, { ...box, spot: "desk" }, { ...box, place: "next" },
    { id, item, owner: "b" }]) {
    expect(check({ ...stock, items: [...tools, source] }, work).errors[0]?.summary).toContain("material");
  }
  expect(check({ ...stock, items: [...tools, { id, item, owner: agent }] }, work, done).errors).toEqual([]);
});

it("requires the same material during work and allows interruption after removal", () => {
  expect(check(stock, work, take, done).errors.some(e => e.summary.includes("out of reach"))).toBe(true);
  expect(check(stock, work, take, { ...done, tick: 4, status: "interrupted" }).errors).toEqual([]);
  expect(check(stock, work, take, { ...take, tick: 4, kind: "leave-item", openingItem: undefined, transferId: "d" }, done)
    .errors.some(e => e.summary.includes("out of reach"))).toBe(true);
  expect(check(stock, work, { ...done, materialId: "s" }).errors[0]?.summary).toContain("material");
  expect(check(stock, work, { ...work, tick: 2, agent: "b", taskId: "cut2", toolId: "sb" }).errors[0]?.summary).toContain("already in use");
  expect(check(stock, { ...work, materialId: undefined }).errors[0]?.summary).toContain("material");
});

it("keeps prior cuts with recorded scissors and unknown material incomplete", () => {
  const t = make({ ...stock, items: tools }, { ...work, materialId: undefined }, { ...done, materialId: undefined });
  const a = auditBehavior(t);
  expect(a.transfers.portable).toMatchObject({ checked: 2, errors: [], supplies: [{ recorded: false }] });
  expect(interactionEvidence(t, a)).toContain("cutting material identity");
});
