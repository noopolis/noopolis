import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { registryDocument } from "@noopolis/builder/presets";
import { validateSociety, type Society } from "@noopolis/model";
import { expect, onTestFinished, test, vi } from "vitest";
import { runHeadlessSociety } from "../server/headless-run.ts";
import { offlineEndpoint } from "./recorded-endpoint.ts";
import { reconstruct } from "./replay-session.ts";

async function save(target: string, project: Society): Promise<void> {
  await mkdir(target);
  await writeFile(join(target, "noopolis.json"), JSON.stringify({ format: "noopolis.design.v1", society: project }));
}

/** Arjun and Clara live together and take the same bus to the studio, some stops away. */
function commuters(): Society {
  const project = validateSociety(registryDocument("skin/metropolis"));
  for (const team of project.teams) if (team.id === "home-3" || team.id === "east-studio")
    team.bundles = [{ bundle: "room-with-rules" }, { bundle: "transit-stop" }];
  const trips = [{ id: "out", from: "home-3", to: "east-studio", departure: "08:08", mode: "Bus", minutes: 15, channels: [] }];
  for (const person of project.people) if (["arjun-rao", "clara-silva"].includes(person.id))
    Object.assign(person, { trips, mind: { body: "llm", rules: "stochastic" } });
  return project;
}

/** Tom lives across the harbour from the office. No street leads there, and he takes the ferry every day. */
function harbour(): Society {
  const project = validateSociety(registryDocument("society/scene-office-day"));
  for (const person of project.people) if (person.id === "tom") Object.assign(person, { mind: { body: "llm", rules: "stochastic" } });
  return project;
}

interface Row { kind: string; agent?: string; tick: number; place?: string; verb?: string; params?: { to?: string }; ok?: boolean; route?: string }
interface Request { response_format: { json_schema: { name: string; schema: { properties: { line: { enum: string[] } } } } } }

/** Records a run in which a model only gives the words, and proves that it replays. */
async function recorded(project: Society, startMinute: number, ticks: number, speed = 60) {
  const root = await mkdtemp(join(tmpdir(), "riding-replay-"));
  onTestFinished(async () => { vi.restoreAllMocks(); vi.unstubAllGlobals(); await rm(root, { recursive: true, force: true }); });
  const target = join(root, "project"), outDir = join(root, "run");
  await save(target, project);
  const asked: string[] = [];
  vi.stubGlobal("fetch", (_url: unknown, init: RequestInit) => {
    const { name, schema } = (JSON.parse(init.body as string) as Request).response_format.json_schema;
    asked.push(name);
    // Each person chooses by their own rule, also on the bus. A model only gives the words.
    if (name !== "personal_words") return Promise.reject(Error("A model was asked to act."));
    return Promise.resolve(Response.json({ choices: [{ message: { content: JSON.stringify({ line: schema.properties.line.enum[0] }) } }] }));
  });
  // A live run keeps to the clock. Here a minute or more passes in one second.
  const now = performance.now.bind(performance);
  vi.spyOn(performance, "now").mockImplementation(() => now() * speed);
  await runHeadlessSociety({ target, outDir, startMinute, ticks, simSecondsPerTick: 1, seed: "bus", mindConfig: { personal: { mode: "words" } },
    model: { kind: "endpoint", baseUrl: offlineEndpoint, apiKey: "", model: "words", structuredActions: true } });
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  const rows = (await readFile(join(outDir, "organization/raw/noopolis/world.jsonl"), "utf8")).trim().split("\n").map(l => JSON.parse(l) as Row);
  const { evidence } = await reconstruct(outDir, target, undefined, { "start-minute": String(startMinute), "personal-choice": "words" });
  expect(evidence).toMatchObject({ frames: ticks, complete: true, commands: 0 });
  return { rows, asked };
}

test("people who talk and act on a bus replay to the same bytes", async () => {
  const { rows, asked } = await recorded(commuters(), 488, 300);
  const aboard = rows.filter(e => e.kind === "verb" && e.place?.startsWith("vehicle:"));
  for (const agent of ["arjun-rao", "clara-silva"]) {
    expect(aboard).toContainEqual(expect.objectContaining({ agent, verb: "go", params: { to: "East Studio" }, ok: true }));
    expect(aboard).toContainEqual(expect.objectContaining({ agent, verb: "say", ok: true }));
    expect(rows).toContainEqual(expect.objectContaining({ kind: "arrive", agent, place: "east-studio" }));
  }
  expect(asked.length).toBeGreaterThan(1);
}, 60_000);

test("a person who must cross the harbour walks to the ferry, rides it and walks on to work", async () => {
  const { rows } = await recorded(harbour(), 484, 1700, 200);
  const own = rows.filter(e => e.agent === "tom" && ["board", "go", "leave", "arrive", "trip-request", "trip-result"].includes(e.kind));
  expect(own).toMatchObject([
    { kind: "arrive", place: "home-de-wit" },
    { kind: "board", line: "line-ferry-f7" }, { kind: "trip-request", stop: "pontsteiger" }, { kind: "trip-result", accepted: true },
    { kind: "arrive", place: "vehicle:line-ferry-f7/1" }, { kind: "leave", to: "slipway-office" },
    { kind: "arrive", place: "slipway-office" },
  ]);
}, 90_000);
