import assert from "node:assert/strict";
import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { test } from "vitest";
import { parse } from "yaml";
import { demo, readAgentModel, setAgentMind, setAgentModel, setAgentRuntime } from "@noopolis/model";
import { sha256 } from "@noopolis/model/folder";
import { resolveProjectSpawnfileDir } from "./live-run-project-paths.ts";
import { stubProbes, tempFolder } from "./live-run-test-support.ts";
import { startNoopolis } from "./server.ts";
import { loadWorkspace, saveWorkspace } from "./workspace.ts";

test("writing an agent model change back to the project emits Spawnfile execution.model.primary", async (t) => {
  const root = await tempFolder(t);
  const initial = (await loadWorkspace(root)).view;
  const society = demo();
  const agent = society.people[0];
  assert.ok(agent);

  setAgentMind(agent, { body: "llm" });
  setAgentRuntime(agent, "openclaw");
  setAgentModel(agent, {
    provider: "anthropic",
    name: "claude-sonnet-4-5",
    auth: { method: "claude-code" },
  });

  const saved = await saveWorkspace(root, { revision: initial.revision, society });
  const manifestRaw = await readFile(path.join(root, saved.target, "agents", agent.id, "Spawnfile"), "utf8");
  const manifest = parse(manifestRaw) as {
    runtime?: string;
    execution?: { model?: { primary?: { provider?: string; name?: string; auth?: { method?: string } } } };
  };
  assert.equal(manifest.runtime, "openclaw");
  assert.deepEqual(manifest.execution?.model?.primary, {
    provider: "anthropic",
    name: "claude-sonnet-4-5",
    auth: { method: "claude-code" },
  });

  // Update the model again and verify the new revision round-trips through loadWorkspace.
  setAgentModel(agent, {
    provider: "openai",
    name: "gpt-5.4",
    auth: { method: "codex" },
  });
  const second = await saveWorkspace(root, { revision: saved.revision, society });
  const reloaded = (await loadWorkspace(root)).view.society;
  const reloadedAgent = reloaded?.people.find((p) => p.id === agent.id);
  assert.ok(reloadedAgent);
  assert.deepEqual(readAgentModel(reloadedAgent), {
    provider: "openai",
    name: "gpt-5.4",
    auth: { method: "codex" },
  });
  const secondRaw = await readFile(path.join(root, second.target, "agents", agent.id, "Spawnfile"), "utf8");
  assert.match(secondRaw, /provider: openai/);
  assert.match(secondRaw, /name: gpt-5\.4/);
  assert.match(secondRaw, /method: codex/);
});

