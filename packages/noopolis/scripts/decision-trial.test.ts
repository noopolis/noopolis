import { expect, it } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { decisionPanel, decisionWindows, describePeople, type DecisionPair } from "./decision-panel.ts";
import { digestOf, ratePanel, readPanel } from "./decision-rating.ts";
import { baselineCue, changeCue, decisionMeasures, decisionReader, localDecisions, minimumSpeech, trialOrder, type Reply } from "./decision-trial.ts";

const action = { name: "say", arguments: { text: "Sure." } };
const model = "local", digest = "a".repeat(64);
const schema = { anyOf: [{ type: "object", required: ["name", "arguments"], additionalProperties: false,
  properties: { name: { type: "string", enum: ["say"] }, arguments: { type: "object",
    required: ["text"], properties: { text: { type: "string" } }, additionalProperties: false } } }] };
const request = { model, messages: [{ role: "system", content: "PRIVATE" }, { role: "user", content: "Here.\n" + baselineCue }],
  seed: 25, temperature: 0.55, response_format: { json_schema: { name: "world_action", schema } } };
const result = (content: string, reason = "stop") => ({ model, choices: [{ finish_reason: reason, message: { content } }] });
const read = decisionReader(request);

it("changes only the final line and preserves genuine context, settings and order", () => {
  const expected = structuredClone(request);
  expected.messages[1]!.content = "Here.\nSomething else.";
  expect(changeCue(request, baselineCue, "Something else.")).toEqual(expected);
  expect(request.messages[1]?.content).toBe("Here.\n" + baselineCue);
  for (const cue of ["", "two\nlines", " trial "]) expect(() => changeCue(request, baselineCue, cue)).toThrow();
  expect(() => changeCue(request, "unmatched", "cue")).toThrow();
  expect(() => changeCue({ ...request, messages: [{ ...request.messages[1], role: "assistant" }] }, baselineCue, "cue")).toThrow();
  for (const slot of ["H", "T"] as const) {
    const order = ["BHT", "HTB", "TBH", "BTH", "THB", "HBT"].map(o => trialOrder(o, slot));
    expect(order.filter(([a]) => a === "baseline")).toHaveLength(3);
    expect(order.every(([a, b]) => a !== b)).toBe(true);
  }
  expect(() => trialOrder("HHB", "H")).toThrow();
});

it("rejects unusable responses without salvaging a substring or inventing a wait", () => {
  expect(read(result(JSON.stringify(action)))).toEqual({ status: "ok", choice: action });
  expect(read(result(JSON.stringify(action), "length"))).toEqual({ status: "unfinished" });
  for (const text of ["  ", JSON.stringify({ ...action, arguments: { text: " \t" } })])
    expect(read(result(text))).toEqual({ status: "empty" });
  for (const text of ["null", "pre " + JSON.stringify(action), JSON.stringify({ ...action, more: "bad" }),
    JSON.stringify({ ...action, name: "wait" }), JSON.stringify({ ...action, arguments: { text: "Hi", on: "phone" } })])
    expect(read(result(text))).toEqual({ status: "invalid" });
  expect(() => decisionReader({})).toThrow();
});

it("verifies the selected local model, blocks redirects, and never substitutes another endpoint", async () => {
  const calls: string[] = [];
  const sent: typeof fetch = async (url, init) => {
    expect(init?.redirect).toBe("error");
    calls.push(String(url));
    if (String(url).endsWith("/api/tags")) return Response.json({ models: [{ name: model, digest }] });
    expect(init?.headers).toEqual({ "content-type": "application/json" });
    expect(init?.body).toBe(JSON.stringify(request));
    return Response.json(result(JSON.stringify(action)));
  };
  const local = localDecisions(3456, model, digest, sent);
  await expect(local.submit(request, read)).rejects.toThrow();
  expect(calls).toEqual([]);
  await local.verify();
  await expect(local.submit({ ...request, model: "other" }, read)).rejects.toThrow();
  expect(await local.submit(request, read)).toEqual({ status: "ok", choice: action });
  expect(calls).toEqual(["http://127.0.0.1:3456/api/tags", "http://127.0.0.1:3456/v1/chat/completions"]);
  const wrong = localDecisions(3456, model, "f".repeat(64), sent);
  await expect(wrong.verify()).rejects.toThrow();
  await expect(wrong.submit(request, read)).rejects.toThrow();
  expect(() => localDecisions(0, model, digest, sent)).toThrow();
});

