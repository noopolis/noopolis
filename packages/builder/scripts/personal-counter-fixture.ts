import type { MarketStock } from "./society-market-morning.ts";
import type { Item } from "@noopolis/model";
import type { AgentMindSpec, WorldView } from "./society-bodies.ts";
import { personalRuntime } from "./personal-runtime.ts";
import { mind } from "./society-autonomy-fixture.ts";
import type { SocietyOptions } from "./society-options.ts";
import { createTasks } from "./society-tasks.ts";
import { verbTools, type VerbOptions } from "./society-verbs.ts";
import { createWorld, worldPlace } from "./society-world.ts";

const own = (id: string, cash = 30): Item[] => [{ id: id + "-cash", kind: "money", label: "cash", count: cash }, { id: id + "-card", kind: "token", label: "debit card", count: 1 }];
export interface Visitor { id: string; name: string; at?: string; more?: Partial<AgentMindSpec>; thirst?: number; hunger?: number; cash?: number; bank?: number }
/** An invented small town: a café, a pharmacy desk, a station and two homes. Everybody decides alone, with real verbs, hands and money. No name equals an id. */
export function town(visitors: Visitor[], { start = 36000, market = undefined as MarketStock | undefined, staff = ["s1"], payment = "both", tables = 2, rules = undefined as number | undefined } = {}) {
  const home = worldPlace({ id: "h1", kind: "home", name: "Mill House" }), loft = worldPlace({ id: "h2", kind: "home", name: "Loft" });
  const packages = ["banking"], staffSpec = { s1: "Ruta Blom", s2: "Ivo Kern" } as Record<string, string>;
  const place = (id: string, name: string, kind: "shop" | "work", bundles: { bundle: string; params?: object }[]) => worldPlace({ id, name, kind, bundles } as never, packages);
  const cafe = place("p1", "Blue Cup", "shop", [
    { bundle: "room-with-rules" }, { bundle: "machine", params: { machine: "snack machine", menu: [{ item: "nut bar", price: 2, use: "eat" }] } },
    { bundle: "counter-service", params: { staff, payment, menu: [{ item: "flat white", price: 4, use: "drink" }, { item: "cheese roll", price: 6, use: "eat" }] } }, { bundle: "seating", params: { tables } }]);
  const desk = place("p2", "Corner Pharmacy", "shop", [{ bundle: "room-with-rules" }, { bundle: "counter-service", params: { staff: ["s2"], payment: "both", machine: "drawer", menu: [{ item: "cough syrup", price: 9 }] } }]);
  const places = [home, loft, cafe, desk], at = new Map<string, string>(), ways = new Map<string, { to: string; since: number }>();
  const person = (id: string, name: string, more: Partial<AgentMindSpec> = {}): AgentMindSpec => ({ id, name, home: "h1", body: "llm", rules: "stochastic", voice: false, ...more }) as AgentMindSpec;
  const agents = [...Object.entries(staffSpec).map(([id, name]) => person(id, name, { home: "h2", role: "Retired sailor" })),
    ...visitors.map(v => person(v.id, v.name, { items: own(v.id, v.cash), bank: { balance: v.bank ?? 100, creditLimit: 0 } as never, ...v.more }))];
  at.set("s1", "p1"); at.set("s2", "p2"); for (const v of visitors) at.set(v.id, v.at ?? "p1");
  const view: WorldView = { places, minute: Math.floor(start / 60), time: "10:00", tick: 0, simTimeSec: start, simSecondsPerTick: 1,
    where: id => { const way = ways.get(id); return way ? { place: undefined, to: way.to, moving: true } as never : { place: at.get(id), moving: false } as never; } };
  const world = createWorld({ market, seed: "town", agents, places, view, wake() {}, packages, ...(rules && { recordedRules: rules }) } as never);
  const settle = (from: Map<string, string>) => world.settle(from as never);
  settle(new Map());
  const tasks = createTasks(world), body = new Map(visitors.map(v => [v.id, v])), went: string[] = [];
  const verbs = (spec: AgentMindSpec, _: unknown, session: unknown) => verbTools({ mind, world, networks: [], transport: { send: async () => {}, roomMessages: async () => ({ messages: [] }) },
    phoneRoom: () => "", goPlace(id: string, to: string) { went.push(id + " " + to); ways.set(id, { to, since: world.seconds() }); }, board() {}, leave() {}, acted() {}, said() {}, wake() {}, sessionLength: session,
    interruptTask: tasks.interrupt, checkHomeAction: tasks.occupied, onHomeAction: (t: object) => { tasks.start({ ...t, startedSec: world.seconds() } as never); } } as unknown as VerbOptions, spec.id);
  const work: Promise<void>[] = [];
  const runtime = personalRuntime({ options: { seed: "town", agents, models: {} } as unknown as SocietyOptions, settings: { mode: "plain", expression: "personal" }, world, view, interrupt: tasks.interrupt,
    needs: id => { const v = body.get(id); return { hunger: v?.hunger ?? .1, hydration: v?.thirst ?? .1, fatigue: .1, stress: .1, arousal: .5 } as never; }, model() {}, track: p => { work.push(p); }, verbs: verbs as never, wakeSnap: new Map(), decided: new Map(), acted() {} });
  async function pass(seconds: number, until = () => false) {
    for (let i = 0; i < seconds && !until(); i++) {
      view.tick = (view.tick ?? 0) + 1; view.simTimeSec = start + view.tick; view.minute = Math.floor(view.simTimeSec / 60);
      const before = new Map([...at]);
      for (const [id, way] of ways) if (view.simTimeSec - way.since >= 60) { at.set(id, way.to); ways.delete(id); }
      if ([...at].some(([id, p]) => before.get(id) !== p)) settle(before);
      world.clock(view.tick); world.settle(new Map([...at])); tasks.advance(world.seconds()); runtime.step(view.tick);
      await Promise.all(work.splice(0)); await runtime.idle(false);
      for (const [id, v] of body) { const e = world.record.at(-1); if (e?.kind === "used" && e.agent === id && e.item) { if (e.action === "drink") v.thirst = 0; if (e.action === "eat") v.hunger = 0; } }
    }
  }
  const money = () => [...world.accounts.values()].reduce((n, a) => n + a.balance - a.owed, 0) + agents.reduce((n, a) => n + (world.of(a.id).items.find(i => i.label === "cash")?.count ?? 0), 0);
  const story = (kinds = ["say", "gesture", "bank", "spot", "used", "take", "ready", "go", "arrive"]) => world.record.filter(e => kinds.includes(e.kind) && !(e.kind === "used" && e.taskId)).map(e => [e.tick, e.agent, e.kind, e.text ?? e.action ?? e.spot ?? e.item ?? e.place].join(" "));
  return { world, pass, money, story, went, runtime };
}
