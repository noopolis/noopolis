import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import type { AgentMindSpec, MindPlace } from "./society-bodies.ts";
import { loadMindModule } from "./mind-payload.ts";
import { listMemories } from "./society-memory.ts";
import { startSociety, type SocietyEvent } from "./society-mind.ts";
import { societyModule, type RunFile, type SocietyModule } from "./society-payload.ts";

const places: MindPlace[] = [
  { id: "home-1", name: "Household 1", kind: "home" },
  { id: "east-market", name: "East Market", kind: "shop" },
];
const agent = (id: string, name: string): AgentMindSpec => ({ id, name, body: "llm", rules: "deterministic", voice: false, home: "home-1" });
const test = { source: "test", ref: "test", provider: "faux", model: "faux-1" } as const;
const sha256 = (text: string): string => createHash("sha256").update(text).digest("hex");
const lines = (file: RunFile | undefined): unknown[] => (file?.text ?? "").split("\n").filter(Boolean).map((line) => JSON.parse(line) as unknown);

/** Node has no IndexedDB; the society keeps its memory ledger in memory here, the same Mneme JSONL. */
const inMemory = (mind: SocietyModule): SocietyModule => ({ ...mind, openBrowserMemory: (options) => mind.openBrowserMemory({ ...options, ledger: "memory" }) });

describe("society capture", () => {
  it("distinguishes a spoken line, a deliberate pause and a turn without action from the model's private reply", async () => {
    const mind = inMemory(societyModule(await loadMindModule() as unknown as Record<string, unknown>));
    const events: SocietyEvent[] = [];
    const nora = { ...agent("nora", "Nora Lin"), brief: 'Script: say {"text":"Tea?"} | wait {}' };
    const run = await startSociety(mind, { agents: [nora], places, models: { nora: test },
      narrator: null, local: null, seed: "evening", beatMs: 0, post: event => events.push(event) });
    try {
      let turns = 0;
      for (let tick = 0; tick < 60 && turns < 3; tick++) {
        const elapsed = Math.floor(tick / 2);
        run.observe({ time: "09:" + String(elapsed).padStart(2, "0"), minute: 540 + elapsed, day: 0, tick, simTimeSec: 32400 + tick * 30,
          agents: [{ id: "nora", place: "home-1", moving: false }] });
        if (tick) run.step();
        await run.idle();
        turns = events.filter(event => event.kind === "state" && event.note === "thought").length;
      }
      expect(events.filter(event => event.kind === "say")).toMatchObject([{ text: "Tea?" }]);
      expect(events.filter(event => event.kind === "act")).toMatchObject([{ text: "waits" }]);
      expect((await run.history("nora")).decisions.map(d => d.chose)).toEqual(["no action", "waits", "speaks"]);
    } finally { run.stop(); }
  }, 30000);

  it("exports each model agent's Daimon records and Mneme ledger at a local run's paths", async () => {
    const mind = inMemory(societyModule(await loadMindModule() as unknown as Record<string, unknown>));
    const events: SocietyEvent[] = [];
    let wakes = 0;
    let finished = (): void => undefined;
    const done = new Promise<void>((resolve) => { finished = resolve; });
    const post = (event: SocietyEvent): void => {
      events.push(event);
      if (event.kind === "state" && event.note === "thought" && (wakes += 1) === 4) finished();
    };
    const started = await startSociety(mind, { agents: [agent("nora", "Nora Lin"), agent("ari", "Ari Moss")], places, models: { nora: test, ari: test }, narrator: null, local: null, seed: "evening", beatMs: 5, post });
    started.observe({ time: "07:30", minute: 450, agents: [{ id: "nora", place: "home-1", moving: false }, { id: "ari", place: "home-1", moving: false }] });
    await done;
    started.stop();
    const files = await started.files();
    const paths = files.map((file) => file.path.replace(/\/\d{13}-[^/]+\//, "/<turn>/").replace(/\/turns\/[^/]+\.json$/, "/turns/<turn>.json").replace(/\/world-trajectories\/[^/]+\.json$/, "/world-trajectories/<turn>.json"));
    for (const id of ["ari", "nora"]) {
      expect(paths).toContain("organization/raw/daimon/" + id + "/causal.jsonl");
      for (const name of ["manifest.json", "provider-exchange.json", "events.ndjson", "pi-session.jsonl"]) {
        expect(paths).toContain("organization/private/daimon/" + id + "/private-training/pi/raw/turns/<turn>/" + name);
      }
      expect(paths).toContain("organization/raw/mneme/" + id + "/events.jsonl");
      expect(paths).toContain("organization/raw/mneme/" + id + "/causal.jsonl");
    }
    const byPath = new Map(files.map((file) => [file.path, file.text]));
    for (const file of files.filter((entry) => entry.path.endsWith("/manifest.json"))) {
      const manifest = JSON.parse(file.text) as { schema: string; files: Record<string, string>; integrity: { files: Record<string, { sha256: string }> } };
      expect(manifest.schema).toBe("daimon.pi.raw_training_capture.v2");
      for (const [key, name] of Object.entries(manifest.files)) expect(sha256(byPath.get(file.path.replace("manifest.json", name)) ?? "")).toBe(manifest.integrity.files[key]?.sha256);
    }
    const exchanges = files.filter((file) => file.path.endsWith("/provider-exchange.json")).map((file) => JSON.parse(file.text) as { requests: { response?: { status: number } }[] });
    expect(exchanges.length).toBeGreaterThan(0);
    for (const exchange of exchanges) expect(exchange.requests.every((request) => request.response?.status === 200) && exchange.requests.length > 0).toBe(true);
    expect(paths.filter((entry) => !/^organization\/(raw\/(daimon|mneme)|private\/daimon)\/[a-z]+\/(causal\.jsonl|events\.jsonl|private-training\/pi\/raw\/turns\/<turn>\/)/.test(entry))).toEqual(["organization/raw/noopolis/world.jsonl"]);
    // The world record: the verbs each agent called and what every listener heard of each line.
    const world = lines(files.find((file) => file.path === "organization/raw/noopolis/world.jsonl"));
    expect(world).toContainEqual(expect.objectContaining({ kind: "verb", verb: "say", agent: "nora" }));
    expect(world).toContainEqual(expect.objectContaining({ kind: "heard", agent: "ari", band: "clear" }));
    expect(events).toContainEqual(expect.objectContaining({ kind: "heard", agent: "ari", band: "clear", text: expect.stringContaining("meet me") }));
    for (const event of lines(files.find((file) => file.path === "organization/raw/daimon/nora/causal.jsonl"))) expect(event).toMatchObject({ version: "noopolis.causal-event.v1", principal_id: "agent:nora" });
    expect(lines(files.find((file) => file.path === "organization/raw/mneme/nora/events.jsonl")).length).toBeGreaterThan(0);
    expect(JSON.stringify(files)).not.toContain("sk-");
    // The ledger holds the loop's turn notes too; an agent's memory list shows only what it registered.
    expect((await listMemories(mind, "nora")).map((memory) => memory.text)).toEqual(["Asked Ari Moss to meet at East Market."]);
  }, 30000);
});
