// A society run without a page: what a listener remembers, contagion that replays with its seed, a dream that leaves
// the awake session alone, beats the caller steps, the private capture apart from the portable files, and a design
// read for a headless run exactly as the workbench reads it for a live one.
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { emptySociety, setAgentMind, validateSociety, type ContagionConfig, type Society } from "@noopolis/model";
import { registryDocument } from "../src/simulation/catalog/index.ts";
import { profileRunAgents, startProfileRun, stopProfileRun } from "../src/workbench/shared/index.ts";
import type { AgentMindSpec, Whereabouts, WorldView } from "./society-bodies.ts";
import { runCapture } from "./society-capture.ts";
import type { Council } from "./society-council.ts";
import { headlessSocietyInput, loadMindModule, societyModule, startSociety, WORLD_RECORD, type RunModel, type SocietyEvent, type SocietyModule } from "./society-headless.ts";
import { lineRecords } from "./society-lines.ts";
import { agentMemory, listMemories } from "./society-memory.ts";
import type { PiSession } from "./society-payload.ts";
import { createTalkBridge, inFlight } from "./society-talk-bridge.ts";
import { createWorld, worldPlace } from "./society-world.ts";

const mind = societyModule(await loadMindModule() as unknown as Record<string, unknown>);
const test: RunModel = { source: "test", ref: "test", provider: "faux", model: "faux-1" };
const person = (id: string, name: string, extra: Partial<AgentMindSpec> = {}): AgentMindSpec => ({ id, name, body: "mechanical", rules: "deterministic", voice: false, home: "flat", ...extra });
const parts = [{ name: "Persona", voice: "Keeps it light." }, { name: "Shadow", voice: "Holds the secret." }];
const jsonl = (text: string | undefined): Record<string, unknown>[] => (text ?? "").split("\n").filter(Boolean).map((line) => JSON.parse(line) as Record<string, unknown>);
const covid = validateSociety(registryDocument("society/scene-covid-couple"));

const contagion: ContagionConfig = {
  pathogen: "COVID-19", initialInfected: ["a"], randomInitial: { pool: ["b", "c", "d"], count: 1 }, baseSpreadPerMinute: 0.01, asymptomaticFactor: 0.4, treatedFactor: 0.08,
  incubationMinutes: [60, 600], initialSymptomMinutes: [30, 300], randomInitialSymptomMinutes: [30, 600], presymptomaticMinutes: 60, prodromeMinutes: [30, 300],
  dispatchDelayMinutes: [30, 120], severeChance: 0.4, responders: [], visitMinutes: 25, recoveryMinutes: 5760, vulnerableAge: 65,
};

/** Agents in one room of a real world, on a clock the test moves, behind a real talk bridge. */
function bridged(agents: AgentMindSpec[], seed: string, line?: string, rules?: ContagionConfig) {
  const clock = { minute: 600 };
  const at: Whereabouts = { place: "flat", moving: false };
  // Normal speech reaches 8 m here. The open kitchen is 7 m away, outside is 9 m.
  const flat = worldPlace({ id: "flat", name: "The flat", kind: "home", bundles: [{ bundle: "room-with-rules", params: { quiet: 0.8, spots: ["sofa", "kitchen"] } }] });
  const view: WorldView = { time: "10:00", get minute() { return clock.minute; }, places: [flat], where: () => at };
  const world = createWorld({ seed, agents, places: [flat], view, wake: () => undefined });
  const flight = inFlight();
  const bridge = createTalkBridge({
    mind, seed, agents, world, view, records: lineRecords(), contagion: rules, localModel: false, track: flight.track,
    cast: () => "", speak: () => (line === undefined ? null : async () => line), transcript: () => undefined,
    onSay: () => undefined, onCouncil: () => undefined, onInner: () => undefined, onAct: () => undefined, onFailed: (error) => { throw error; },
  });
  return { bridge, clock, flight, world };
}

describe("contagion in a run", () => {
  const epidemic = (seed: string) => {
    const { bridge, clock, world } = bridged(["a", "b", "c", "d", "e"].map((id) => person(id, id.toUpperCase())), seed, undefined, contagion);
    for (let beat = 0; beat < 100; beat += 1) { bridge.step(beat); clock.minute += 15; }
    return world.record.filter((entry) => entry.kind === "health");
  };

  it("rolls the same epidemic from the same seed and another from another seed", () => {
    const first = epidemic("almagro");
    expect(first.some((entry) => entry["event"] === "infected") && first.some((entry) => entry["event"] === "symptoms")).toBe(true);
    expect(epidemic("almagro")).toEqual(first);
    expect(epidemic("palermo")).not.toEqual(first);
  });
});

