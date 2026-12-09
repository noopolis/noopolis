import { test, type TestContext } from "vitest";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { bulletinFiles } from "@noopolis/builder/presets";
import { demo, emptySociety, setAgentMind } from "@noopolis/model";
import { startNoopolis } from "./server.ts";
import { loadWorkspace, saveWorkspace, type WorkspaceView } from "./workspace.ts";
import type { RoomSummary as Outlet, Society } from "@noopolis/model";

const conflict = (err: unknown): boolean => (err as { status?: number }).status === 409;
function opened(view: WorkspaceView): Society {
  assert.ok(view.society, "the folder holds a design");
  return view.society;
}
function rooms(view: WorkspaceView): Outlet[] {
  assert.ok(view.outlets, "the folder declares rooms");
  return view.outlets;
}

async function folder(t: TestContext): Promise<string> {
  const root = await mkdtemp(path.join(tmpdir(), "noopolis-folder-"));
  t.onTestFinished(() => rm(root, { recursive: true, force: true }));
  return root;
}
test("folder saves publish a complete local revision and reject stale writes", async (t) => {
  const root = await folder(t),
    first = (await loadWorkspace(root)).view;
  assert.deepEqual(await readdir(root), []);
  const s = demo();
  // LLM agents, so the saved revision deploys the whole organization.
  for (const person of s.people) setAgentMind(person, { body: "llm" });
  const saved = await saveWorkspace(root, { revision: first.revision, society: s });
  assert.match(await readFile(path.join(root, saved.target, "Spawnfile"), "utf8"), /kind: team/);
  assert.deepEqual((await loadWorkspace(root)).view.society, s);
  await assert.rejects(saveWorkspace(root, { revision: first.revision, society: s }), conflict);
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
  const first = (await loadWorkspace(root)).view, society = opened(first);
  const [team] = society.teams, [person] = society.people;
  assert.ok(team && person);
  assert.equal(society.projectType, "team");
  assert.equal(society.rootGroupId, team.id);
  assert.equal(person.instructions, "Build carefully.");
  assert.equal(team.leadId, person.id);
  person.instructions = "Make a scale model.";
  const next = await saveWorkspace(root, { revision: first.revision, society });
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
  const { server, url, token } = await startNoopolis({ folder: root, port: 0 });
  t.onTestFinished(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const unauthedGet = await fetch(new URL("api/workspace", url));
  assert.equal(unauthedGet.status, 401);
  const unauthedPost = await fetch(new URL("api/workspace", url), {
    method: "POST",
    headers: { Origin: url.replace(/\/$/, ""), "Content-Type": "application/json" },
    body: "{}",
  });
  assert.equal(unauthedPost.status, 401);
  const response = await fetch(new URL("api/workspace", url), {
    headers: { "X-Noopolis-Token": token },
  });
  assert.equal(response.status, 200);
  const served = await response.json() as { outlets: Outlet[] };
  assert.deepEqual(served.outlets, view.outlets);
  const [bulletin, notes] = rooms(view);
  assert.equal(rooms(view).length, 2);
  assert.deepEqual(bulletin, {
    teamId: "desk",
    network: "press",
    room: "bulletin",
    visibility: "public",
    publicRead: true,
    writePolicy: "members",
    members: ["kit"],
  });
  assert.equal(notes?.visibility, "private");
  assert.ok(!JSON.stringify(view).includes("PRIVATE_REF"));
  const saved = await saveWorkspace(root, { revision: view.revision, society: view.society });
  assert.deepEqual(saved.outlets, view.outlets);
  assert.equal(await readFile(path.join(root, "desk/Spawnfile"), "utf8"), native);
});

test("an exported design keeps call signs and shows rooms declared in its companion Spawnfile", async (t) => {
  const root = await folder(t);
  const files = bulletinFiles() as Record<string, string>;
  for (const [name, body] of Object.entries(files)) {
    const file = path.join(root, name);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, body);
  }
  const { view } = await loadWorkspace(root);
  assert.equal(opened(view).people.find((p) => p.id === "kit")?.name, "Spool-8");
  assert.deepEqual(
    rooms(view).map((r) => [r.teamId, r.room]),
    [["news-desk", "bulletin"]],
  );
  const desk = path.join(root, "teams/local-newsroom/teams/news-desk/Spawnfile");
  await writeFile(
    desk,
    (files["teams/local-newsroom/teams/news-desk/Spawnfile"] ?? "").replace("visibility: public", "visibility: private"),
  );
  const next = (await loadWorkspace(root)).view;
  assert.notEqual(next.revision, view.revision);
  assert.equal(rooms(next)[0]?.visibility, "private");
  await assert.rejects(
    saveWorkspace(root, { revision: view.revision, society: view.society }),
    conflict,
  );
});

test("GET and POST /api/workspace require the launcher session token", async (t) => {
  const root = await folder(t);
  const { server, url, token } = await startNoopolis({ folder: root, port: 0 });
  t.onTestFinished(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const origin = url.replace(/\/$/, "");
  const wrongToken = "0".repeat(token.length);

  assert.equal((await fetch(new URL("api/workspace", url))).status, 401);
  assert.equal(
    (await fetch(new URL("api/workspace", url), { headers: { "X-Noopolis-Token": wrongToken } })).status,
    401,
  );

  const okGet = await fetch(new URL("api/workspace", url), {
    headers: { "X-Noopolis-Token": token },
  });
  assert.equal(okGet.status, 200);
  const initial = (await okGet.json()) as { revision: string };

  const s = demo();
  const noTokenPost = await fetch(new URL("api/workspace", url), {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ revision: initial.revision, society: s }),
  });
  assert.equal(noTokenPost.status, 401);

  const wrongTokenPost = await fetch(new URL("api/workspace", url), {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json", "X-Noopolis-Token": wrongToken },
    body: JSON.stringify({ revision: initial.revision, society: s }),
  });
  assert.equal(wrongTokenPost.status, 401);

  const okPost = await fetch(new URL("api/workspace", url), {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json", "X-Noopolis-Token": token },
    body: JSON.stringify({ revision: initial.revision, society: s }),
  });
  assert.equal(okPost.status, 200);
  const saved = (await okPost.json()) as { society?: { name?: string } };
  assert.equal(saved.society?.name, s.name);
});
