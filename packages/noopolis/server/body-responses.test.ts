import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, vi } from "vitest";
import { main } from "../bin/noopolis.ts";
import { bodyResponses } from "./body-responses.ts";
import { auditBehavior } from "@noopolis/model";
import { readBehaviorRun } from "./headless-eval.ts";

test("count blank completions, free text and tools separately without saving the replies", () => {
  const counter = bodyResponses();
  const body = { purpose: "body", reply: "", calls: [] };
  counter.observe({ ...body, purpose: "deliberation" });
  counter.observe({ ...body, purpose: "talk", reply: "aside" });
  counter.observe({ ...body, reply: " \n\t" });
  counter.observe({ ...body, reply: "malformed or possibly closing text" });
  counter.observe({ ...body, calls: [{ name: "wait", arguments: {} }] });
  counter.observe({ ...body, reply: "thought", calls: [{ name: "say", arguments: { text: "okay" } }] });
  counter.observe({ ...body, calls: [{ name: "say", arguments: { text: " " } }, { name: "say" }] });
  counter.observe({ ...body, calls: [{ name: "say", arguments: { text: 12 } }] });
  counter.observe({ purpose: "body" });
  counter.observe({ purpose: "body", calls: [] });
  assert.deepEqual(counter.counts, { total: 8, tools: 4, emptySay: 2, blank: 1, textOnly: 1, unknown: 2 });
});

test("count blank and malformed responses both before any action and after a successful read", async t => {
  const dir = await mkdtemp(join(tmpdir(), "body-responses-"));
  t.onTestFinished(() => rm(dir, { recursive: true, force: true }));
  let sent = 0, choices = 0, afterRead = 0;
  const request = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    const data = JSON.parse(String(init?.body)) as { response_format?: object; temperature?: number; messages: { content: string }[] };
    if (!data.response_format) return Response.json({ choices: [{ message: { content: "private bystander" } }] });
    assert.equal(data.temperature, 0.85);
    sent++;
    const result = data.messages.at(-1)?.content.includes("You tried read");
    const content = result ? [null, "malformed choice"][afterRead++] : [null, "malformed choice",
      '{"name":"read","arguments":{}}', '{"name":"read","arguments":{}}'][choices++];
    return Response.json({ choices: [{ message: { content: content === undefined ? '{"name":"wait","arguments":{}}' : content } }] });
  });
  const stdout = vi.spyOn(process.stdout, "write").mockReturnValue(true);
  t.onTestFinished(() => { stdout.mockRestore(); request.mockRestore(); });
  const out = join(dir, "run");
  const code = await main(["run", "society/scene-covid-couple", "--out", out, "--endpoint", "https://example.invalid/v1",
    "--start-minute", "560", "--ticks", "50", "--sim-seconds-per-tick", "1", "--llm-agents", "all", "--seed", "responses-test",
    "--model", "mock", "--structured-actions", "--action-temperature", "0.85", "--deliberation", "s1"]);
  assert.equal(code, 0);
  assert.ok(sent > 6);
  assert.equal(afterRead, 2);
  const lines = stdout.mock.calls.map(([s]) => String(s)).join("");
  assert.ok(!lines.includes("private bystander") && !lines.includes("malformed choice"));
  assert.ok(lines.includes(`Body responses: ${sent} | Tools ${sent - 4} (empty say 0) | Text only 2 | Blank 2 | Unknown 0`), lines);
  const { trace, manifest, run } = await readBehaviorRun(out);
  assert.equal(run.structuredRounds?.extra, 0);
  assert.deepEqual(manifest.model, { source: "endpoint", model: "mock", actionFormat: "schema-v1", actionTemperature: 0.85 });
  assert.ok(trace.action.some(a => a.verb === "wait" && a.ok));
  const audit = auditBehavior(trace);
  assert.equal(trace.action.filter(a => a.verb === "read" && a.ok).length, 2);
  assert.deepEqual(audit.decisions.unresolved.map(d => d.outcome).sort(), ["empty", "no-action"]);
  assert.equal(sent - audit.decisions.total, 2);
  assert.ok(lines.includes(`Structured commands: requested ${sent - 4} (blank argument 0) | Recorded ${sent - 4} | Matched ${sent - 4} | No record 0`), lines);
}, 30000);

