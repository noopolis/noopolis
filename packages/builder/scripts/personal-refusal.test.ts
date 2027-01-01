import type { Item } from "@noopolis/model";
import { expect, test } from "vitest";
import type { AgentMindSpec, WorldView } from "./society-bodies.ts";
import { personalRuntime } from "./personal-runtime.ts";
import { mind } from "./society-autonomy-fixture.ts";
import type { SocietyOptions } from "./society-options.ts";
import { createTasks } from "./society-tasks.ts";
import { verbTools, type VerbOptions } from "./society-verbs.ts";
import { createWorld, worldPlace } from "./society-world.ts";

const tool = (label: string): Item => ({ id: label, label, kind: "tool", count: 1 });

/** One small flat with real verbs, tasks and physical rules. Only Ana decides. Nobody else acts on their own. */
function flat(ana: Partial<AgentMindSpec>, hooks: Partial<VerbOptions> = {}) {
  const place = worldPlace({ id: "flat", kind: "home", name: "Flat" });
  const person = (id: string, more: Partial<AgentMindSpec> = {}): AgentMindSpec =>
    ({ id, name: id[0]!.toUpperCase() + id.slice(1), home: place.id, body: "llm", rules: "stochastic", voice: false, ...more });
  const agents = [person("ana", ana), person("ben")];
  const start = 32400;
  const office = worldPlace({ id: "office", kind: "work", name: "Office" });
  const view: WorldView = { places: [place, office], minute: start / 60, time: "09:00", tick: 0, simTimeSec: start, simSecondsPerTick: 1,
    where: () => ({ place: place.id, moving: false }) };
  const world = createWorld({ seed: "small", agents, places: [place, office], view, wake() {} });
  world.settle(new Map());
  for (const { id } of agents) world.of(id).spot = "kitchen";
  const tasks = createTasks(world);
  const verbs = (spec: AgentMindSpec) => verbTools({ mind, world, networks: [], transport: { send: async () => {}, roomMessages: async () => ({ messages: [] }) },
    phoneRoom: () => "", goPlace() {}, board() {}, leave() {}, acted() {}, said() {}, wake() {},
    checkHomeAction: tasks.occupied, onHomeAction: (task: Parameters<NonNullable<VerbOptions["onHomeAction"]>>[0]) => { tasks.start({ ...task, startedSec: world.seconds() }); }, ...hooks } as VerbOptions, spec.id);
  const work: Promise<void>[] = [];
  const runtime = personalRuntime({ options: { seed: "small", agents: agents.slice(0, 1), models: {} } as unknown as SocietyOptions, settings: { mode: "plain" }, world, view,
    needs: () => undefined, model() {}, track: p => { work.push(p); }, verbs, wakeSnap: new Map(), decided: new Map(), acted() {} });
  async function pass(seconds: number) {
    for (let i = 0; i < seconds; i++) {
      view.tick = (view.tick ?? 0) + 1;
      view.simTimeSec = start + view.tick;
      view.minute = Math.floor(view.simTimeSec / 60);
      world.clock(view.tick);
      tasks.advance(world.seconds());
      runtime.step(view.tick);
      await Promise.all(work.splice(0));
      await runtime.idle(false);
    }
  }
  const did = (verb = "") => world.record.filter(e => e.kind === "verb" && e.agent === "ana" && String(e.verb).startsWith(verb));
  const refused = () => did().filter(e => !e.ok).map(e => ({ at: e.tick, act: JSON.stringify([e.verb, e.params]), why: String(e.result) }));
  const act = async (id: string, verb: string, params: object) => {
    const agent = agents.find(a => a.id === id);
    await verbs(agent!).find(t => t.name === verb)!.execute("c", params);
  };
  return { world, tasks, pass, did, refused, act, agents, runtime };
}

const made = (m: ReturnType<typeof flat>) => m.did("use").some(e => e.ok && String((e.params as { action?: string }).action).startsWith("make "));
const walks = (m: ReturnType<typeof flat>) => m.did("go").filter(e => (e.params as { to?: string }).to === "kitchen").length;

test.each(["sees", "hears"])("an empty shelf is tried once, until the person %s that there is more", async how => {
  let yerba = 0;
  const m = flat({ goal: "" }, { reservePantry: (_id, _home, action) => /^make (?:mate|coffee|tea)$/.test(action) && !yerba ? "No free portion. Out of yerba." : undefined });
  await m.pass(3600);
  expect(m.refused()).toMatchObject([{ why: "No free portion. Out of yerba." }]);
  // She goes on with her day, and does not walk back only to look at the same empty shelf.
  expect(new Set(m.did().filter(e => e.ok).map(e => e.verb + JSON.stringify(e.params))).size).toBeGreaterThan(3);
  expect(walks(m)).toBeLessThan(3);
  yerba = 1;
  if (how === "sees") {
    m.world.left = [...m.world.left, { place: "flat", spot: "table", item: { id: "y", label: "yerba", kind: "goods", count: 1 }, transferId: "t" }];
    m.world.of("ana").spot = "kitchen";
  } else {
    m.world.of("ben").spot = m.world.of("ana").spot;
    m.world.speak("ben", "Ana, I bought yerba.", "normal");
    // Deliver the news, then leave the doorway clear for the rest of the supply test.
    await m.pass(5);
    m.world.of("ben").spot = "living room";
  }
  await m.pass(1500);
  expect(m.refused()).toHaveLength(1);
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