const command = { request: 3, agent: "a", index: 0, tick: 10, round: 1, action };
const yes = { status: "ok", choice: action } as const;
it("measures the earlier speaker's actual words and keeps private channels out", () => {
  const words = "Okay. Let's get the chair for Dad.";
  const prior = [{ speaker: "a", room: "hall", start: 0, text: words }];
  const say = { status: "ok", choice: { name: "say", arguments: { text: words } } } as const;
  expect(decisionMeasures(command, 1, prior, yes)).toMatchObject({ exact: true, short: true, repeat: false });
  expect(decisionMeasures(command, 1, prior, say)).toMatchObject({ exact: false, opening: true, future: true, repeat: true, identical: true });
  expect(decisionMeasures(command, 31, prior, say).repeat).toBe(false);
  expect(decisionMeasures(command, 1, prior, { status: "invalid" })).toMatchObject({ localSpeech: false, wait: false, physical: false });
  const phone: Reply = { status: "ok", choice: { name: "say", arguments: { text: words, on: "phone" } } };
  expect(decisionMeasures(command, 1, prior, phone)).toMatchObject({ localSpeech: false, future: false, words: 0 });
});

it("shows only verified words before the choice, with no future act or private memory", () => {
  const labels = describePeople({ society: { people: [{ id: "a", age: 28, role: "Writer", story: "PRIVATE" }] } });
  const events = [
    { kind: "say", agent: "b", tick: 1, text: "Upstairs?", line: "x", estimatedSpeechSec: 1, place: "home", room: "den" },
    { kind: "heard", tick: 3, agent: "a", line: "x", band: "clear", as: "b" },
    { kind: "say", agent: "b", tick: 6, line: "y", text: "UNSEEN" },
    { kind: "wake", tick: 10, agent: "a", place: "home", room: "den", heardLines: ["x"], text: "PRIVATE\nb said: “Upstairs?”" },
    // The world logs the spoken result before it logs the command itself.
    { kind: "say", tick: 10, agent: "a", text: "FUTURE", line: "answer", place: "home", room: "den" },
    { kind: "verb", tick: 10, agent: "a", verb: "say", params: { text: "FUTURE" }, ok: true, result: "FUTURE" },
    { kind: "say", tick: 11, agent: "a", text: "FUTURE" },
  ];
  const { context } = decisionWindows(events, 29, 1, labels)(command);
  expect(context).toContain("a, 28, Writer.");
  expect(context).toContain('received b (00:00:01) "Upstairs?"');
  expect(context).not.toMatch(/UNSEEN|PRIVATE|FUTURE/);
  const omitted = decisionWindows(events.map(e => e.kind === "wake" ? { ...e, text: "PRIVATE" } : e), 29, 1, labels)(command);
  expect(omitted.context).not.toContain("Upstairs?");
  const partial = decisionWindows(events.map(e => e.line === "x" && e.kind === "say" ? { ...e, text: "Upstairs for SECRET" }
    : e.kind === "heard" ? { ...e, band: "partial", as: "visitor", text: "Upstairs ... ..." }
    : e.kind === "wake" ? { ...e, text: "visitor (partly heard) said: “Upstairs ... ...”" } : e), 29, 1, labels)(command);
  expect(partial.context).toContain('received visitor (00:00:01, partial) "Upstairs ... ..."');
  expect(partial.context).not.toMatch(/SECRET|FUTURE/);
});

