import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "vitest";
import { promisify } from "node:util";
import { parse } from "yaml";
import { readAgentSettings } from "./agent-settings.ts";
import { designFiles } from "../../simulation/export/index.ts";
import { validateSociety } from "@noopolis/model";
import type { ProjectFiles, Society } from "@noopolis/model";
import { projectFromTemplate, registryTemplate, templateType } from "../../simulation/catalog/index.ts";
import { amsterdamAssembly } from "../../simulation/cities/index.ts";

const exec = promisify(execFile);

interface Rehearsal { units: { source: string; speakers: string[] }[] }
interface Manifest { name: string; adapters: Record<string, string>; members: { id: string; ref?: string }[]; runtime: unknown }
const isFailure = (error: unknown): error is { stdout: string; code: number } =>
  !!error && typeof error === "object" && "stdout" in error && "code" in error && typeof error.code === "number";
function must<T>(value: T | null | undefined): T {
  assert.ok(value !== undefined && value !== null);
  return value;
}
// The scripted voice options of the project's first person.
function voiceOf(project: Society): { lines?: string[] | undefined } {
  const runtime = project.people[0]?.runtime;
  if (typeof runtime !== "object" || !runtime.options) throw Error("Expected a scripted voice runtime.");
  return runtime.options;
}
function text(files: Readonly<ProjectFiles>, name: string): string {
  const body = files[name];
  assert.equal(typeof body, "string", name);
  return String(body);
}
const manifest = (files: Readonly<ProjectFiles>, name: string): Manifest => parse(text(files, name)) as Manifest;

// Expands the eight Stopera hearing panels past Spawnfile's 128-agent single-project limit so multi-unit splitting is exercised.
function largeAssembly(): Society {
  const base = amsterdamAssembly();
  const people: Society["people"] = [];
  for (const panel of base.teams.slice(1)) {
    const members = base.people.filter((p) => p.teamIds.includes(panel.id));
    for (let copy = 0; copy < 5; copy++) {
      for (const member of members) {
        people.push(copy === 0 ? structuredClone(member) : { ...structuredClone(member), id: `${member.id}-${copy + 1}`, name: `${member.name} ${copy + 1}` });
      }
    }
  }
  return { ...base, people, relations: [] };
}

test("the assembly is one editable organization with 38 Amsterdam speakers and splits cleanly past the 128-agent limit", () => {
  const preset = registryTemplate("organization/amsterdam-assembly");
  assert.equal(templateType(preset), "organization");
  const project = projectFromTemplate(preset);
  const edit = new FormData();
  edit.set("runtime", "scripted-voice");
  edit.set("lines", "I checked the sign.\n\nPlease move it to the crossing.");
  const speaker = must(project.people[0]);
  Object.assign(speaker, readAgentSettings(edit, speaker));
  validateSociety(project);
  const files = designFiles(project);
  const { units } = JSON.parse(text(files, "rehearsal.json")) as Rehearsal;
  assert.equal(units.length, 1);
  assert.equal(new Set(units.flatMap((u) => u.speakers)).size, project.people.length);
  const root = manifest(files, "Spawnfile");
  assert.equal(root.adapters["scripted-voice"], "./harness/adapter.mjs");
  const voice = parse(text(files, "agents/" + speaker.id + "/Spawnfile")) as { runtime: { options: { lines: string[] } } };
  assert.deepEqual(voice.runtime.options.lines, ["I checked the sign.", "Please move it to the crossing."]);
  assert.notDeepEqual(voice.runtime, preset.people[0]?.runtime);
  assert.deepEqual((JSON.parse(text(files, "noopolis.json")) as { society: unknown }).society, project);

  const largeFiles = designFiles(largeAssembly());
  const large = JSON.parse(text(largeFiles, "rehearsal.json")) as Rehearsal;
  assert.equal(large.units.length, 8);
  const largeRoot = manifest(largeFiles, "Spawnfile");
  for (const { source, speakers } of large.units) {
    const team = manifest(largeFiles, source + "/Spawnfile");
    assert.ok(largeRoot.members.some((m) => m.ref === "./" + source && m.id === team.name));
    assert.deepEqual(team.members.map((m) => m.id).sort(), speakers);
  }
});