describe("what a listener remembers of a line", () => {
  const LINE = "I woke up with a fever and could not find the thermometer anywhere";
  const texts = async (id: string): Promise<string[]> => (await listMemories(mind, id)).map((memory) => memory.text);

  /** One line from the sofa, heard clearly beside it, in part from the kitchen and only as talk from outside. */
  const hearLine = async (run: string) => {
    const ids = ["speaker", "beside", "kitchen", "outside"].map((id) => run + "-" + id);
    const { bridge, flight, world } = bridged(ids.map((id) => person(id, "Person " + id, { voice: true })), run, LINE);
    const [speaker = "", beside = "", kitchen = "", outside = ""] = ids;
    for (const id of [speaker, beside]) world.of(id).spot = "sofa";
    world.of(kitchen).spot = "kitchen";
    Object.assign(world.of(outside), { spot: "sofa", outside: true });
    bridge.step(0);
    await flight.idle();
    const heard = (id: string): string => String(world.record.find((entry) => entry.kind === "heard" && entry.agent === id)?.["text"]);
    return { speaker, beside, kitchen, outside, heard };
  };

  it("keeps the whole line only for the speaker and whoever heard it clearly", async () => {
    let kept = 0, missed = 0;
    // Each run's seed masks other words, so the kitchen catches the fever in some runs and misses it in others.
    for (const run of ["one", "two", "three", "four", "five", "six", "seven", "eight"]) {
      const { speaker, beside, kitchen, outside, heard } = await hearLine(run);
      expect(await texts(speaker)).toEqual([expect.stringContaining("said: \"" + LINE + "\"")]);
      expect(await texts(beside)).toEqual(await texts(speaker));
      expect(heard(kitchen)).not.toBe(LINE);
      const share = await texts(kitchen);
      expect(share.join()).not.toContain(LINE);
      if (/\bfever\b/.test(heard(kitchen))) { kept += 1; expect(share).toEqual([expect.stringContaining("said: \"" + heard(kitchen) + " (partly heard)\"")]); }
      else { missed += 1; expect(share).toEqual([]); }
      expect(heard(outside)).toMatch(/ talking at the sofa$/);
      expect(await texts(outside)).toEqual([]);
    }
    expect(kept).toBeGreaterThan(0);
    expect(missed).toBeGreaterThan(0);
  });

  it("brackets a gist and names a stranger as the listener would", async () => {
    const agents = [person("gist-speaker", "Rosa Paz", { voice: true }), person("gist-listener", "Bo", { voice: true })];
    const { bridge, flight, world } = bridged(agents, "gist", LINE);
    const speak = world.speak;
    // A spot named after the doctor makes the gist itself worth keeping.
    world.speak = (...args) => ({ ...speak(...args), heardDetails: [{ agent: "gist-listener", band: "gist", text: "someone talking at the doctor", who: "someone" }] });
    bridge.step(0);
    await flight.idle();
    expect(await texts("gist-listener")).toEqual([expect.stringContaining(", someone said: \"(someone talking at the doctor)\"")]);
  });
});

