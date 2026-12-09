// Golden output of a ward with a civic order: what reaches Spawnfile (docs, the rulebook tool and its bundle)
// and Simfile (law and report variables). Rewrite with NOOPOLIS_UPDATE_GOLDEN=1 after an intended change.
import { test } from "vitest";
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { compileProject } from "../export/project-export.ts";
import { ward } from "./civics-test-support.ts";
import { setAgentMind } from "../project/agent-body.ts";

const golden = new URL("./golden/", import.meta.url);
const update = process.env.NOOPOLIS_UPDATE_GOLDEN === "1";

// The text files of a ustar archive.
function untar(bytes: Uint8Array): Record<string, string> {
  const files: Record<string, string> = {}, decoder = new TextDecoder();
  for (let at = 0; at + 512 <= bytes.length;) {
    const name = decoder.decode(bytes.subarray(at, at + 100)).replace(/\0.*$/su, "");
    if (!name) break;
    const size = parseInt(decoder.decode(bytes.subarray(at + 124, at + 135)), 8);
    files[name] = decoder.decode(bytes.subarray(at + 512, at + 512 + size));
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return files;
}

async function matches(name: string, actual: string): Promise<void> {
  const file = new URL(name.replaceAll("/", "__"), golden);
  if (update) {
    await mkdir(golden, { recursive: true });
    await writeFile(file, actual);
  }
  assert.equal(actual, await readFile(file, "utf8"), name + " differs from its golden copy");
}

test("the ward compiles its civic order to Spawnfile and Simfile as the golden copies", async () => {
  const society = ward();
  for (const p of society.people) setAgentMind(p, { body: "llm" });
  const files = compileProject(society, () => ({}));
  for (const path of ["Spawnfile", "TEAM.md", "Simfile", "agents/ada/Spawnfile", "agents/ada/AGENTS.md", "agents/bo/Spawnfile",
    "agents/cy/Spawnfile", "teams/hall/TEAM.md"]) {
    const text = files[path];
    assert.equal(typeof text, "string", path);
    await matches(path, String(text));
  }
  const bundle = files["infrastructure/civics.tar"];
  assert.ok(bundle instanceof Uint8Array);
  const inside = untar(bundle);
  assert.deepEqual(Object.keys(inside), ["rulebook-mcp.mjs", "rulebook.json"]);
  await matches("rulebook.json", inside["rulebook.json"] ?? "");
  assert.match(inside["rulebook-mcp.mjs"] ?? "", /^\/\/ @ts-check/u);
});

test("a project without civics compiles exactly as before: no tool, bundle, docs or variables", () => {
  const plain = ward();
  delete plain.civics;
  const files = compileProject(plain, () => ({}));
  assert.equal(files["infrastructure/civics.tar"], undefined);
  assert.doesNotMatch(String(files["agents/ada/Spawnfile"]), /rulebook/);
  assert.doesNotMatch(String(files["TEAM.md"]) + String(files["agents/ada/AGENTS.md"]), /Civic/);
  assert.doesNotMatch(String(files.Simfile), /law_/);
});
