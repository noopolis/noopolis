import { expect, it } from "vitest";
import { mind, setup } from "./society-autonomy-fixture.ts";
import { useThing } from "./society-use.ts";
import { verbTools } from "./society-verbs.ts";

function bedroom() {
  const { where, world } = setup();
  const me = world.of("lucia");
  me.spot = "bedroom";
  const phone = { id: "personal-phone", label: "phone", kind: "tool" as const, count: 1 };
  me.items = [phone];
  const effects: string[] = [];
  const tools = verbTools({
    mind, world, networks: [], phoneRoom: () => "",
    transport: { roomMessages: async () => ({ messages: [] }), send: async () => { effects.push("sent"); } },
    onSleep: id => { where[id] = { moving: false, place: "flat", sleeping: true }; return "You fall asleep."; },
    goPlace: () => effects.push("go"), board: () => effects.push("board"), leave: () => effects.push("leave"),
    acted: () => {}, said: () => effects.push("speech"), wake: () => effects.push("wake"), onBlocked: () => effects.push("blocked"),
  }, "lucia");
  const act = async (name: string, params: object) => {
    const tool = tools.find(t => t.name === name);
    if (!tool) throw Error("Missing tool");
    return (await tool.execute(name, params)).content.map(p => p.text).join("");
  };
  return { world, me, phone, effects, act, where };
}

it("checks for sleep when a queued tool executes, even within one parallel response", async () => {
  const { world, me, phone, act, where, effects } = bedroom();
  const results = await Promise.all([
    act("use", { thing: "bed", action: "sleep" }),
    act("hand", { item: "phone", to: "here" }),
    act("go", { to: "kitchen" }),
    act("read", { from: "here" }),
    act("take", { item: "phone" }),
    act("say", { text: "Hi" }),
    act("use", { thing: "book", action: "read" }),
    act("wait", { for: "15:00" }),
    act("leave", {}),
  ]);
  expect(results[0]).toContain("fall asleep");
  expect(results.slice(1)).toEqual(Array(8).fill("You are asleep."));
  expect(me.items).toEqual([phone]);
  expect(world.left).toEqual([]);
  expect(effects).toEqual([]);
  expect(world.record.filter(e => e.kind === "verb").map(e => e.ok)).toEqual([true, ...Array(8).fill(false)]);
  where.lucia = { place: "flat", moving: false, sleeping: false };
  await act("hand", { item: "phone", to: "here" });
  expect(world.left.map(e => e.item.id)).toEqual(["personal-phone"]);
});

it("a bedroom is not evidence of lying down, for either the menu or a stale command", async () => {
  const { world, me, act } = bedroom();
  const menu = () => world.targets("lucia").dependent?.["use.action"]?.options.bed;
  const up = () => act("use", { thing: "bed", action: "get up" });
  expect(menu()).toContain("lie down");
  expect(menu()).not.toContain("get up");
  expect(await up()).toBe("You are already up.");
  expect(world.record.at(-1)).toMatchObject({ kind: "verb", verb: "use", ok: false });
  expect(world.record.some(e => e.kind === "used")).toBe(false);
  await act("use", { thing: "bed", action: "lie down" });
  expect(me.sitting).toBe(true);
  expect(menu()).toContain("get up");
  expect(await up()).toContain("get up");
  expect(me.sitting).toBe(false);
  expect(menu()).not.toContain("get up");
  expect(await up()).toBe("You are already up.");
});

it("timed bed actions update posture before the task hook, including an interruption", () => {
  const { world, me } = bedroom();
  const changed: boolean[] = [];
  const doIt = (action: string) => useThing(world, "lucia", "bed", action, () => {}, { onHomeAction: () => changed.push(me.sitting) });
  expect(doIt("lie down")).toContain("You start");
  expect(doIt("get up")).toContain("You start");
  expect(doIt("get up")).toBe("You are already up.");
  expect(changed).toEqual([true, false]);
});
