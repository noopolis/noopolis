import assert from "node:assert/strict";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, test } from "vitest";
import { RECEIPT, SKILL, destinations, manage, type Receipt } from "./manage-skills.ts";

const identity = { commit: "a".repeat(40), cli: "0.1.0" };
const dirs: string[] = [];
const home = (): string => {
  const dir = mkdtempSync(path.join(tmpdir(), "noopolis-skill-"));
  dirs.push(dir);
  return dir;
};
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });

test("each host's skills folder follows the design's table, honouring CODEX_HOME and CLAUDE_CONFIG_DIR", () => {
  const roots = destinations("/h", { CODEX_HOME: "/c" });
  assert.equal(roots["codex"], "/c/skills");
  assert.equal(roots["claude"], "/h/.claude/skills");
  assert.deepEqual(Object.keys(roots).sort(), ["agy", "antigravity", "claude", "codex", "cursor", "gemini"]);
});

test("a link install writes a pinned receipt, repeats safely and uninstalls cleanly", () => {
  const dest = path.join(home(), "skills");
  assert.match(manage("install", { destination: dest, identity })[0] ?? "", /Installed .* \(link\)/);
  assert.ok(lstatSync(path.join(dest, SKILL)).isSymbolicLink());
  const receipt = JSON.parse(readFileSync(path.join(dest, RECEIPT), "utf8")) as Receipt;
  assert.equal(receipt.commit, identity.commit);
  assert.ok(receipt.files["SKILL.md"]);
  assert.match(manage("install", { destination: dest, identity })[0] ?? "", /Already installed/);
  assert.throws(() => manage("install", { destination: dest, identity: { ...identity, commit: "b".repeat(40) } }), /pinned to another/);
  manage("uninstall", { destination: dest });
  assert.ok(!existsSync(path.join(dest, SKILL)) && !existsSync(path.join(dest, RECEIPT)));
});

test("a copy install refuses to uninstall a modified copy and never touches unrelated folders", () => {
  const dest = path.join(home(), "skills");
  manage("install", { destination: dest, copy: true, identity });
  writeFileSync(path.join(dest, SKILL, "SKILL.md"), "changed");
  assert.throws(() => manage("uninstall", { destination: dest }), /modified copy/);
  const other = path.join(home(), "skills");
  manage("install", { destination: other, copy: true, identity });
  rmSync(path.join(other, RECEIPT));
  assert.throws(() => manage("uninstall", { destination: other }), /unrelated or modified/);
  // Someone else's folder of the same name is neither replaced nor removed.
  const taken = path.join(home(), "skills");
  mkdirSync(path.join(taken, SKILL), { recursive: true });
  writeFileSync(path.join(taken, SKILL, "SKILL.md"), "theirs");
  assert.throws(() => manage("install", { destination: taken, identity }), /unrelated/);
  assert.throws(() => manage("uninstall", { destination: taken }), /unrelated/);
  assert.equal(readFileSync(path.join(taken, SKILL, "SKILL.md"), "utf8"), "theirs");
});
