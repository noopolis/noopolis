import { expect, test } from "vitest";
import type { AgentMindSpec } from "./society-bodies.ts";
import { flat, tool } from "./personal-flat-fixture.ts";
import { blockers, tells } from "./personal-blockers.ts";
import type { Option } from "./personal-choice.ts";

// Version 27 is the lived morning with rule 25. Version 56, which plays now, leaves that rule off.
const WITH_25 = 27;
const made = (m: ReturnType<typeof flat>) => m.did("use").some(e => e.ok && String((e.params as { action?: string }).action).startsWith("make "));
const walks = (m: ReturnType<typeof flat>) => m.did("go").filter(e => (e.params as { to?: string }).to === "kitchen").length;

const tell = async (m: ReturnType<typeof flat>, line: string) => {
  m.world.of("ben").spot = m.world.of("ana").spot;
  m.world.speak("ben", line, "normal");
  // Deliver the news, then leave the doorway clear for the rest of the test.
  await m.pass(5);
  m.world.of("ben").spot = "living room";
};
const coffee = (m: ReturnType<typeof flat>) => m.refused().filter(r => r.act.includes("make coffee"));

test.each([
  ["sees that there is more", undefined, true],
  ["hears that there is more", "Ana, I bought coffee.", true],
  ["hears it in quite different words", "Ana, the espresso jar is topped up.", true],
  ["hears that it is no longer so", "Ana, we are not out of coffee any more.", true],
  ["hears about something else", "Ana, I bought yerba.", false],
  ["hears the words of the refusal about something else", "Ana, no need to hurry, a portion of cake is free.", false],
  ["hears the same again", "Ana, there is no coffee left.", false],
  ["hears a question", "Ana, is there coffee?", false],
  ["hears about another place", "Ana, there is coffee at the office.", false],
])("an empty shelf is tried once, and again after the person %s", async (_how, line, again) => {
  let stock = 0;
  const m = flat({ goal: "" }, { reservePantry: (_id, _home, action) => action === "make coffee" && !stock ? "No free portion. Out of coffee." : undefined }, false, WITH_25);
  await m.pass(3600);
  expect(coffee(m)).toMatchObject([{ why: "No free portion. Out of coffee." }]);
  // She goes on with her day, and does not walk back only to look at the same empty shelf.
  expect(new Set(m.did().filter(e => e.ok).map(e => e.verb + JSON.stringify(e.params))).size).toBeGreaterThan(3);
  expect(walks(m)).toBeLessThan(3);
  stock = 1;
  if (line) await tell(m, line);
  else {
    m.world.left = [...m.world.left, { place: "flat", spot: "table", item: { id: "y", label: "coffee", kind: "goods", count: 1 }, transferId: "t" }];
    m.world.of("ana").spot = "kitchen";
  }
  await m.pass(1500);
  expect(coffee(m)).toHaveLength(1);
  expect(made(m)).toBe(again);
});

test.each([
  ["before rule 25 a word of the refusal is enough to try again", 46, true],
  ["since rule 25 only news of the object in the way is enough", WITH_25, false],
] as const)("%s", async (_what, rules, again) => {
  let stock = 0;
  const m = flat({ goal: "" }, { reservePantry: (_id, _home, action) => action === "make coffee" && !stock ? "No free portion. Out of coffee." : undefined }, false, rules);
  await m.pass(3600);
  expect(coffee(m)).toHaveLength(1);
  stock = 1;
  await tell(m, "Ana, no need to hurry, a portion of cake is free.");
  await m.pass(1500);
  expect(made(m)).toBe(again);
});

test.each([["rule 25", WITH_25], ["before it", 48]] as const)("what stood in the way is remembered past the morning, under %s", async (_what, rules) => {
  let stock = 0;
  const m = flat({ goal: "" }, { reservePantry: (_id, _home, action) => action === "make coffee" && !stock ? "No free portion. Out of coffee." : undefined }, false, rules);
  await m.pass(3600);
  const clock = m.runtime.clocks.get("ana")!, saved = clock.save();
  clock.load(saved);
  expect(clock.save()).toBe(saved);
  await m.pass(1500);
  expect(coffee(m)).toHaveLength(1);
  stock = 1;
  await tell(m, "Ana, I bought coffee.");
  await m.pass(1500);
  expect(coffee(m)).toHaveLength(1);
  expect(made(m)).toBe(true);
});

const drawing: Partial<AgentMindSpec> = { goal: "Finish the balcony drawing.", age: 30, items: [tool("colored pencils"), tool("drawing book")] };
const drew = (m: ReturnType<typeof flat>) => m.did("use").filter(e => /^(draw|sketch)\b/.test(String((e.params as { action?: string }).action)));

test("a drawing without paper is refused once, and starts when paper is there", async () => {
  // Ben takes the book in the same second in which she reaches for it.
  const m = flat(drawing, { onUse() {}, checkHomeAction: () => undefined });
  const take = (id: string, label: string) => { const me = m.world.of(id); me.items = me.items.filter(i => i.label !== label); };
  const before = m.world.targets;
  m.world.targets = id => { const menu = before(id); take("ana", "drawing book"); return menu; };
  await m.pass(600);
  expect(m.refused().filter(r => /draw|sketch/.test(r.act))).toMatchObject([{ why: expect.stringContaining("paper") as string }]);
  expect(m.did().filter(e => e.ok).length).toBeGreaterThan(3);
  m.world.targets = before;
  m.world.addItem("ana", tool("sketchbook"));
  await m.pass(900);
  expect(drew(m).filter(e => e.ok).length).toBeGreaterThan(0);
  expect(m.world.record.some(e => e.kind === "used" && e.materialId === "sketchbook" && e.toolId === "colored pencils")).toBe(true);
  expect(m.refused().filter(r => /draw|sketch/.test(r.act))).toHaveLength(1);
});