test("an empty tool argument can fail before the world while the next choice still succeeds", async t => {
  const dir = await mkdtemp(join(tmpdir(), "body-call-boundary-"));
  t.onTestFinished(() => rm(dir, { recursive: true, force: true }));
  let sent = 0;
  const request = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    const data = JSON.parse(String(init?.body)) as { response_format?: object };
    if (!data.response_format) return Response.json({ choices: [{ message: { content: "private" } }] });
    const content = ['{"name":"say","arguments":{"text":""}}', '{"name":"wait","arguments":{"for":"   "}}'][sent++]
      ?? '{"name":"wait","arguments":{}}';
    return Response.json({ choices: [{ message: { content } }] });
  });
  const stdout = vi.spyOn(process.stdout, "write").mockReturnValue(true);
  t.onTestFinished(() => { stdout.mockRestore(); request.mockRestore(); });
  const out = join(dir, "run");
  const code = await main(["run", "society/scene-covid-couple", "--out", out, "--endpoint", "https://example.invalid/v1",
    "--start-minute", "560", "--ticks", "50", "--sim-seconds-per-tick", "1", "--llm-agents", "all", "--seed", "responses-test",
    "--model", "mock", "--structured-actions", "--deliberation", "s1"]);
  assert.equal(code, 0);
  assert.ok(sent > 2);
  const lines = stdout.mock.calls.map(([s]) => String(s)).join("");
  assert.ok(!lines.includes("private"));
  const { trace, run } = await readBehaviorRun(out);
  assert.equal(run.structuredRounds?.extra, 2);
  const audit = auditBehavior(trace);
  const commands = trace.action.filter(a => a.outcomeSource === "explicit");
  assert.equal(commands.length, sent - 2);
  assert.ok(commands.every(a => a.verb === "wait" && a.ok));
  assert.equal(audit.decisions.unresolved.length, 0);
  assert.ok(lines.includes(`Body responses: ${sent} | Tools ${sent} (empty say 1)`));
  assert.ok(lines.includes(`Matched by round ${sent - 2} | Empty say without record 1`), lines);
  assert.ok(lines.includes(`Structured commands: requested ${sent} (blank argument 2) | Recorded ${sent - 2} | Matched ${sent - 2} | No record 2 | No request 0 | Unidentified 0`), lines);
}, 30000);

test("a same-tick retry can speak without turning the empty attempt into a second line", async t => {
  const dir = await mkdtemp(join(tmpdir(), "body-say-retry-"));
  t.onTestFinished(() => rm(dir, { recursive: true, force: true }));
  let sent = 0, corrected = false;
  const request = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    const data = JSON.parse(String(init?.body)) as { response_format?: object; messages: { content: string }[] };
    if (!data.response_format) return Response.json({ choices: [{ message: { content: "private" } }] });
    const retry = !corrected && data.messages.some(m => m.content.includes("You tried say"));
    const content = sent++ === 0 ? '{"name":"say","arguments":{"text":""}}'
      : retry ? '{"name":"say","arguments":{"text":"Good morning."}}' : '{"name":"wait","arguments":{}}';
    corrected ||= retry;
    return Response.json({ choices: [{ message: { content } }] });
  });
  const stdout = vi.spyOn(process.stdout, "write").mockReturnValue(true);
  t.onTestFinished(() => { stdout.mockRestore(); request.mockRestore(); });
  const out = join(dir, "run");
  const code = await main(["run", "society/scene-covid-couple", "--out", out, "--endpoint", "https://example.invalid/v1",
    "--start-minute", "560", "--ticks", "40", "--sim-seconds-per-tick", "1", "--llm-agents", "all", "--seed", "responses-test",
    "--model", "mock", "--structured-actions", "--deliberation", "s1"]);
  assert.equal(code, 0);
  assert.equal(corrected, true);
  const lines = stdout.mock.calls.map(([s]) => String(s)).join("");
  assert.ok(lines.includes("Empty say without record 1 | Next round succeeded: say 1, other 0"), lines);
  const { trace, run } = await readBehaviorRun(out);
  assert.equal(run.structuredRounds?.extra, 1);
  assert.deepEqual(trace.speech.filter(s => s.kind === "say").map(s => s.text), ["Good morning."]);
}, 30000);
