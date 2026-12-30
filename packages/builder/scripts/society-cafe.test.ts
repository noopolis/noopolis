// A whole mind run on the scripted test model, with the real Daimon payload: three agents walk into a cafe, Dev
// orders at the counter, hands cash, Max makes a flat white and Dev takes and drinks it; Gus on the terrace gets
// only the gist. The city around them is played by hand: home, then on the way, then at the cafe.
import { describe, expect, it } from "vitest";
import type { AgentMindSpec } from "./society-bodies.ts";
import { loadMindModule } from "./mind-payload.ts";
import { startSociety, type SocietyEvent, type SocietyOptions, type WorldObservation } from "./society-mind.ts";
import { societyModule, type SocietyModule } from "./society-payload.ts";

const script = (...steps: [string, object][]): string => "Script: " + steps.map(([verb, args]) => verb + " " + JSON.stringify(args)).join(" | ");
const there: [string, object] = ["go", { to: "Brewed Awakening" }];
const agent = (id: string, name: string, steps: [string, object][], extra: Partial<AgentMindSpec> = {}): AgentMindSpec =>
  ({ id, name, body: "llm", rules: "deterministic", voice: false, home: "home-1", brief: script(...steps), ...extra });
const agents = [
  agent("max", "Max", [there, ["go", { to: "counter" }], ["wait", { for: "table outside" }], ["say", { text: "@dev, what can I get you?" }],
    ["wait", { for: "flat white" }], ["take", { item: "cash 4" }], ["use", { thing: "espresso machine", action: "make flat white" }], ["say", { text: "@dev, flat white" }]]),
  agent("dev", "Dev", [there, ["go", { to: "counter" }], ["wait", { for: "@dev" }], ["say", { text: "@max one flat white please" }],
    ["hand", { item: "cash 4", to: "@max" }], ["take", { item: "flat white" }], ["use", { thing: "flat white", action: "drink" }]],
  { items: [{ id: "dev-cash", kind: "money", label: "cash", count: 12 }] }),
  agent("gus", "Gus", [there, ["go", { to: "terrace 1" }], ["say", { text: "@max, a table outside please", volume: "shout" }], ["read", {}], ["read", {}], ["read", {}]]),
];
const places: SocietyOptions["places"] = [
  { id: "home-1", name: "Household 1", kind: "home" },
  { id: "cafe", name: "Brewed Awakening", kind: "shop", members: ["max"], bundles: [
    { bundle: "room-with-rules", params: { rules: "No laptops at the counter." } },
    { bundle: "counter-service", params: { staff: ["max"], menu: [{ item: "flat white", price: 4, use: "drink" }] } },
    { bundle: "seating", params: { tables: 2, terrace: 1 } },
  ] },
];
const inMemory = (mind: SocietyModule): SocietyModule => ({ ...mind, openBrowserMemory: (options) => mind.openBrowserMemory({ ...options, ledger: "memory" }) });
const test = { source: "test", ref: "test", provider: "faux", model: "faux-1" } as const;

