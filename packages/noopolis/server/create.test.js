import { test } from "vitest";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createProject, registryIndex, registryProject } from "./create.js";
import { loadWorkspace } from "./workspace.js";

async function scratch(t) {
  const dir = await mkdtemp(path.join(os.tmpdir(), "noopolis-create-"));
  t.onTestFinished(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test("create writes a registry society that the folder launcher opens", async (t) => {
  const dir = path.join(await scratch(t), "ward");
  const { entry, files } = await createProject({ kind: "society", name: "canal-ward", dir });
  assert.equal(entry.package, "@noopolis/society-canal-ward");
  assert.ok(files.includes("noopolis.json") && files.includes("Spawnfile"));
  const { view } = await loadWorkspace(dir);
  assert.equal(view.society.name, "Canal Ward");
  assert.equal(view.society.projectType, "society");
  assert.notEqual(view.society.id, "society-canal-ward");
});

test("every kind resolves to an installed registry package", async (t) => {
  const index = await registryIndex();
  for (const kind of ["society", "organization", "team", "skin"])
    assert.ok(index.entries.some((e) => e.kind === kind), kind);
  for (const entry of index.entries) assert.equal((await registryProject(entry)).name.length > 0, true, entry.package);
  const dir = await scratch(t);
  const org = await createProject({ kind: "organization", name: "local-newsroom", dir: path.join(dir, "org") });
  assert.equal((await loadWorkspace(org.dir)).view.society.projectType, "organization");
  const skin = await createProject({ kind: "skin", name: "roman-empire", dir: path.join(dir, "skin") });
  assert.equal((await loadWorkspace(skin.dir)).view.society.sceneRenderer, "roman-empire");
});

test("create refuses unknown names and folders that already hold files", async (t) => {
  const dir = await scratch(t);
  await assert.rejects(createProject({ kind: "society", name: "atlantis", dir }), /No society named atlantis/);
  await assert.rejects(createProject({ kind: "planet", name: "canal-ward", dir }), /Choose a kind/);
  await writeFile(path.join(dir, "notes.txt"), "keep");
  await assert.rejects(createProject({ kind: "team", name: "news-desk", dir }), /not empty/);
});
