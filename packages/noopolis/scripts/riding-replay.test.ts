import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { registryDocument } from "@noopolis/builder/presets";
import { validateSociety } from "@noopolis/model";
import { expect, test, vi } from "vitest";
import { runHeadlessSociety } from "../server/headless-run.ts";
import { offlineEndpoint } from "./recorded-endpoint.ts";
import { reconstruct } from "./replay-session.ts";

/** Arjun and Clara live together and take the same bus to the studio, some stops away. */
async function commuters(target: string) {
  const project = validateSociety(registryDocument("skin/metropolis"));
  for (const team of project.teams) if (team.id === "home-3" || team.id === "east-studio")
    team.bundles = [{ bundle: "room-with-rules" }, { bundle: "transit-stop" }];
  const trips = [{ id: "out", from: "home-3", to: "east-studio", departure: "08:08", mode: "Bus", minutes: 15, channels: [] }];
  for (const person of project.people) if (["arjun-rao", "clara-silva"].includes(person.id))
    Object.assign(person, { trips, mind: { body: "llm", rules: "stochastic" } });
  await mkdir(target);
  await writeFile(join(target, "noopolis.json"), JSON.stringify({ format: "noopolis.design.v1", society: project }));
}

interface Row { kind: string; agent?: string; tick: number; place?: string; verb?: string; params?: { to?: string }; ok?: boolean; route?: string }
interface Request { response_format: { json_schema: { name: string; schema: { properties: { line: { enum: string[] } } } } } }

test("people who talk and act on a bus replay to the same bytes", async t => {
  const root = await mkdtemp(join(tmpdir(), "riding-replay-"));
  t.onTestFinished(async () => { vi.restoreAllMocks(); vi.unstubAllGlobals(); await rm(root, { recursive: true, force: true }); });
  const target = join(root, "project"), outDir = join(root, "run");
  await commuters(target);
  const asked: string[] = [];
  vi.stubGlobal("fetch", (_url: unknown, init: RequestInit) => {
    const { name, schema } = (JSON.parse(init.body as string) as Request).response_format.json_schema;
    asked.push(name);
    // Each person chooses by their own rule, also on the bus. A model only gives the words.
    if (name !== "personal_words") return Promise.reject(Error("A model was asked to act."));
    return Promise.resolve(Response.json({ choices: [{ message: { content: JSON.stringify({ line: schema.properties.line.enum[0] }) } }] }));
  });
  // A live run keeps to the clock. Here sixty seconds pass in one.
  const now = performance.now.bind(performance);
  vi.spyOn(performance, "now").mockImplementation(() => now() * 60);
  await runHeadlessSociety({ target, outDir, startMinute: 488, ticks: 300, simSecondsPerTick: 1, seed: "bus", mindConfig: { personal: { mode: "words" } },
    model: { kind: "endpoint", baseUrl: offlineEndpoint, apiKey: "", model: "words", structuredActions: true } });
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  const rows = (await readFile(join(outDir, "organization/raw/noopolis/world.jsonl"), "utf8")).trim().split("\n").map(l => JSON.parse(l) as Row);
  const aboard = rows.filter(e => e.kind === "verb" && e.place?.startsWith("vehicle:"));
  for (const agent of ["arjun-rao", "clara-silva"]) {
    expect(aboard).toContainEqual(expect.objectContaining({ agent, verb: "go", params: { to: "East Studio" }, ok: true }));
    expect(aboard).toContainEqual(expect.objectContaining({ agent, verb: "say", ok: true }));
  }
  for (const agent of ["arjun-rao", "clara-silva"]) expect(rows).toContainEqual(expect.objectContaining({ kind: "arrive", agent, place: "east-studio" }));
  expect(asked.length).toBeGreaterThan(1);
  const { evidence } = await reconstruct(outDir, target, undefined, { "start-minute": "488", "personal-choice": "words" });
  expect(evidence).toMatchObject({ frames: 300, complete: true, commands: 0 });
}, 60_000);
