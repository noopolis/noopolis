import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test, type TestContext } from "vitest";
import { parse } from "yaml";
import { sha256 } from "./fsafe.ts";
import { patchAgentSpawnfile } from "./agent-patch.ts";

async function tempFolder(t: TestContext): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), "noopolis-agent-patch-"));
  t.onTestFinished(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test("patchAgentSpawnfile handles agent folder names containing #", async (t) => {
  const root = await tempFolder(t);
  await writeFile(
    path.join(root, "Spawnfile"),
    [
      'spawnfile_version: "0.1"',
      "kind: team",
      "name: newsroom",
      "members:",
      "  - id: desk_lead",
      "    ref: ./agents/desk#1/Spawnfile",
      "",
    ].join("\n"),
  );
  await mkdir(path.join(root, "agents", "desk#1"), { recursive: true });
  const desk1Yaml = [
    'spawnfile_version: "0.1"',
    "kind: agent",
    "name: desk_lead",
    "runtime: openclaw",
    "",
  ].join("\n");
  await writeFile(path.join(root, "agents", "desk#1", "Spawnfile"), desk1Yaml);

  const patched = await patchAgentSpawnfile(root, "desk-lead", {
    runtime: "picoclaw",
    expectedHash: sha256(desk1Yaml),
  });
  assert.equal(patched.file, "agents/desk#1/Spawnfile");
  assert.equal(patched.runtime, "picoclaw");
  const updated = await readFile(path.join(root, "agents", "desk#1", "Spawnfile"), "utf8");
  assert.equal(patched.hash, sha256(updated));
  assert.match(updated, /^runtime: picoclaw$/m);

  // Inline member inside a team manifest whose folder also contains #.
  await mkdir(path.join(root, "teams", "desk#2"), { recursive: true });
  await writeFile(
    path.join(root, "Spawnfile"),
    [
      'spawnfile_version: "0.1"',
      "kind: team",
      "name: newsroom",
      "members:",
      "  - id: desk_two",
      "    ref: ./teams/desk#2/Spawnfile",
      "",
    ].join("\n"),
  );
  const desk2Yaml = [
    'spawnfile_version: "0.1"',
    "kind: team",
    "name: desk_two",
    "members:",
    "  - id: inline_writer",
    "    runtime: openclaw",
    "",
  ].join("\n");
  await writeFile(path.join(root, "teams", "desk#2", "Spawnfile"), desk2Yaml);
  const inlinePatched = await patchAgentSpawnfile(root, "inline-writer", {
    runtime: "picoclaw",
    expectedHash: sha256(desk2Yaml),
  });
  assert.equal(inlinePatched.file, "teams/desk#2/Spawnfile");
  assert.equal(inlinePatched.runtime, "picoclaw");
});

test("patchAgentSpawnfile preserves YAML anchors referenced by aliases", async (t) => {
  const root = await tempFolder(t);
  const anchoredYaml = [
    'spawnfile_version: "0.1"',
    "kind: agent",
    "name: anchor_agent",
    "runtime: &rt openclaw # anchored runtime",
    "metadata:",
    "  default_runtime: *rt",
    "",
  ].join("\n");
  await writeFile(path.join(root, "Spawnfile"), anchoredYaml);

  const patched = await patchAgentSpawnfile(root, "anchor-agent", {
    runtime: "picoclaw",
    expectedHash: sha256(anchoredYaml),
  });
  assert.equal(patched.runtime, "picoclaw");
  const updated = await readFile(path.join(root, "Spawnfile"), "utf8");
  assert.ok(updated.includes("runtime: &rt picoclaw # anchored runtime"), `got:\n${updated}`);
  const parsed = parse(updated) as { runtime?: string; metadata?: { default_runtime?: string } };
  assert.equal(parsed.runtime, "picoclaw");
  assert.equal(parsed.metadata?.default_runtime, "picoclaw");
});

test("patchAgentSpawnfile preserves CRLF line endings", async (t) => {
  const root = await tempFolder(t);
  const crlf = [
    "# CRLF manifest",
    'spawnfile_version: "0.1"',
    "kind: agent",
    "name: crlf_agent",
    "runtime: openclaw",
    "execution:",
    "  model:",
    "    primary:",
    "      provider: openai",
    "      name: gpt-4o",
    "",
  ].join("\r\n");
  await writeFile(path.join(root, "Spawnfile"), crlf);

  await patchAgentSpawnfile(root, "crlf-agent", {
    runtime: "picoclaw",
    model: { provider: "anthropic", name: "claude-sonnet-4-5", auth: { method: "claude-code" } },
    expectedHash: sha256(crlf),
  });

  const updated = await readFile(path.join(root, "Spawnfile"), "utf8");
  assert.ok(updated.includes("\r\n"), "expected CRLF endings");
  assert.equal(updated.replace(/\r\n/g, "").includes("\n"), false, "expected no bare LF endings");
  assert.ok(updated.includes("runtime: picoclaw\r\n"));
});

test("patchAgentSpawnfile rejects missing or stale expectedHash without modifying disk", async (t) => {
  const root = await tempFolder(t);
  const initial = 'spawnfile_version: "0.1"\nkind: agent\nname: desk\nruntime: openclaw\n';
  await writeFile(path.join(root, "Spawnfile"), initial);

  await assert.rejects(
    patchAgentSpawnfile(root, "desk", { runtime: "picoclaw" }),
    (err: unknown) => (err as { status?: number }).status === 400,
  );
  await assert.rejects(
    patchAgentSpawnfile(root, "desk", { runtime: "picoclaw", expectedHash: "0".repeat(64) }),
    (err: unknown) => (err as { status?: number }).status === 409,
  );
  assert.equal(await readFile(path.join(root, "Spawnfile"), "utf8"), initial);
});
