import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test, type TestContext } from "vitest";
import { promisify } from "node:util";
import { strToU8, unzipSync, zipSync } from "fflate";
import { parse, stringify } from "yaml";
import { bulletinFiles, registryWorld } from "../catalog/index.ts";
import { amsterdamAssembly, metropolisGrid } from "../cities/index.ts";
import { setAgentMind, type ProjectFiles, type Society } from "@noopolis/model";
import { designFiles } from "../export/io.ts";

const sha256Hex = (value: string): string => createHash("sha256").update(value).digest("hex");

interface RunError { code?: number; stdout: string; message: string }
interface Design { society: Society }
const isRunError = (error: unknown): error is RunError =>
  !!error && typeof error === "object" && "stdout" in error && typeof error.stdout === "string";
function text(files: Readonly<ProjectFiles>, name: string): string {
  const body = files[name];
  assert.equal(typeof body, "string", name);
  return String(body);
}

const execute = promisify(execFile);
async function extract(t: TestContext, files: Readonly<ProjectFiles>): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), "noopolis-wiring-"));
  t.onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const bytes = zipSync(Object.fromEntries(Object.entries(files).map(([name, body]) =>
    [name, typeof body === "string" ? strToU8(body) : body])));
  for (const [name, body] of Object.entries(unzipSync(bytes))) {
    const target = path.join(dir, name);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, body);
  }
  return dir;
}

function run(dir: string, native = false) {
  const args = native ? ["checks/project.test.mjs", "--native"] : ["--test", "--test-reporter=tap", "checks/project.test.mjs"];
  const env: NodeJS.ProcessEnv = { PATH: process.env.PATH };
  for (const key of ["SPAWNFILE_BIN", "SIMFILE_BIN"])
    if (process.env[key]) env[key] = process.env[key];
  return execute(process.execPath, args, { cwd: dir, env, timeout: 30_000 });
}

function failsAt(label: string) {
  return (error: unknown) => isRunError(error) && error.code === 1 && error.stdout.includes(label);
}

test("An extracted project enforces the designed MCP permissions against a local tool server", async (t) => {
  const project: Society = registryWorld("society/new-york-times-square");
  // Tool permissions deploy with LLM agents: make the whole cast LLM agents, so every one exports a manifest.
  for (const person of project.people) setAgentMind(person, { body: "llm" });
  const desk = project.teams.find((g) => g.id === "news-desk");
  assert.ok(desk);
  desk.toolsets = [{ id: "press", name: "Press", connections: [{
    name: "press", url: "https://unused.invalid", tools: ["read", "print"],
  }] }];
  const editor = project.people.find((p) => p.id === "mara");
  assert.ok(editor);
  editor.disabledTools = { press: ["print"] };
  // The packaged MCP filter guards PicoClaw and OpenClaw agents.
  editor.runtime = "picoclaw";
  const dir = await extract(t, designFiles(project));
  const passed = await run(dir);
  assert.match(passed.stdout, /ok \d+ - The packaged MCP filter forwards allowed calls/);
  const file = path.join(dir, "agents", editor.id, "Spawnfile");
  const source = parse(await readFile(file, "utf8")) as { environment: { mcp_servers: { args: string[] }[] } };
  const server = source.environment.mcp_servers[0];
  assert.ok(server);
  const forwarded = JSON.parse(String(server.args[1])) as { tools: string[] };
  forwarded.tools.push("print");
  server.args[1] = JSON.stringify(forwarded);
  await writeFile(file, stringify(source));
  await assert.rejects(run(dir), failsAt("Forwarded tool permissions for mara / press"));
});

