import assert from "node:assert/strict";
import { test } from "vitest";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { nearest, validateFolder } from "./validate.ts";

const example = fileURLToPath(new URL("../../../skills/noopolis-simulation/references/example.noopolis.json", import.meta.url));

async function folderWith(t: { onTestFinished: (fn: () => Promise<void>) => void }, edit: (design: { society: Record<string, unknown> }) => void): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), "noopolis-validate-"));
  t.onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const design = JSON.parse(await readFile(example, "utf8")) as { society: Record<string, unknown> };
  edit(design);
  await writeFile(path.join(dir, "noopolis.json"), JSON.stringify(design, null, 2));
  return dir;
}

test("the skill's example is valid and names the defaults it fills in", async (t) => {
  const result = await validateFolder(await folderWith(t, () => undefined));
  assert.deepEqual(result.issues, []);
  assert.ok(result.valid && result.defaults.length > 0);
});

test("an unknown map symbol is an error at its pointer that suggests the real one", async (t) => {
  const dir = await folderWith(t, (design) => {
    const [home] = design.society["teams"] as Record<string, unknown>[];
    if (home) home["mapSymbol"] = "home";
  });
  const result = await validateFolder(dir);
  const issue = result.issues.find((i) => i.pointer === "/society/teams/0/mapSymbol");
  assert.ok(!result.valid && issue, JSON.stringify(result.issues));
  assert.equal(issue.severity, "error");
  assert.match(issue.fix, /"house"/u);
  assert.ok(issue.line > 1 && issue.column > 1);
});

test("typos are matched to the nearest known word", () => {
  assert.equal(nearest("golde", ["gold", "green", "blue"]), "gold");
  assert.equal(nearest("zzzzzz", ["gold"]), undefined);
});

test("dynamics reference errors point to the source in order and suggest declared ids", async (t) => {
  const dir = await folderWith(t, ({ society }) => {
    society.dynamics = {
      stocks: { bread: 2 }, queues: { line: { at: "ghost" } },
      rules: [{ when: "tick", then: { from: "line", to: "exit", take: "bred" } }],
    };
  });
  const result = await validateFolder(dir);
  assert.equal(result.valid, false);
  assert.deepEqual(result.issues.map(i => [i.pointer, i.code]), [
    ["/society/dynamics/queues/line/at", "unknown_place"], ["/society/dynamics/rules/0/then/take", "unknown_stock"],
  ]);
  assert.match(result.issues[1]?.fix ?? "", /"bread"/);
  assert.ok(result.issues.every(i => i.line > 1 && i.column > 1));
});