test("full hands leave an offered thing with its owner, and take it once a hand is free", async () => {
  const m = flat({ goal: "", items: [tool("atlas"), tool("lamp")].map(i => ({ ...i, id: i.label + "-new" })) });
  m.world.of("ana").own = new Set();
  m.world.addItem("ben", tool("vase"));
  const offer = () => m.act("ben", "hand", { item: "vase", to: "@ana" });
  await offer();
  expect(m.world.offers).toHaveLength(1);
  await m.pass(20);
  // She sees that she has no free hand, so she does not even try.
  expect(m.world.offers).toHaveLength(1);
  await m.pass(900);
  expect(m.did("take")).toEqual([]);
  m.world.of("ana").spot = "kitchen";
  await m.act("ana", "hand", { item: "lamp", to: "table" });
  await offer();
  await m.pass(60);
  expect(m.did("take")).toMatchObject([{ ok: true, params: { item: "vase" } }]);
  expect(m.refused()).toEqual([]);
});

test("a kettle that somebody uses is left alone, and used when it is free", async () => {
  const m = flat({ goal: "" });
  await m.act("ben", "use", { thing: "kettle", action: "boil water" });
  const busy = m.tasks.current("ben");
  expect(busy?.prop).toBe("kettle");
  const end = (busy?.startedSec ?? 0) + (busy?.durationSec ?? 0) - m.world.seconds();
  await m.pass(end - 1);
  expect(m.did("use").filter(e => (e.params as { thing?: string }).thing === "kettle")).toEqual([]);
  m.world.of("ana").spot = "kitchen";
  await m.pass(1500);
  expect(made(m)).toBe(true);
  expect(m.refused()).toEqual([]);
});

test("whatever the world refuses, no act is tried twice while nothing changes", async () => {
  const m = flat(drawing, { checkHomeAction: () => "That is broken." });
  await m.pass(7200);
  const acts = m.refused().map(r => r.act.replace(/ for \d+ min/, ""));
  expect(acts.length).toBeGreaterThan(3);
  expect(new Set(acts).size).toBe(acts.length);
});

test("a trip the city refuses is tried once, and again from another place or after news", async () => {
  const trips: number[] = [];
  const m = flat({ goal: "", day: [{ at: 541, to: "office", by: "Bus" }] }, { goPlace() { trips.push(m.world.seconds()); } });
  // The city answers a moment after she sets out.
  const pass = async (seconds: number) => {
    for (let i = 0; i < seconds; i++) {
      const before = trips.length;
      await m.pass(1);
      if (trips.length > before) m.runtime.blocked("ana", "You couldn't reach Office that way.");
    }
  };
  await pass(900);
  expect(trips).toHaveLength(1);
  expect(m.did().filter(e => e.ok && e.tick > 90).length).toBeGreaterThan(3);
  m.world.of("ben").spot = m.world.of("ana").spot;
  m.world.speak("ben", "Ana, you can reach the office again.", "normal");
  await pass(300);
  expect(trips).toHaveLength(2);
});

const option = (verb: Option["verb"], params: Record<string, string>, goal = "x"): Option => ({ verb, params, goal, drive: "duty", finish: true });
test.each([
  ["drawing without paper", option("use", { thing: "pencils", action: "draw" }), [{ object: "paper", place: "flat", state: "missing" }],
    ["There is a sketch pad on the desk."], ["The pencils are on the desk.", "You need paper to draw.", "I bought a novel."]],
  ["a trip that the city refuses", option("go", { to: "Office" }, "visit/office"), [{ object: "Office", place: "office", state: "unknown" }],
    ["Work is open again.", "The office is no longer closed."], ["The office is shut.", "You can reach the park.", "I want to go to work."]],
  ["a busy kettle", option("use", { thing: "kettle", action: "boil water" }), [{ object: "kettle", place: "flat", state: "used by ben" }],
    ["The kettle is free."], ["I bought coffee.", "The stove is free.", "The kettle is still busy."]],
  ["a thing that is not there", option("take", { item: "colored pencils" }), [{ object: "colored pencils", place: "flat", state: "missing" }],
    ["Your pencils are on the table.", "I found a pencil."], ["Your paper is on the table.", "The pencils are gone."]],
])("%s names the object, and only news about it counts", async (_what, act, about, news, other) => {
  const m = flat({ goal: "", items: [tool("colored pencils")] });
  m.world.of("ana").spot = m.world.of("ben").spot = "kitchen";
  if (act.params.item) m.world.of("ana").items = [];
  if (act.params.thing === "kettle") await m.act("ben", "use", act.params);
  const found = blockers(m.world, "ana", act);
  expect(found.map(({ object, place, was, known }) => ({ object, place, state: known ? was : "unknown" }))).toEqual(about);
  const frees = (line: string) => found.some(b => tells(m.world, "flat", b, line));
  expect(news.filter(line => !frees(line))).toEqual([]);
  expect(other.filter(frees)).toEqual([]);
});
