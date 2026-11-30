import { test } from "vitest";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { bulletinFiles } from "@noopolis/builder/presets";
import { demo, emptySociety } from "@noopolis/builder/core";
import { startNoopolis } from "./server.js";
import { loadWorkspace, saveWorkspace } from "./workspace.js";

async function folder(t) {
  const root = await mkdtemp(path.join(tmpdir(), "noopolis-folder-"));
  t.onTestFinished(() => rm(root, { recursive: true, force: true }));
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
  assert.equal(first.society.projectType, "team");
  assert.equal(first.society.rootGroupId, first.society.teams[0].id);
  assert.equal(first.society.people[0].instructions, "Build carefully.");
  assert.equal(first.society.teams[0].leadId, first.society.people[0].id);
  first.society.people[0].instructions = "Make a scale model.";
  const next = await saveWorkspace(root, { revision: first.revision, society: first.society });
  assert.match(await readFile(path.join(root, next.target, "agents/architect/AGENTS.md"), "utf8"), /scale model/);
  assert.match(await readFile(path.join(root, next.target, "Spawnfile"), "utf8"), /lead: "architect"/);
  assert.equal(await readFile(path.join(root, "Spawnfile"), "utf8"), native);
  assert.equal(await readFile(path.join(root, "profile.md"), "utf8"), "Build carefully.");
});

test("native room access in a nested team is read-only metadata for its source revision", async (t) => {
  const root = await folder(t);
  await writeFile(
    path.join(root, "Spawnfile"),
    [
      'spawnfile_version: "0.1"',
      "kind: team",
      "name: newsroom",
      "members:",
      "  - id: desk",
      "    ref: ./desk/Spawnfile",
    ].join("\n"),
  );
  await mkdir(path.join(root, "desk"));
  const native = [
    'spawnfile_version: "0.1"',
    "kind: team",
    "name: desk",
    "members:",
    "  - id: kit",
    "    runtime: openclaw",
    "networks:",
    "  - id: press",
    "    provider: moltnet",
    "    server:",
    "      mode: managed",
    "      auth:",
    "        mode: bearer",
    "        public_read: true",
    "        tokens: [{id: producer, secret: PRIVATE_REF}]",
    "    rooms:",
    "      - {id: bulletin, visibility: public, write_policy: members, members: [kit]}",
    "      - {id: notes, visibility: private, members: [kit]}",
  ].join("\n");
  await writeFile(path.join(root, "desk/Spawnfile"), native);
  const { view } = await loadWorkspace(root);
  const { server, url } = await startNoopolis({ folder: root, port: 0 });
  t.onTestFinished(() => new Promise((resolve) => server.close(resolve)));
  const response = await fetch(new URL("api/workspace", url));
  assert.equal(response.status, 200);
  const served = await response.json();
  assert.deepEqual(served.outlets, view.outlets);
  assert.equal(view.outlets.length, 2);
  assert.deepEqual(view.outlets[0], {
    teamId: "desk",
    network: "press",
    room: "bulletin",
    visibility: "public",
    publicRead: true,
    writePolicy: "members",
    members: ["kit"],
  });
  assert.equal(view.outlets[1].visibility, "private");
  assert.ok(!JSON.stringify(view).includes("PRIVATE_REF"));
  const saved = await saveWorkspace(root, { revision: view.revision, society: view.society });
  assert.deepEqual(saved.outlets, view.outlets);
  assert.equal(await readFile(path.join(root, "desk/Spawnfile"), "utf8"), native);
});

test("an exported design keeps call signs and shows rooms declared in its companion Spawnfile", async (t) => {
  const root = await folder(t);
  const files = bulletinFiles();
  for (const [name, body] of Object.entries(files)) {
    const file = path.join(root, name);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, body);
  }
  const { view } = await loadWorkspace(root);
  assert.equal(view.society.people.find((p) => p.id === "kit").name, "Spool-8");
  assert.deepEqual(
    view.outlets.map((r) => [r.teamId, r.room]),
    [["news-desk", "bulletin"]],
  );
  const desk = path.join(root, "teams/local-newsroom/teams/news-desk/Spawnfile");
  await writeFile(
    desk,
    files["teams/local-newsroom/teams/news-desk/Spawnfile"].replace("visibility: public", "visibility: private"),
  );
  const next = (await loadWorkspace(root)).view;
  assert.notEqual(next.revision, view.revision);
  assert.equal(next.outlets[0].visibility, "private");
  await assert.rejects(
    saveWorkspace(root, { revision: view.revision, society: view.society }),
    (err) => err.status === 409,
  );
});
