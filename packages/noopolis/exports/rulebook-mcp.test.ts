import { test } from "vitest";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { civicsBundle, defaultCivicRoles, rulebookData, ruleSentence, validateSociety, type Person, type Society } from "@noopolis/model";
import { createRulebook, sentence } from "./rulebook-mcp.mjs";

// A ward with a mayor in its city hall, a police officer and a civilian, and one rule.
function ward(): Society {
  const person = (id: string, name: string, teamIds: string[], civicRole: string): Person =>
    ({ id, name, role: name, story: "", goal: "", instructions: "", teamIds, tools: [], civicRole });
  const team = (id: string, buildingUse: string) =>
    ({ id, name: id, parentId: null, color: "blue", description: "", mode: "swarm", dynamics: "", buildingUse });
  return validateSociety({
    id: "ward", name: "Ward", description: "", relations: [], teams: [team("hall", "city-hall"), team("post", "police-station")],
    people: [person("ada", "Ada", ["hall"], "mayor"), person("bo", "Bo", ["post"], "police"), person("cy", "Cy", [], "civilian")],
    civics: {
      roles: structuredClone([...defaultCivicRoles]), government: { name: "Ward Council", seat: "hall" }, agenda: [],
      rulebook: { name: "Ward Code", rules: [{ id: "quiet-hours", title: "Quiet hours", attributes: [], deontic: "must-not",
        aim: "play loud music", conditions: "after 22:00 in residential streets", orElse: "a fine of 20 credits", version: 1 }] },
    },
  });
}

const server = fileURLToPath(new URL("./rulebook-mcp.mjs", import.meta.url));

function setup(): { project: Society; dir: string; data: string; journal: string } {
  const project = ward(), dir = mkdtempSync(path.join(tmpdir(), "rulebook-"));
  const data = path.join(dir, "rulebook.json");
  writeFileSync(data, rulebookData(project));
  return { project, dir, data, journal: path.join(dir, "journal.jsonl") };
}

test("the server writes rule sentences exactly as the editor does", () => {
  const { project, dir } = setup();
  const rule = project.civics?.rulebook.rules[0];
  assert.ok(rule && project.civics);
  for (const variant of [rule, { ...rule, attributes: ["police", "mayor"], deontic: "may" as const, orElse: "" }])
    assert.equal(sentence(variant, project.civics.roles), ruleSentence(variant, project.civics.roles));
  assert.ok(civicsBundle(project).length > 1024);
  rmSync(dir, { recursive: true });
});

test("each role gets the tools it may use, and the server refuses the rest", () => {
  const { dir, data, journal } = setup();
  const book = JSON.parse(readFileSync(data, "utf8"));
  const names = (agent: string) => createRulebook(book, agent, journal + agent).list().map((tool) => tool.name);
  assert.deepEqual(names("ada"), ["read_rulebook", "change_rule"]);
  assert.deepEqual(names("bo"), ["read_rulebook", "report_violation", "list_reports"]);
  assert.deepEqual(names("cy"), ["read_rulebook"]);
  const refused = createRulebook(book, "cy", journal).call("change_rule", { change: "repeal", rule_id: "quiet-hours" });
  assert.equal(refused.isError, true);
  assert.match(refused.content[0]?.text ?? "", /A Civilian may not change the rulebook/);
  rmSync(dir, { recursive: true });
});

test("over stdio a mayor amends a rule and the journal holds the Simfile act for it", async () => {
  const { dir, data, journal } = setup();
  const child = spawn(process.execPath, [server], { env: { ...process.env, RULEBOOK_AGENT: "ada", RULEBOOK_DATA: data, RULEBOOK_JOURNAL: journal } });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const ask = async (id: number, method: string, params: object): Promise<{ result?: { content?: { text: string }[]; tools?: unknown[] } }> => {
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
    const { value } = await lines.next();
    return JSON.parse(String(value));
  };
  const hello = await ask(1, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } });
  assert.ok(hello.result);
  child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
  assert.equal((await ask(2, "tools/list", {})).result?.tools?.length, 2);
  const amended = await ask(3, "tools/call", { name: "change_rule", arguments: { change: "amend", rule_id: "quiet-hours", conditions: "after 23:00" } });
  assert.equal(amended.result?.content?.[0]?.text, "Amended quiet-hours v2: Everyone must not play loud music after 23:00, or else a fine of 20 credits.");
  const read = await ask(4, "tools/call", { name: "read_rulebook", arguments: {} });
  assert.match(read.result?.content?.[0]?.text ?? "", /Ward Code, kept by Ward Council\. 1 rules in force\.\n- quiet-hours v2/);
  child.stdin.end();
  await new Promise((done) => child.once("close", done));
  const [entry] = readFileSync(journal, "utf8").trim().split("\n").map((line) => JSON.parse(line));
  assert.deepEqual(entry.act, { act_id: "civic.j1-ada", action: "variable:set", variable: "law_quiet_hours", value: 2, actor: "ada", principal_id: "agent:ada" });
  rmSync(dir, { recursive: true });
});
