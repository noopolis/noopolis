import { test, type TestContext } from "vitest";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createProject, findEntry, registryIndex, registryProject } from "./create.ts";
import { loadWorkspace } from "./workspace.ts";
import { parseCreate } from "../bin/noopolis.ts";
import type { Society } from "@noopolis/model";

async function opened(dir: string): Promise<Society> {
  const { society } = (await loadWorkspace(dir)).view;
  assert.ok(society, "the folder holds a design");
  return society;
}

async function scratch(t: TestContext): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "noopolis-create-"));
  t.onTestFinished(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test("create writes a registry society that the folder launcher opens", async (t) => {
  const dir = path.join(await scratch(t), "amsterdam");
  const { entry, files } = await createProject({ kind: "society", name: "amsterdam", dir });
  assert.equal(entry.kind + "/" + entry.slug, "society/amsterdam");
  // Its residents are mechanical NPCs: no deployable organization, the whole cast seated in the preview.
  assert.ok(files.includes("noopolis.json") && files.includes("preview/organization/Spawnfile") && !files.includes("Spawnfile"));
  const society = await opened(dir);
  assert.equal(society.name, "Amsterdam");
  assert.equal(society.projectType, "society");
  assert.notEqual(society.id, "society-amsterdam");
});

test("every registry entry creates a project", async (t) => {
  const index = await registryIndex();
  for (const kind of ["society", "organization", "team", "skin", "behavior"])
    assert.ok(index.entries.some((e) => e.kind === kind), kind);
  for (const entry of index.entries.filter((e) => e.kind !== "behavior" && e.kind !== "layout" && e.kind !== "population"))
    assert.equal((await registryProject(entry)).name.length > 0, true, entry.slug);
  const dir = await scratch(t);
  const org = await createProject({ kind: "organization", name: "local-newsroom", dir: path.join(dir, "org") });
  assert.equal((await opened(org.dir)).projectType, "organization");
  const skin = await createProject({ kind: "skin", name: "rome", dir: path.join(dir, "skin") });
  assert.equal((await opened(skin.dir)).sceneRenderer, "rome");
  const amsterdam = await opened((await createProject({ kind: "blueprint", name: "amsterdam", dir: path.join(dir, "amsterdam") })).dir);
  assert.deepEqual([amsterdam.sceneRenderer, amsterdam.worldLayout, amsterdam.blueprint], ["amsterdam", "amsterdam", "amsterdam"]);
  await assert.rejects(createProject({ kind: "layout", name: "amsterdam", dir: path.join(dir, "layout") }), /Choose a kind/);
});

test("create runs a project by the behavior preset it is given, in its own skin", async (t) => {
  const dir = await scratch(t);
  const made = await createProject({ kind: "society", name: "amsterdam", dir: path.join(dir, "amsterdam"), behavior: "historical-rome" });
  const society = await opened(made.dir);
  assert.equal(society.behavior, "behavior/historical-rome");
  assert.equal(society.sceneRenderer, "amsterdam");
  await assert.rejects(createProject({ kind: "society", name: "amsterdam", dir: path.join(dir, "x"), behavior: "atlantis" }),
    /No behavior named atlantis\. Available: modern-city, .*historical-rome/);
  await assert.rejects(createProject({ kind: "behavior", name: "modern-city", dir: path.join(dir, "y") }), /Choose a kind/);
  assert.deepEqual(parseCreate(["society", "rome", "--behavior", "modern-city"]),
    { kind: "society", name: "rome", dir: undefined, behavior: "modern-city" });
  assert.deepEqual(parseCreate(["skin", "city", "here", "--behavior=historical-rome"]),
    { kind: "skin", name: "city", dir: "here", behavior: "historical-rome" });
  assert.throws(() => parseCreate(["society", "amsterdam", "--behavior"]), /Expected: create/);
  assert.throws(() => parseCreate(["society", "amsterdam", "--fast"]), /Unknown option/);
});

test("create refuses unknown names and folders that already hold files", async (t) => {
  const dir = await scratch(t);
  await assert.rejects(createProject({ kind: "society", name: "atlantis", dir }), /No society named atlantis/);
  await assert.rejects(createProject({ kind: "planet", name: "amsterdam", dir }), /Choose a kind/);
  await writeFile(path.join(dir, "notes.txt"), "keep");
  await assert.rejects(createProject({ kind: "team", name: "news-desk", dir }), /not empty/);
});

test("old kind names, package names and former societies still resolve", async () => {
  const index = await registryIndex();
  const ref = (kind: string, name: string) => { const e = findEntry(index, kind, name); return e.kind + "/" + e.slug; };
  assert.equal(ref("org", "local-newsroom"), "organization/local-newsroom");
  assert.equal(ref("organization", "@noopolis/org-local-newsroom"), "organization/local-newsroom");
  assert.equal(ref("skins", "@noopolis/skin-city"), "skin/city");
  assert.equal(ref("society", "press-shift"), "society/scene-clank-and-slop");
  assert.equal(ref("society", "@noopolis/society-evian-newsroom"), "organization/evian-newsroom");
  assert.equal(ref("society", "evening-edition"), "society/new-york-times-square");
  assert.equal(ref("society", "@noopolis/society-common-ground"), "society/amsterdam-ndsm");
  assert.throws(() => findEntry(index, "society", "local-newsroom"), /No society named local-newsroom/);
});