describe("the capture of a run", () => {
  it("dreams in a session of its own and leaves the awake one open", async () => {
    const capture = runCapture(mind, "dream", []);
    const model = mind.registerFauxProvider().getModel();
    const streamFn = () => {
      const stream = mind.createAssistantMessageEventStream(), message = mind.fauxAssistantMessage([{ type: "text", text: "Resting." }]);
      stream.push({ type: "done", reason: "stop", message });
      stream.end(message);
      return stream;
    };
    const bank = agentMemory(mind, "dreamer");
    const open = () => {
      const session = new mind.Session({ getApiKey: () => "none", model, streamFn, tools: bank.tools, cwd: "browser:/workspaces/dreamer" }) as PiSession & { dispose: () => void };
      return { session, dispose: vi.spyOn(session, "dispose") };
    };
    const awake = open(), dreams: ReturnType<typeof open>[] = [];
    const loop = capture.agent("dreamer", awake.session, bank, async () => { const dream = open(); dreams.push(dream); return dream.session; });
    // Daimon takes dream wakes too; a society run asks for none yet, so its loop's type names only the others.
    const dream: string = "dream";
    await loop.wake({ id: "dream-1", kind: dream as "schedule", text: "Dream." });
    await loop.wake({ id: "dream-2", kind: dream as "schedule", text: "Dream." });
    expect(dreams.map((entry) => entry.dispose.mock.calls.length)).toEqual([1, 1]);
    expect(awake.dispose).not.toHaveBeenCalled();
    expect((await loop.wake({ id: "wake-1", kind: "schedule", text: "Morning." })).text).toBe("Resting.");
  });

  it("writes calls and councils as private files in agent and beat order, without keys", () => {
    const council = (agent: string, beat: number): Council => ({ agent, place: "flat", time: "10:00", beat, heard: [], pushes: [], winner: "Ego", said: "Hi" });
    const capture = runCapture(mind, "private", ["sk-secret"]);
    expect(capture.privateFiles([], [])).toEqual([]);
    const files = capture.privateFiles([{ call: "model-1", error: "bad key sk-secret" }], [council("mara", 10), council("ari", 4), council("mara", 2)]);
    expect(files.map((file) => file.path)).toEqual(["organization/private/noopolis/calls.jsonl", "organization/private/noopolis/councils.jsonl"]);
    expect(jsonl(files[0]?.text)).toEqual([{ call: "model-1", error: "bad key [REDACTED]" }]);
    expect(jsonl(files[1]?.text).map((row) => [row["agent"], row["beat"]])).toEqual([["ari", 4], ["mara", 2], ["mara", 10]]);
  });
});

describe("a run stepped by hand", () => {
  const timers = vi.spyOn(globalThis, "setInterval");
  afterAll(() => { timers.mockRestore(); });

  it("beats only when stepped, settles when idle and keeps private records out of its files", async () => {
    const opened: { session: unknown; openDreamSession: () => Promise<PiSession> }[] = [];
    const watched: SocietyModule = { ...mind, piBrowserMind: (options) => { opened.push(options as (typeof opened)[number]); return mind.piBrowserMind(options); } };
    const agents = [person("step-ada", "Ada", { body: "llm" }), person("step-mara", "Mara", { parts }), person("step-julian", "Julián", { parts })];
    const events: SocietyEvent[] = [];
    timers.mockClear();
    const run = await startSociety(watched, {
      agents, places: [{ id: "flat", name: "The flat", kind: "home" }], seeds: { "step-mara": "- Owes Nico for the flour." }, models: Object.fromEntries(agents.map((agent) => [agent.id, test])),
      narrator: null, local: null, seed: "steps", beatMs: 0, post: (event) => events.push(event),
    });
    expect(timers).not.toHaveBeenCalled();
    const said = (): number => events.filter((event) => event.kind === "say" && event.agent !== "step-ada").length;
    run.step();
    await run.idle();
    expect(events.filter((event) => event.kind !== "state")).toEqual([]);

    run.observe({ time: "10:00", minute: 600, tick: 1, agents: agents.map((agent) => ({ id: agent.id, place: "flat", moving: false })) });
    await run.idle();
    expect(said()).toBe(1);
    for (let beat = 1; beat < 8; beat += 1) { run.step(); await run.idle(); }
    const spoken = said();
    expect(spoken).toBeGreaterThan(1);
    // Idle means settled: every turn that started has ended, and nothing lands afterwards.
    const notes = events.flatMap((event) => (event.kind === "state" ? [event.note] : []));
    expect(notes.filter((note) => note === "thought").length).toBe(notes.filter((note) => note === "thinking").length);
    run.pause(true);
    const held = events.length;
    for (let beat = 0; beat < 4; beat += 1) { run.step(); await run.idle(); }
    expect(events.length).toBe(held);

    const awake = opened[0]?.session, dreams = [await opened[0]?.openDreamSession(), await opened[0]?.openDreamSession()];
    expect(new Set([awake, ...dreams]).size).toBe(3);

    const files = await run.files(), paths = files.map((file) => file.path);
    expect(new Set(paths).size).toBe(paths.length);
    for (const id of ["step-ada", "step-mara"]) expect(paths).toContain("organization/raw/mneme/" + id + "/events.jsonl");
    expect(paths).toContain(WORLD_RECORD);
    expect(paths.filter((path) => path.startsWith("organization/private/noopolis/"))).toEqual([]);
    const secret = run.privateCaptureFiles();
    expect(secret.map((file) => file.path)).toEqual(["organization/private/noopolis/calls.jsonl", "organization/private/noopolis/councils.jsonl"]);
    expect(new Set(jsonl(secret[0]?.text).map((call) => call["purpose"]))).toEqual(new Set(["body", "council"]));
    expect(jsonl(secret[1]?.text)).toEqual([...run.councils("step-julian"), ...run.councils("step-mara")]);

    run.pause(false);
    run.stop();
    run.stop();
    run.step();
    await run.idle();
    expect(said()).toBe(spoken);
  }, 30000);
});