test("a shared speaker has one script and mixed runtime exports retain the adapter", () => {
  const project = largeAssembly();
  const agent = must(project.people[0]);
  agent.teamIds.push("plantage");
  const files = designFiles(project);
  const units = (JSON.parse(text(files, "rehearsal.json")) as Rehearsal).units;
  assert.equal(units.filter((u) => u.speakers.includes(agent.id)).length, 2);
  assert.equal(new Set(units.flatMap((u) => u.speakers)).size, project.people.length);
  agent.runtime = "picoclaw";
  const mixed = designFiles(project);
  assert.ok(mixed["harness/adapter.mjs"]);
  assert.equal(mixed["rehearse.mjs"], undefined);
  assert.equal(manifest(mixed, "agents/" + agent.id + "/Spawnfile").runtime, "picoclaw");
});

test("speaking lines preserve literal text and invalid scripts fail in the editor and runtime", async () => {
  const files = designFiles(amsterdamAssembly(1));
  for (const name of ["adapter.mjs", "voice.mjs", "rehearse.mjs"])
    assert.equal(files[name === "rehearse.mjs" ? name : "harness/" + name],
      await readFile(new URL("../../../../noopolis/exports/" + name, import.meta.url), "utf8"));
  // Run the harness the export ships, not the CLI's source copy.
  const { checkLines, speak } = await import("data:text/javascript," + encodeURIComponent(text(files, "harness/voice.mjs"))) as
    { checkLines(lines: unknown): void; speak(script: { speaker: string; lines: string[] }): unknown };
  const script = { speaker: "anneke-de-vries", lines: ['Say "hello" & read `date` literally.'] };
  assert.deepEqual(speak(script), [{ round: 1, speaker: script.speaker, text: script.lines[0] }]);
  for (const lines of [undefined, [], [null], [" "], ["two\nlines"]]) {
    assert.throws(() => checkLines(lines));
    const project = amsterdamAssembly(1);
    Object.assign(voiceOf(project), { lines });
    assert.throws(() => validateSociety(project));
  }
});

test("the public CLI compiles and executes edited lines and a failed rebuild keeps the previous cast",
  { skip: !process.env.SPAWNFILE_BIN, timeout: 90_000 }, async (t) => {
    const dir = await mkdtemp(path.join(tmpdir(), "amsterdam-rehearsal-"));
    t.onTestFinished(() => rm(dir, { recursive: true, force: true }));
    const project = amsterdamAssembly(1);
    project.people = project.people.slice(0, 2);
    const edited = "The Saturday sign needs a larger arrow.";
    voiceOf(project).lines = [edited];
    for (const [name, body] of Object.entries(designFiles(project))) {
      const target = path.join(dir, name);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, body);
    }
    // Exercise overlapping native projects without launching a large cast.
    const agent = must(project.people[0]).id;
    const second = must(project.people[1]).id;
    const units = [{ source: ".", speakers: project.people.map((p) => p.id) },
      { source: "agents/" + agent, speakers: [agent] }];
    await writeFile(path.join(dir, "rehearsal.json"), JSON.stringify({ units }));
    const invoke = (action: string) => exec(process.execPath, ["rehearse.mjs", action], { cwd: dir });
    await invoke("compile");
    const { stdout } = await invoke("run");
    const rows = stdout.trimEnd().split("\n").map((row) => JSON.parse(row) as { round: number; speaker: string; text: string });
    assert.deepEqual(rows.map((r) => [r.round, r.speaker]), [[1, second], [1, agent], [2, second]]);
    assert.equal(rows[1]?.text, edited);
    const pointer = path.join(dir, ".rehearsal", "current");
    const build = await readFile(pointer, "utf8");
    const compiled = path.join(dir, ".rehearsal", build, "1", "runtimes", "scripted-voice", "agents", agent);
    assert.match(await readFile(path.join(compiled, "workspace", "AGENTS.md"), "utf8"), new RegExp(must(project.people[0]).name, "u"));
    await writeFile(path.join(dir, "agents", agent, "Spawnfile"), "invalid source\n");
    await assert.rejects(invoke("compile"));
    assert.equal(await readFile(pointer, "utf8"), build);
    assert.equal((await invoke("run")).stdout, stdout);
    await rm(path.join(compiled, "voice.json"));
    await assert.rejects(invoke("run"), (e: unknown) => isFailure(e) && e.stdout === "" && e.code !== 0);
  });
