import { test, afterAll } from "vitest";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { strFromU8, unzipSync } from "fflate";
import { parse, stringify } from "yaml";
import { validateSociety, type Society } from "@noopolis/model";
import { registryDocument } from "../catalog/index.ts";
import { pressShiftWorld } from "../catalog/press-shift-test-support.ts";
import { projectFiles, liveChecks } from "../export/index.ts";
import { sessionInput } from "../live/live-input.ts";
import type { RecordRequest } from "../live/live-record.ts";
import type { LiveSession, LiveStep } from "../live/live-runtime.ts";
import type { AppliedActs, SessionInput } from "../live/live-types.ts";

interface Engine {
  createSession(input: SessionInput, wasmCore?: boolean, record?: boolean): LiveSession;
  playSession(input: SessionInput): LiveSession;
  recordSession(request: RecordRequest, post: (message: { type: string; bytes?: Uint8Array }) => void): Promise<void>;
  recordedTick(step: LiveStep): string;
}

const dir = await mkdtemp(path.join(tmpdir(), "noopolis-record-test-"));
afterAll(() => rm(dir, { recursive: true, force: true }));
const moduleFile = path.join(dir, "engine.mjs");
await writeFile(moduleFile, String(liveChecks('{"ticks":30,"world":"Simfile"}')["preview/engine.mjs"]));
const { createSession, playSession, recordSession, recordedTick } = (await import(pathToFileURL(moduleFile).href)) as Engine;

// The download the record worker posts, unzipped.
async function download(request: RecordRequest, record = recordSession): Promise<{ files: Map<string, string> }> {
  const pieces: Uint8Array[] = [];
  let complete = false;
  await record(request, (message) => {
    if (message.bytes) pieces.push(message.bytes);
    complete ||= message.type === "complete";
  });
  assert.ok(complete);
  const bytes = new Uint8Array(pieces.reduce((size, piece) => size + piece.length, 0));
  pieces.reduce((at, piece) => (bytes.set(piece, at), at + piece.length), 0);
  return { files: new Map(Object.entries(unzipSync(bytes)).map(([name, data]) => [name, strFromU8(data)])) };
}

const pressInput = (): SessionInput => sessionInput(projectFiles(validateSociety(pressShiftWorld())));

test("a recorded session writes the Simfile run record and the inputs that write it again", async () => {
  const input = pressInput();
  const live = createSession(input), lines: string[] = [], acts: unknown[] = [];
  for (let tick = 0; tick < input.settings.ticks; tick++) {
    const step = live.step();
    lines.push(recordedTick(step));
    acts.push(...step.actions);
  }
  const { files } = await download({ input });
  for (const name of ["ledger.jsonl", "manifest.yaml", "report.json", "telemetry.json", "viewer-extensions.json", "viewer-trace.json"]) assert.ok(files.has("world/" + name), name);
  assert.equal(files.get("noopolis/session.jsonl"), lines.join(""));
  assert.equal(files.get("world-input/Simfile"), input.world);
  assert.ok(acts.length > 0, "the newsroom's organization acts on the world");
  assert.deepEqual(JSON.parse(files.get("world-input/acts.json") ?? ""), acts);
  const manifest = parse(files.get("world/manifest.yaml") ?? "") as { source: { path: string; sha256: string }; ticks: number };
  assert.deepEqual(manifest.source, { path: "Simfile", sha256: createHash("sha256").update(input.world).digest("hex") });
  assert.equal(manifest.ticks, input.settings.ticks);
});

test("only a session opened to record has a record", () => {
  const input = sessionInput(projectFiles(validateSociety(pressShiftWorld())));
  const session = createSession(input);
  while (!session.done) session.step();
  assert.throws(() => session.runRecord(), /record: true/);
});

// A newsroom whose operator is a mind: it stays at the desk until it decides to walk to the press.
function mindNewsroom(): SessionInput {
  const project: Society = pressShiftWorld();
  const world = parse(project.worldFiles?.Simfile ?? "") as Record<string, unknown>;
  project.worldFiles = { ...project.worldFiles, Simfile: stringify({
    simfile_version: "0.2", name: "press-mind", spawnfile: world.spawnfile, clock: { seed: "press-mind", tick: "15s" },
    places: { desk: { label: "Copy desk" }, press: { label: "Print works" } },
    routes: { "to-press": { from: "desk", to: "press", travel_ticks: 2 } },
    presence: { kit: "desk", mara: "desk" },
    access: { floor: { senses: ["sense:here"], affordances: ["affordance:go"] } },
    actors: { kit: { policy: "agent", access: "floor", entity: "entity:kit" }, mara: { policy: "agent", entity: "entity:mara" } },
    world: { id: "newsroom" },
  }) };
  project.liveDecisions = [];
  project.liveSession = { ticks: 8 };
  return sessionInput(projectFiles(validateSociety(project)));
}