test("POST /api/live-run/agent edits only model and runtime in the real root agent Spawnfile byte-for-byte", async (t) => {
  const root = await tempFolder(t);
  await writeFile(
    path.join(root, "Spawnfile"),
    [
      'spawnfile_version: "0.1"',
      "kind: team",
      "name: newsroom",
      "members:",
      "  - id: chief_editor",
      "    ref: ./agents/Chief_Folder_99/Spawnfile",
      "",
    ].join("\n"),
  );
  await mkdir(path.join(root, "agents", "Chief_Folder_99"), { recursive: true });
  await writeFile(path.join(root, "agents", "Chief_Folder_99", "AGENTS.md"), "# Chief\n");
  const originalAgentYaml = [
    "# Hand-edited agent manifest comment",
    'spawnfile_version: "0.1"',
    "kind: agent",
    "name: chief_editor",
    "description: Runs the desk # keep description comment",
    "runtime: openclaw # keep runtime comment",
    "workspace:",
    "  docs:",
    "    system: AGENTS.md",
    "  skills:",
    "    - fact-check",
    "    - copy-edit",
    "  resources:",
    "    - id: style-guide",
    "      kind: volume",
    "      source: ./style",
    "environment:",
    "  vars:",
    "    EDITION: morning",
    "execution:",
    "  sandbox:",
    "    mode: strict # keep sandbox comment",
    "  model:",
    "    primary:",
    "      provider: openai",
    "      name: gpt-4o",
    "      auth:",
    "        method: api_key",
    "    fallbacks:",
    "      - provider: anthropic",
    "        name: claude-haiku-4-5",
    "",
  ].join("\n");
  await writeFile(path.join(root, "agents", "Chief_Folder_99", "Spawnfile"), originalAgentYaml);

  // Even if a stale .noopolis/current.json exists, resolveProjectSpawnfileDir must prefer the real root Spawnfile.
  const staleSha = "a".repeat(64);
  await mkdir(path.join(root, ".noopolis", "revisions", staleSha), { recursive: true });
  await writeFile(path.join(root, ".noopolis", "revisions", staleSha, "Spawnfile"), 'spawnfile_version: "0.1"\nkind: team\nname: stale\nmembers: []\n');
  const currentJson = JSON.stringify({ format: "noopolis.folder.v1", revision: staleSha, draft: false }) + "\n";
  await writeFile(path.join(root, ".noopolis", "current.json"), currentJson);

  const { server, url, token } = await startNoopolis({ folder: root, port: 0, liveRunProbes: stubProbes() });
  t.onTestFinished(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const origin = url.replace(/\/$/, "");

  // Missing token -> 401.
  const noToken = await fetch(new URL("api/live-run/agent", url), {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ agentId: "chief-editor", runtime: "picoclaw" }),
  });
  assert.equal(noToken.status, 401);

  // Unknown agent -> 409 and untouched file.
  const originalHash = sha256(originalAgentYaml);
  const missingAgent = await fetch(new URL("api/live-run/agent", url), {
    method: "POST",
    headers: { "X-Noopolis-Token": token, Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ agentId: "nobody", runtime: "picoclaw", expectedHash: originalHash }),
  });
  assert.equal(missingAgent.status, 409);
  assert.equal(await readFile(path.join(root, "agents", "Chief_Folder_99", "Spawnfile"), "utf8"), originalAgentYaml);

  // Targeted edit using the slug id ("chief-editor") updates the real custom-named folder file.
  const editRes = await fetch(new URL("api/live-run/agent", url), {
    method: "POST",
    headers: { "X-Noopolis-Token": token, Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({
      agentId: "chief-editor",
      runtime: "picoclaw",
      model: { provider: "anthropic", name: "claude-sonnet-4-5", auth: { method: "claude-code" } },
      expectedHash: originalHash,
    }),
  });
  assert.equal(editRes.status, 200);
  const edited = (await editRes.json()) as { ok: boolean; file: string; runtime?: string };
  assert.equal(edited.ok, true);
  assert.equal(edited.file, "agents/Chief_Folder_99/Spawnfile");
  assert.equal(edited.runtime, "picoclaw");

  const updatedRaw = await readFile(path.join(root, "agents", "Chief_Folder_99", "Spawnfile"), "utf8");
  // Every untouched field and comment is preserved byte for byte.
  for (const preserved of [
    "# Hand-edited agent manifest comment",
    "description: Runs the desk # keep description comment",
    "runtime: picoclaw # keep runtime comment",
    "  skills:\n    - fact-check\n    - copy-edit",
    "  resources:\n    - id: style-guide\n      kind: volume\n      source: ./style",
    "environment:\n  vars:\n    EDITION: morning",
    "  sandbox:\n    mode: strict # keep sandbox comment",
    "    fallbacks:\n      - provider: anthropic\n        name: claude-haiku-4-5",
  ]) {
    assert.ok(updatedRaw.includes(preserved), `missing preserved text: ${preserved}\n--- got ---\n${updatedRaw}`);
  }
  const parsedUpdated = parse(updatedRaw) as {
    runtime?: string;
    execution?: { model?: { primary?: { provider?: string; name?: string; auth?: { method?: string } } } };
  };
  assert.equal(parsedUpdated.runtime, "picoclaw");
  assert.deepEqual(parsedUpdated.execution?.model?.primary, {
    provider: "anthropic",
    name: "claude-sonnet-4-5",
    auth: { method: "claude-code" },
  });

  // Folder name was not rewritten to slug, and .noopolis/current.json was not touched.
  await assert.rejects(access(path.join(root, "agents", "chief-editor")));
  assert.equal(await readFile(path.join(root, ".noopolis", "current.json"), "utf8"), currentJson);

  // resolveProjectSpawnfileDir prefers the real root Spawnfile over .noopolis/current.json.
  assert.equal(await resolveProjectSpawnfileDir(root), root);
});

