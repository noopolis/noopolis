import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { demo, emptySociety } from "../src/model.js";
import { loadWorkspace, saveWorkspace } from "./workspace.js";

async function folder(t) {
  const root = await mkdtemp(path.join(tmpdir(), "noopolis-folder-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}
test("folder saves publish a complete local revision and reject stale writes", async (t) => {
  const root = await folder(t),
    first = (await loadWorkspace(root)).view;
  assert.deepEqual(await readdir(root), []);
  const s = demo(),
    saved = await saveWorkspace(root, { revision: first.revision, society: s });
  assert.match(await readFile(path.join(root, saved.target, "Spawnfile"), "utf8"), /kind: team/);
  assert.deepEqual((await loadWorkspace(root)).view.society, s);
  await assert.rejects(saveWorkspace(root, { revision: first.revision, society: s }), (err) => err.status === 409);
  const draft = await saveWorkspace(root, { revision: saved.revision, society: emptySociety("Tomorrow") });
  assert.equal(draft.draft, true);
  assert.match(await readFile(path.join(root, saved.target, "agents/ada/AGENTS.md"), "utf8"), /Ada Quinn/);
});

test("existing native inline profiles and untouched source survive a folder edit", async (t) => {
  const root = await folder(t);
  const native =
    'spawnfile_version: "0.1"\nkind: team\nname: workshop\nmode: hierarchical\nlead: architect\nmembers:\n  - id: architect\n    runtime: openclaw\n    workspace:\n      docs:\n        system: ./profile.md\n';
  await writeFile(path.join(root, "Spawnfile"), native);
  await writeFile(path.join(root, "profile.md"), "Build carefully.");
  const first = (await loadWorkspace(root)).view;
  assert.equal(first.society.people[0].instructions, "Build carefully.");
  assert.equal(first.society.teams[0].leadId, first.society.people[0].id);
  first.society.people[0].instructions = "Make a scale model.";
  const next = await saveWorkspace(root, { revision: first.revision, society: first.society });
  assert.match(await readFile(path.join(root, next.target, "agents/architect/AGENTS.md"), "utf8"), /scale model/);
  assert.equal(await readFile(path.join(root, "Spawnfile"), "utf8"), native);
  assert.equal(await readFile(path.join(root, "profile.md"), "utf8"), "Build carefully.");
});