test("the download replays what minds made the world do, at the ticks they did it", async () => {
  const input = mindNewsroom();
  const live = createSession(input), lines: string[] = [];
  for (let tick = 0; tick < input.settings.ticks; tick++) {
    if (tick === 2) live.act([{ actor: "kit", act_id: "go-press", to: "press" }]);
    lines.push(recordedTick(live.step()));
  }
  const acts: readonly AppliedActs[] = live.appliedActs();
  assert.deepEqual(acts.map((entry) => entry.tick), [2]);
  const { files } = await download({ input, acts });
  assert.equal(files.get("noopolis/session.jsonl"), lines.join(""), "the playback is the live run, the mind's walk included");
  assert.match(lines.at(-1) ?? "", /"press":\["kit"\]/, "the mind walked to the press");
  assert.deepEqual((JSON.parse(files.get("world-input/acts.json") ?? "") as { act_id: string }[]).map((act) => act.act_id), ["go-press"]);
  assert.match(files.get("world/ledger.jsonl") ?? "", /go-press/);
  const routine = await download({ input });
  assert.notEqual(routine.files.get("noopolis/session.jsonl"), lines.join(""), "without the mind's act the world plays otherwise");
});

test("an open-ended session downloads every tick it played, a record per pass", async () => {
  const input = mindNewsroom();
  const open: SessionInput = { ...input, settings: { ...input.settings, ticks: 3, passTicks: 3 } };
  const live = playSession(open), lines: string[] = [];
  for (let tick = 0; tick < 7; tick++) {
    if (tick === 4) live.act([{ actor: "kit", act_id: "go-press", to: "press" }]);
    lines.push(recordedTick(live.step()));
  }
  assert.deepEqual(live.appliedActs().map((entry) => entry.tick), [4]);
  const { files } = await download({ input: { ...open, settings: { ...open.settings, ticks: 7 } }, acts: live.appliedActs() });
  assert.equal(files.get("noopolis/session.jsonl"), lines.join(""));
  const ticks = ["world/", "world-2/", "world-3/"].map((folder) => (parse(files.get(folder + "manifest.yaml") ?? "") as { ticks: number }).ticks);
  assert.deepEqual(ticks, [3, 3, 1]);
  assert.match(files.get("world-input-2/acts.json") ?? "", /"at_tick": 1/, "the mind's act lands on its pass's own tick");
});

test("a pedestrian download preserves a changed mind, the world ledger and its replay inputs", async () => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  const source = projectFiles({ ...project, liveSession: { ...project.liveSession, ownChoice: true, agents: ["tomas", "lucia"],
    startMinute: 560, simSecondsPerTick: 1, ticks: 50 } });
  const input = sessionInput(source);
  assert.equal(input.settings.steeredWalking, true);
  const file = path.join(dir, "pedestrian.mjs");
  const module = liveChecks(String(source["live-session.json"]))["preview/engine.mjs"];
  assert.ok(module);
  await writeFile(file, module);
  const walking = await import(pathToFileURL(file).href) as Engine;
  const live = walking.createSession(input), rows: string[] = [];
  for (let tick = 0; tick < input.settings.ticks; tick++) {
    if (tick === 8) live.act([{ actor: "tomas", to: "home-vega", act_id: "mind-visit", with: ["lucia"] }]);
    if (tick === 25) live.act([{ actor: "tomas", to: "dia-market", act_id: "mind-turn", replan: true }]);
    rows.push(walking.recordedTick(live.step()));
  }
  assert.throws(() => live.runRecord(), /record: true/);
  const acts = live.appliedActs();
  assert.deepEqual(acts.map(a => a.tick), [8, 25]);
  const { files } = await download({ input, acts }, walking.recordSession);
  assert.equal(files.get("noopolis/session.jsonl"), rows.join(""));
  assert.equal(files.get("world-input/Simfile"), input.world);
  assert.deepEqual(JSON.parse(files.get("world-input/acts.json") ?? ""), acts.flatMap(a => a.acts));
  const ledger = files.get("world/ledger.jsonl") ?? "";
  for (const id of ["mind-visit", "mind-turn", "presence.rerouted"]) assert.ok(ledger.includes(id), id);
  assert.equal(parse(files.get("world/manifest.yaml") ?? "")?.ticks, input.settings.ticks);
});