describe("a cafe scene on the scripted model", () => {
  it("walks in, orders, pays, makes, takes and drinks, and the terrace hears only the gist", async () => {
    const mind = inMemory(societyModule(await loadMindModule() as unknown as Record<string, unknown>));
    const acts: string[] = [];
    const going = new Set<string>();
    let done = false;
    const said: { agent: string; beat: number; text: string }[] = [];
    const post = (event: SocietyEvent): void => {
      if (event.kind === "say") said.push({ agent: event.agent, beat: event.beat, text: event.text });
      if (event.kind === "say") acts.push(event.agent + " " + (event.verb ?? "says") + " at " + (event.spot ? "the " + event.spot : event.where) + ": “" + event.text + "”");
      if (event.kind !== "act") return;
      acts.push(event.agent + " " + event.text);
      if ("go" in event && event.go) going.add(event.agent);
      if (event.text.includes("drinks the flat white")) done = true;
    };
    const regular = { id: "jo", name: "Jo", role: "Regular" };
    const started = await startSociety(mind, { agents, places, residents: [...agents, regular], models: { max: test, dev: test, gus: test }, narrator: null, local: null, seed: "cafe", beatMs: 0, post });
    // Step the simulation clock and the minds together. Advancing a clock on a wall-time
    // timer while a model call is in flight changes the order of the scripts under load.
    for (let tick = 0; tick < 720 && !done; tick++) {
      const seconds = 960 * 60 + tick * 5, minute = Math.floor(seconds / 60);
      const at = (id: string) => going.has(id) ? (minute > 965 ? { place: "cafe", moving: false } : { to: "cafe", moving: true }) : { place: "home-1", moving: false };
      const next: WorldObservation = { tick, simTimeSec: seconds, simSecondsPerTick: 5, time: String(Math.floor(minute / 60)).padStart(2, "0") + ":" + String(minute % 60).padStart(2, "0"), minute, agents: [...agents.map((a) => ({ id: a.id, ...at(a.id) })), { id: regular.id, place: "cafe", moving: false }] };
      started.observe(next);
      if (tick > 0) started.step();
      await started.idle();
    }
    started.stop();
    const text = acts.join("\n");
    for (const want of ["dev arrives at Brewed Awakening", "dev says at the counter: “@max one flat white please”", "dev holds out cash 4 to Max", "max takes cash 4 from Dev",
      "max makes a flat white at the espresso machine", "dev takes the flat white from the counter", "dev drinks the flat white"]) expect(text).toContain(want);
    // Every line said aloud links to what its model was given and what it answered, for See prompt.
    expect(said.length).toBeGreaterThan(1);
    for (const line of said) {
      const trace = started.line(line.agent, line.beat, line.text);
      expect(trace?.said).toBe(line.text);
      expect(trace?.asks.at(-1)?.prompt).toMatch(/\S/);
      expect(trace?.asks.at(-1)?.reply).toContain(line.text);
    }
    const files = await started.files();
    const world = (files.find((file) => file.path.endsWith("world.jsonl"))?.text ?? "").split("\n").filter(Boolean).map((line) => JSON.parse(line) as { kind: string; agent?: string; band?: string; text?: string });
    const wakes = world.filter((entry) => entry.kind === "wake" && entry.agent === "max").map((entry) => entry.text ?? "");
    expect(wakes.some((wake) => wake.includes("Your role here: Max (staff, serves customers") && wake.includes("Jo (Regular, customer")
      && wake.includes("at terrace 1"))).toBe(true);
    expect(wakes.find((wake) => wake.includes("You are in Household 1"))).not.toContain("Jo (Regular, customer");
    const gusHeard = world.filter((entry) => entry.kind === "heard" && entry.agent === "gus");
    expect(gusHeard.some((entry) => entry.band === "gist")).toBe(true);
    expect(gusHeard.every((entry) => !(entry.text ?? "").includes("one flat white please"))).toBe(true);
  }, 30000);
});

it("records a failed turn if preparing the prompt throws, without putting exception details in the record", async () => {
  const mind = inMemory(societyModule(await loadMindModule() as unknown as Record<string, unknown>));
  const broken = { ...mind, formatWorldWake: () => { throw Error("internal fixture detail"); } };
  const running = await startSociety(broken, { agents: agents.slice(0, 1), places, models: { max: test },
    narrator: null, local: null, seed: "failure", beatMs: 0, post() {} });
  try {
    // A solo resident can take up to 224 seconds before the first spontaneous wake.
    for (let tick = 0; tick < 46; tick++) {
      const elapsed = tick * 5, minute = 960 + Math.floor(elapsed / 60);
      running.observe({ tick, time: "16:0" + (minute - 960), minute, simTimeSec: 960 * 60 + elapsed, simSecondsPerTick: 5,
        agents: [{ id: "max", place: "cafe", moving: false }] });
      if (tick) running.step();
      await running.idle();
    }
    const record = (await running.files()).find(file => file.path.endsWith("world.jsonl"))?.text ?? "";
    expect(record).toContain('"outcome":"error"');
    expect(record).not.toContain("internal fixture detail");
    expect(record).not.toContain('"kind":"wake"');
  } finally { running.stop(); }
}, 30000);
