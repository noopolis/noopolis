import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test, type TestContext } from "vitest";
import { parse, stringify } from "yaml";
import { compileProject } from "../export/project-export.ts";
import { FORMAT } from "../project/model-schema.ts";
import { readSource } from "./import.ts";

const shared = { id: "app", kind: "git", url: "git@github.com:acme/app.git", tag: "v2", mount: "./repos/app", mode: "readonly", fetch: "build", auth: { ssh_key_env: "DEPLOY_KEY" } };
const own = { id: "notes", kind: "git", url: "https://github.com/acme/notes.git", mount: "./repos/notes", mode: "mutable" };

type Manifest = { workspace?: { resources?: unknown }; shared?: { workspace?: { resources?: unknown } } };
async function writeFiles(folder: string, files: Record<string, string | Uint8Array>): Promise<void> {
  for (const [name, body] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(folder, name)), { recursive: true });
    await writeFile(path.join(folder, name), body);
  }
}

test("a Spawnfile project keeps its team and agent git resources through import, export and reopening", async (t: TestContext) => {
  const folder = await mkdtemp(path.join(tmpdir(), "noopolis-git-resources-"));
  t.onTestFinished(() => rm(folder, { recursive: true, force: true }));
  const doc = { spawnfile_version: "0.1" };
  await writeFiles(path.join(folder, "source"), {
    Spawnfile: stringify({ ...doc, kind: "team", name: "desk", mode: "swarm", shared: { workspace: { resources: [shared] } }, members: [{ id: "kit", ref: "./agents/kit" }] }),
    "agents/kit/Spawnfile": stringify({ ...doc, kind: "agent", name: "kit", runtime: "openclaw", workspace: { resources: [own] } }),
  });

  const imported = await readSource(path.join(folder, "source"), () => ({}));
  assert.ok(imported.society);
  assert.deepEqual(imported.unmapped, []);

  const exported = (files: Record<string, string | Uint8Array>) => {
    const team = parse(String(files.Spawnfile)) as Manifest;
    const agent = parse(String(files["agents/kit/Spawnfile"])) as Manifest;
    return [team.shared?.workspace?.resources, agent.workspace?.resources];
  };
  const files = compileProject(imported.society, () => ({}));
  assert.deepEqual(exported(files), [[shared], [own]]);
  assert.doesNotMatch(String(files["TEAM.md"]), /Repository harness/);

  // A saved design that predates the folder's repositories picks them up from the Spawnfile beside it.
  const design = structuredClone(imported.society);
  for (const node of [...design.teams, ...design.people]) delete node.resources;
  await writeFiles(path.join(folder, "saved"), { ...files, "noopolis.json": JSON.stringify({ format: FORMAT, society: design }) });
  const reopened = (await readSource(path.join(folder, "saved"), () => ({}))).society;
  assert.ok(reopened);
  assert.deepEqual(exported(compileProject(reopened, () => ({}))), [[shared], [own]]);
});