it("reverses every comparison in the same case order and validates both complete ballots", () => {
  const base: DecisionPair = { command: 1, group: "wait", context: "Here.", baseline: yes,
    alternative: { status: "ok", choice: { name: "wait", arguments: {} } } };
  const phone: Reply = { status: "ok", choice: { name: "say", arguments: { on: "phone", text: "PRIVATE" } } };
  const { key, first, second, ties, unusable, withheld } = decisionPanel([base, { ...base, command: 2, alternative: yes },
    { ...base, command: 3, baseline: { status: "invalid" } }, { ...base, command: 4, alternative: phone }], () => 0);
  expect([ties, unusable, withheld]).toEqual([[2], [3], [4]]);
  expect(first).toBe('#1 Here.\nA say {"text":"Sure."}\nB wait {}\n');
  expect(second).toBe('#1 Here.\nA wait {}\nB say {"text":"Sure."}\n');
  expect(JSON.stringify({ first, second, key })).not.toContain("PRIVATE");
  const data = { key, first: digestOf(first), second: digestOf(second) };
  expect(ratePanel(data, [first, second], "B", "A").agreed.alternative).toBe(1);
  expect(ratePanel(data, [first, second], "T", "T").agreed.tie).toBe(1);
  expect(ratePanel(data, [first, second], "A", "A").agreed.split).toBe(1);
  expect(() => ratePanel(data, [first, second], "B", "")).toThrow();
  expect(() => ratePanel(data, [second, first], "A", "B")).toThrow();
});

it("requires the original key and a completed trial before accepting ballots", async () => {
  const dir = await mkdtemp(join(tmpdir(), "decision-rating-"));
  const save = (name: string, s: string) => writeFile(join(dir, name), s);
  try {
    const key = [{ command: 1, group: "fresh", baselineFirst: true }];
    const mapping = JSON.stringify({ key, first: digestOf("X"), second: digestOf("Y") });
    await Promise.all([save("first.txt", "X"), save("second.txt", "Y"), save("key.json", mapping)]);
    await expect(readPanel(dir, "A", "B")).rejects.toThrow();
    await save("result.json", JSON.stringify({ summary: { panel: digestOf(mapping) } }));
    expect((await readPanel(dir, "A", "B")).agreed.baseline).toBe(1);
    await save("key.json", mapping.replace("true", "false"));
    await expect(readPanel(dir, "A", "B")).rejects.toThrow("completed trial");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

it("constrains only required free speech, without changing the actor, wait, history or other action arguments", () => {
  const say = schema.anyOf[0];
  if (!say) throw Error("Missing fixture.");
  const other = structuredClone(say);
  other.properties.name.enum = ["wait"];
  const input = { ...request, response_format: { json_schema: { name: "world_action", schema: { anyOf: [say, other, structuredClone(say)] } } } };
  const expected = structuredClone(input);
  for (const variant of expected.response_format.json_schema.schema.anyOf)
    if (variant.properties.name.enum[0] === "say") Object.assign(variant.properties.arguments.properties.text, { minLength: 1 });
  expect(minimumSpeech(input)).toEqual({ request: expected, fields: 2 });
  expect(say.properties.arguments.properties.text).toEqual({ type: "string" });
  const changed = minimumSpeech(request).request;
  expect(decisionReader(changed)(result(JSON.stringify(action))).status).toBe("ok");
  expect(decisionReader(changed)(result(JSON.stringify({ name: "say", arguments: { text: "" } }))).status).toBe("invalid");
  expect(decisionReader(changed)(result(JSON.stringify({ name: "say", arguments: { text: " " } }))).status).toBe("empty");
  expect(() => minimumSpeech(changed)).toThrow("free text");
  const noSpeech = { ...request, response_format: { json_schema: { name: "world_action", schema: { anyOf: [other] } } } };
  expect(minimumSpeech(noSpeech)).toEqual({ request: noSpeech, fields: 0 });
});