test("POST /api/live-run/agent requires current file hash and returns 409 on disk conflict without overwriting", async (t) => {
  const root = await tempFolder(t);
  await writeFile(
    path.join(root, "Spawnfile"),
    [
      'spawnfile_version: "0.1"',
      "kind: team",
      "name: newsroom",
      "members:",
      "  - id: chief_editor",
      "    ref: ./agents/chief/Spawnfile",
      "",
    ].join("\n"),
  );
  await mkdir(path.join(root, "agents", "chief"), { recursive: true });
  const agentFile = path.join(root, "agents", "chief", "Spawnfile");
  const initialYaml = [
    'spawnfile_version: "0.1"',
    "kind: agent",
    "name: chief_editor",
    "runtime: openclaw",
    "execution:",
    "  model:",
    "    primary:",
    "      provider: openai",
    "      name: gpt-4o",
    "",
  ].join("\n");
  await writeFile(agentFile, initialYaml);

  const { server, url, token } = await startNoopolis({ folder: root, port: 0, liveRunProbes: stubProbes() });
  t.onTestFinished(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const origin = url.replace(/\/$/, "");

  // Missing expectedHash -> 400 and file untouched.
  const noHash = await fetch(new URL("api/live-run/agent", url), {
    method: "POST",
    headers: { "X-Noopolis-Token": token, Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ agentId: "chief-editor", runtime: "picoclaw" }),
  });
  assert.equal(noHash.status, 400);
  assert.equal(await readFile(agentFile, "utf8"), initialYaml);

  // Read current agent manifest hash from /api/live-run/status.
  const statusRes = await fetch(new URL("api/live-run/status", url), {
    headers: { "X-Noopolis-Token": token },
  });
  const status = (await statusRes.json()) as {
    agentFiles?: Record<string, { file: string; hash: string }>;
  };
  const initialHash = status.agentFiles?.["chief-editor"]?.hash;
  assert.ok(initialHash && /^[a-f0-9]{64}$/.test(initialHash), "status must expose agent Spawnfile sha256 hash");

  // External disk edit changes runtime and model between load and save.
  const externalYaml = initialYaml.replace("runtime: openclaw", "runtime: claude-code").replace("name: gpt-4o", "name: claude-opus-4-6");
  await writeFile(agentFile, externalYaml);

  // Save using stale expectedHash -> 409 Conflict and external disk edit survives untouched.
  const staleRes = await fetch(new URL("api/live-run/agent", url), {
    method: "POST",
    headers: { "X-Noopolis-Token": token, Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ agentId: "chief-editor", runtime: "picoclaw", expectedHash: initialHash }),
  });
  assert.equal(staleRes.status, 409);
  assert.equal(await readFile(agentFile, "utf8"), externalYaml);

  // Reloading status gets the new hash; saving with it succeeds and returns the updated hash.
  const freshStatus = (await (await fetch(new URL("api/live-run/status", url), {
    headers: { "X-Noopolis-Token": token },
  })).json()) as { agentFiles?: Record<string, { file: string; hash: string }> };
  const freshHash = freshStatus.agentFiles?.["chief-editor"]?.hash;
  assert.ok(freshHash && freshHash !== initialHash);

  const okRes = await fetch(new URL("api/live-run/agent", url), {
    method: "POST",
    headers: { "X-Noopolis-Token": token, Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ agentId: "chief-editor", runtime: "picoclaw", expectedHash: freshHash }),
  });
  assert.equal(okRes.status, 200);
  const okBody = (await okRes.json()) as { ok: boolean; hash?: string };
  assert.equal(okBody.ok, true);
  assert.ok(okBody.hash && okBody.hash !== freshHash);

  // Even after saveWorkspace creates .noopolis/current.json, loadWorkspace reflects root Spawnfile runtime/model on reload.
  const ws = (await loadWorkspace(root)).view;
  assert.ok(ws.society);
  await saveWorkspace(root, { revision: ws.revision, society: ws.society });
  const okRes2 = await fetch(new URL("api/live-run/agent", url), {
    method: "POST",
    headers: { "X-Noopolis-Token": token, Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({
      agentId: "chief-editor",
      runtime: "openclaw",
      model: { provider: "anthropic", name: "claude-sonnet-4-5", auth: { method: "claude-code" } },
      expectedHash: okBody.hash,
    }),
  });
  assert.equal(okRes2.status, 200);
  const reloadedWs = (await loadWorkspace(root)).view;
  const reloadedChief = reloadedWs.society?.people.find((p) => p.id === "chief-editor");
  assert.ok(reloadedChief);
  assert.equal(reloadedChief.runtime, "openclaw");
  assert.deepEqual(readAgentModel(reloadedChief), {
    provider: "anthropic",
    name: "claude-sonnet-4-5",
    auth: { method: "claude-code" },
  });
});