test("A matching design and manifest still fail if the room or the world grant has no destination", async (t) => {
  const files: ProjectFiles = bulletinFiles();
  const dir = await extract(t, files);
  await run(dir);
  const design = JSON.parse(text(files, "noopolis.json")) as Design;
  const publisher = design.society.people.find((p) => p.id === "kit");
  const surface = publisher?.surfaces?.moltnet?.[0];
  assert.ok(publisher && surface);
  surface.rooms = { missing: { wake: "never" } };
  // The checks match the design against the organization the preview seats, which holds every person.
  const seatedKit = "preview/organization/agents/kit/Spawnfile";
  const native = parse(text(files, seatedKit)) as Record<string, unknown>;
  native.surfaces = publisher.surfaces;
  await writeFile(path.join(dir, seatedKit), stringify(native));
  await writeFile(path.join(dir, "noopolis.json"), JSON.stringify(design));
  await assert.rejects(run(dir), failsAt("Unknown room press-wire/missing"));
  await writeFile(path.join(dir, seatedKit), text(files, seatedKit));
  const original = JSON.parse(text(files, "noopolis.json")) as Design;
  const board = parse(text(files, "board/Simfile")) as Record<string, unknown>;
  board.spawnfile = "../teams/local-newsroom/Spawnfile";
  (original.society.worldFiles ??= {})["board/Simfile"] = stringify(board);
  await writeFile(path.join(dir, "noopolis.json"), JSON.stringify(original));
  await writeFile(path.join(dir, "board/Simfile"), stringify(board));
  await assert.rejects(run(dir), failsAt("World grant refers to an unknown agent: dial"));
  await writeFile(path.join(dir, "noopolis.json"), text(files, "noopolis.json"));
  await writeFile(path.join(dir, "board/Simfile"), text(files, "board/Simfile"));
  await rm(path.join(dir, "agents/kit/Spawnfile"));
  await assert.rejects(run(dir), failsAt("kit/Spawnfile"));
});