describe("a design read for a headless run", () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  /** The message the workbench posts to the mind worker when a profile run of the design starts. */
  const posted = (project: Society): Record<string, unknown> => {
    const messages: Record<string, unknown>[] = [];
    vi.stubGlobal("window", new EventTarget());
    vi.stubGlobal("localStorage", { getItem: () => null });
    vi.stubGlobal("Worker", class extends EventTarget { postMessage(message: Record<string, unknown>): void { messages.push(message); } terminate(): void {} });
    startProfileRun(project);
    stopProfileRun(project.id);
    return messages[0] ?? {};
  };

  it("matches what the workbench hands the mind worker", () => {
    const street: Society = { ...emptySociety("Street"), population: "population/amsterdam-centre",
      people: [{ id: "ada", name: "Ada", role: "Baker", portrait: -1, traits: [], story: "", goal: "Bake.", instructions: "", tools: [], teamIds: [], seed: "Likes rye.", promotedFrom: "resident-7" }] };
    const [ada] = street.people;
    if (ada) setAgentMind(ada, { body: "llm", voice: true });
    for (const project of [covid, validateSociety(registryDocument("society/scene-office-day")), validateSociety(registryDocument("society/scene-brewed-awakening")), street]) {
      // The workbench leaves out the agents with no model set up in this browser; a headless caller brings its own models.
      // An outbreak plays on the page only while people decide for themselves.
      const { agents, contagion, ...rest } = headlessSocietyInput(project);
      const message = posted(project);
      expect(message["contagion"]).toBeUndefined();
      expect(posted({ ...project, liveSession: { ...project.liveSession, ownChoice: true } })["contagion"]).toEqual(contagion);
      expect(agents).toEqual(profileRunAgents(project));
      expect(Object.fromEntries(Object.keys(rest).map((key) => [key, message[key]]))).toEqual(rest);
    }
    expect(headlessSocietyInput(street).seeds["ada"]).toMatch(/^Likes rye\.\nYesterday: /);
  });

  it("starts the Covid couple with its cast, rules and first scene, the same outbreak for the same seed", async () => {
    const input = headlessSocietyInput(covid);
    expect(input.agents).toHaveLength(13);
    expect(input.residents).toHaveLength(13);
    expect(input.packages).toEqual(["banking"]);
    expect(input).toMatchObject({ startDate: "2020-03-25", focusPlace: "home-mara-julian", contagion: { pathogen: "COVID-19", initialInfected: ["nico"], responders: ["elena"] } });
    const outbreak = async () => {
      const run = await startSociety(mind, { ...input, models: {}, narrator: null, local: null, seed: "covid", beatMs: 0, post: () => undefined });
      for (let hour = 0; hour < 16; hour += 1) {
        const minute = 420 + hour * 60;
        run.observe({ time: String(Math.floor(minute / 60)).padStart(2, "0") + ":00", minute, day: 0, tick: hour, agents: input.agents.map((agent) => ({ id: agent.id, place: agent.home, moving: false })) });
        run.step();
        await run.idle();
      }
      run.stop();
      return jsonl((await run.files()).find((file) => file.path === WORLD_RECORD)?.text).filter((entry) => entry["kind"] === "health");
    };
    const first = await outbreak();
    expect(first.filter((entry) => entry["event"] === "seeded")).toHaveLength(2);
    expect(await outbreak()).toEqual(first);
  }, 30000);
});