test("An organization download works without a world or installed runtime", async (t) => {
  const dir = await extract(t, designFiles(amsterdamAssembly(1)));
  const result = await run(dir);
  assert.match(result.stdout, /# fail 0/);
  assert.doesNotMatch(result.stdout, /binds its clock/);
});

test("a downloaded city's structural checks verify its authored simulation clock", async t => {
  const files = designFiles(metropolisGrid(1)), folder = await extract(t, files);
  assert.match((await run(folder)).stdout, /# fail 0/);
  const world = parse(text(files, "Simfile")) as { clock: { sim_per_tick: string } };
  assert.equal(world.clock.sim_per_tick, "5s");
  world.clock.sim_per_tick = "1m";
  await writeFile(path.join(folder, "Simfile"), stringify(world));
  await assert.rejects(run(folder), failsAt("Simulation clock"));
});

test("exported project checks resolve data.places and data.routes sidecars and catch sidecar tampering or drift", async (t) => {
  const project: Society = registryWorld("society/new-york-times-square");
  // Tool permissions deploy with LLM agents: make the whole cast LLM agents, so every one exports a manifest.
  for (const person of project.people) setAgentMind(person, { body: "llm" });
  const placesJson = JSON.stringify({
    newsroom: { label: "Newsroom" },
    archive: { label: "Archive" },
  }) + "\n";
  const routesJson = JSON.stringify({
    hallway: { from: "newsroom", to: "archive", travel_ticks: 2 },
  }) + "\n";
  const simfile = [
    'simfile_version: "0.2"',
    `name: ${project.id}`,
    "spawnfile: ./Spawnfile",
    "clock:",
    `  seed: ${project.id}`,
    "  tick: 1s",
    "data:",
    "  places:",
    "    path: ./data/places.json",
    `    sha256: ${sha256Hex(placesJson)}`,
    "  routes:",
    "    path: ./routes.json",
    `    sha256: ${sha256Hex(routesJson)}`,
    "presence:",
    "  mara: newsroom",
    "",
  ].join("\n");
  project.worldFiles = {
    Simfile: simfile,
    "data/places.json": placesJson,
    "routes.json": routesJson,
  };
  const files = designFiles(project);
  const dir = await extract(t, files);
  const passed = await run(dir);
  assert.match(passed.stdout, /# fail 0/);

  // Tampering a sidecar byte fails sha256 verification inside checks/project.test.mjs.
  await writeFile(path.join(dir, "data/places.json"), placesJson.replace("Newsroom", "Hacked"));
  await assert.rejects(run(dir), failsAt("sha256 mismatch"));

  // Updating both sidecar and Simfile hash on disk (drifting from noopolis.json) fails World places changed.
  const driftedPlaces = placesJson.replace("Newsroom", "Drifted");
  await writeFile(path.join(dir, "data/places.json"), driftedPlaces);
  await writeFile(path.join(dir, "Simfile"), simfile.replace(sha256Hex(placesJson), sha256Hex(driftedPlaces)));
  await assert.rejects(run(dir), failsAt("World places changed"));
});

test("exported play-session.mjs ignores hostile dotfile sidecar refs like ./.env instead of reading them", async (t) => {
  const files = designFiles(metropolisGrid(1));
  const dir = await extract(t, files);
  const digest = sha256Hex("{}");
  const hostileSimfile = [
    'simfile_version: "0.2"',
    "name: hostile-play",
    "spawnfile: ../Spawnfile",
    "clock: { seed: s, tick: 1s }",
    "data:",
    `  places: { path: ./.env, sha256: ${digest} }`,
    "",
  ].join("\n");
  await writeFile(path.join(dir, "preview", "Simfile"), hostileSimfile);
  // preview/.env does not exist: if play-session.mjs tried to read it, Node would throw ENOENT
  // instead of reaching sessionInput's Invalid world sidecar path rejection.
  await assert.rejects(
    execute(process.execPath, ["preview/play.mjs"], { cwd: dir, timeout: 20_000 }),
    (error: unknown) => {
      const msg = error instanceof Error ? error.message + ((error as { stderr?: string }).stderr ?? "") : String(error);
      return /Invalid world sidecar path \.\/\.env/.test(msg) && !msg.includes("ENOENT");
    },
  );
});

test("Native mode checks the bulletin's actual compile report and catches a broken rule scope",
  { skip: !process.env.SPAWNFILE_BIN || !process.env.SIMFILE_BIN }, async (t) => {
    const files: ProjectFiles = bulletinFiles();
    const dir = await extract(t, files);
    await run(dir, true);
    const board = parse(text(files, "board/Simfile")) as Record<string, unknown>;
    board.variables = { temperature: { range: "0..10", scope: "agent:unknown" } };
    const native = stringify(board);
    await writeFile(path.join(dir, "board/Simfile"), native);
    const design = JSON.parse(text(files, "noopolis.json")) as Design;
    (design.society.worldFiles ??= {})["board/Simfile"] = native;
    await writeFile(path.join(dir, "noopolis.json"), JSON.stringify(design));
    await assert.rejects(run(dir, true), (error: unknown) => isRunError(error) && error.code === 1 && /unknown agent|agent:unknown/i.test(error.stdout));
  });

test("The extracted bulletin runs the press rehearsal and keeps a usable Simfile recording",
  { skip: !process.env.SPAWNFILE_BIN || !process.env.SIMFILE_BIN }, async (t) => {
    const dir = await extract(t, bulletinFiles());
    const args = ["checks/newsroom.mjs", "--keep"];
    if (process.env.MOLTNET_BIN) args.push("--delivery");
    const env: NodeJS.ProcessEnv = { PATH: process.env.PATH, SPAWNFILE_BIN: process.env.SPAWNFILE_BIN, SIMFILE_BIN: process.env.SIMFILE_BIN };
    if (process.env.MOLTNET_BIN) env.MOLTNET_BIN = process.env.MOLTNET_BIN;
    const { stdout } = await execute(process.execPath, args, { cwd: dir, env, timeout: 35_000 }).catch((error: unknown) => {
      throw Error(isRunError(error) ? error.stdout || error.message : String(error));
    });
    assert.match(stdout, /Operator arrived at tick 3. The edition finished at tick 6/);
    if (process.env.MOLTNET_BIN) assert.match(stdout, /one public bulletin after a retry/);
    const records = await readdir(path.join(dir, "runs"));
    assert.equal(records.length, 1);
    const record = path.join(dir, "runs", String(records[0]));
    assert.ok((await readFile(path.join(record, "world", "viewer-trace.json"), "utf8")).includes("presence.arrived"));
    if (process.env.MOLTNET_BIN) {
      const receipt = JSON.parse(await readFile(path.join(record, "delivery.json"), "utf8")) as
        { completed_tick: number; refused_status: number; public_history: { from: { id: string } }[] };
      assert.deepEqual([receipt.completed_tick, receipt.refused_status, receipt.public_history[0]?.from.id], [6, 403, "kit"]);
    }
  });
