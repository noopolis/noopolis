import { expect, test } from "vitest";
import { PERSONAL_CHOICE_VERSION, RECORDED_RULES, structuredActionSeed } from "@noopolis/builder/society";
import { decisionSample } from "./decision-sample.ts";
import { checkRule, recordedRules, offlineEndpoint, recordedEndpoint, silentEndpoint } from "./recorded-endpoint.ts";

const a = { tick: 2, kind: "verb", agent: "anne", round: 1, verb: "say", params: { text: "Is it ready?" } };
const b = { ...a, agent: "ben", verb: "wait", params: {} };
const url = offlineEndpoint + "/chat/completions";

function request(agent: string, extra: Record<string, unknown> = {}) {
  const earlier = JSON.stringify({ name: "say", arguments: { text: "Something private" } });
  return { method: "POST", body: JSON.stringify({
    seed: structuredActionSeed("seed/" + agent, 1), model: "local", temperature: 0,
    messages: [{ role: "assistant", content: earlier }],
    response_format: { json_schema: { name: "world_action" } }, ...extra,
  }) };
}

test("requests from different people can arrive in reverse order on the same tick", async t => {
  const api = recordedEndpoint([a, b], "seed", "local", 0);
  t.onTestFinished(api.close);
  const result: string[] = [];
  const send = async (person: string) => {
    const res = await api.send(url, request(person));
    result.push(person);
    return res.text();
  };
  const [second, first] = await Promise.all([send("ben"), send("anne")]);
  expect(first).toContain("Is it ready?");
  expect(second).toContain("wait");
  expect(result).toEqual(["anne", "ben"]);
  expect(api.candidates().map(c => c.index)).toEqual([0, 1]);
  expect(api.verify()).toEqual({ commands: 2, priorLocalSpeech: 2, sameTick: 1 });
});

test("one missing or reused response invalidates the entire interval, even after delivery", async t => {
  const api = recordedEndpoint([a], "seed", "local", 0);
  t.onTestFinished(api.close);
  await api.send(url, request("anne"));
  await expect(api.send(url, request("anne"))).rejects.toThrow("Unmatched");
  expect(api.verify).toThrow("Unmatched");
  const missing = recordedEndpoint([a, b], "seed", "local", 0, 15);
  await expect(missing.send(url, request("ben"))).rejects.toThrow("command 1");
  expect(missing.verify).toThrow("command 1");
  expect(missing.candidates).toThrow("command 1");
  const partial = recordedEndpoint([a, b], "seed", "local", 0);
  await partial.send(url, request("anne"));
  expect(partial.verify).toThrow("missing decisions");
});

test("declines unrecorded reflections, wrong settings, malformed events and non-local endpoints", async () => {
  expect(() => recordedEndpoint([a, a], "seed", "local", 0)).toThrow("Ambiguous");
  expect(() => recordedEndpoint([{}], "seed", "local", 0)).toThrow("No structured");
  for (const bad of [{ params: null }, { round: undefined }, { tick: -1 }, { agent: "" }])
    expect(() => recordedEndpoint([{ ...a, ...bad }], "seed", "local", 0)).toThrow("explicit");
  for (const change of [{ response_format: null }, { temperature: 0.55 }, { model: "other" }, { seed: null }]) {
    const api = recordedEndpoint([a], "seed", "local", 0);
    await expect(api.send(url, request("anne", change))).rejects.toThrow("unrecorded");
  }
  const api = recordedEndpoint([a], "seed", "local", 0);
  await expect(api.send("https://example.invalid", request("anne"))).rejects.toThrow("offline");
});

test("sample one-based command numbers, preserving sparse groups and prioritizing different people", () => {
  const say = { kind: "say", tick: 1, agent: "a", text: "Where did you put the cup?", place: "home", line: "1" };
  const events = [say, { ...say, tick: 11, line: "2" }];
  const first = { index: 0, tick: 1, request: 12, agent: "a", verb: "say" };
  const candidates = [first, { ...first, index: 1, tick: 11, request: 4 },
    ...["a", "a", "a", "b"].map((agent, i) => ({ ...first, index: i + 2, tick: i + 20, request: i + 13, agent, verb: "wait" }))];
  const data = decisionSample(events, 1, 26, candidates.reverse());
  expect(data).toEqual({ requested: 18, selected: 4, people: 2, sample: [
    { group: "repeat", command: 2, order: "BHT" }, { group: "otherSpeech", command: 1, order: "HTB" },
    { group: "wait", command: 3, order: "TBH" }, { group: "wait", command: 6, order: "BTH" },
  ] });
  expect(decisionSample([...events, { ...say, tick: 11, line: "3" }], 1, 26, candidates).selected).toBe(3);
});

test("a continuing turn waits for a same-tick wake recorded before its effect", async t => {
  const api = recordedEndpoint([
    { tick: 1, kind: "wake", agent: "anne" },
    { tick: 2, kind: "wake", agent: "ben" }, { tick: 2, kind: "wake", agent: "charlie" },
    a, b, { ...b, agent: "charlie" },
  ], "seed", "local", 0);
  t.onTestFinished(api.close);
  const delivered: string[] = [];
  const ask = (id: string) => api.send(url, request(id)).then(() => { delivered.push(id); });
  const first = ask("anne"), last = ask("charlie");
  await new Promise<void>(resolve => setImmediate(resolve));
  const premature = [...delivered];
  await Promise.all([first, ask("ben"), last]);
  expect(premature).toEqual([]);
  expect(delivered).toEqual(["anne", "ben", "charlie"]);
  expect(api.verify().commands).toBe(3);
});

test("does not block a prior response on a later wake, an empty turn or another tick", async t => {
  const api = recordedEndpoint([
    { tick: 2, kind: "wake", agent: "ben" }, { tick: 2, kind: "decided", agent: "ben", outcome: "empty" },
    { tick: 2, kind: "wake", agent: "charlie" }, a,
    { tick: 2, kind: "wake", agent: "ben" }, b, { ...b, agent: "charlie", tick: 3 },
  ], "seed", "local", 0);
  t.onTestFinished(api.close);
  for (const person of ["anne", "ben", "charlie"]) await api.send(url, request(person));
  expect(api.verify().commands).toBe(3);
});

test("reports the actual missing first request when it blocks an earlier turn", async () => {
  const api = recordedEndpoint([{ tick: 2, kind: "wake", agent: "ben" }, a, b], "seed", "local", 0, 15);
  await expect(api.send(url, request("anne"))).rejects.toThrow("command 2");
  expect(api.verify).toThrow("command 2");
});

test("a local decision finishing after the last item settles before another person's reply", async t => {
  const api = recordedEndpoint([
    { tick: 1, kind: "wake", agent: "anne" },
    { ...a, tick: 1, verb: "hand", params: { item: "phone", to: "here" } },
    { tick: 2, kind: "wake", agent: "ben" },
    { tick: 2, kind: "decided", agent: "anne" }, b,
  ], "seed", "local", 0);
  t.onTestFinished(api.close);
  await api.send(url, request("anne"));
  // Finishing the previous turn takes a chain of local promises, with
  // no request on this tick. A provider response crosses an I/O boundary.
  const order: string[] = [];
  const ben = api.send(url, request("ben")).then(() => { order.push("ben moves"); });
  const finish = async () => {
    for (let step = 0; step < 12; step++) await Promise.resolve();
    order.push("anne finishes");
  };
  await Promise.all([ben, finish()]);
  expect(order).toEqual(["anne finishes", "ben moves"]);
  expect(api.verify().commands).toBe(2);
});

test("a text already being sent can finish before the next response, only in recorded order", async t => {
  const dispatch = { tick: 2, kind: "phone", agent: "ben", messageId: "sms-1", composed: true };
  const draft = { ...dispatch, kind: "phone-draft", tick: 1 };
  const wake = { tick: 2, kind: "wake", agent: "ben" };
  const sequence = async (events: Record<string, unknown>[]) => {
    const api = recordedEndpoint(events, "seed", "local", 0);
    t.onTestFinished(api.close);
    const order: string[] = [];
    const response = api.send(url, request("ben")).then(() => { order.push("walk"); });
    // A local write may take more than one event loop turn.
    const write = new Promise<void>(resolve => {
      setImmediate(() => setImmediate(() => { order.push("sent"); resolve(); }));
    });
    await Promise.all([response, write]);
    expect(api.verify().commands).toBe(1);
    return order;
  };
  expect(await sequence([draft, wake, dispatch, b])).toEqual(["sent", "walk"]);
  expect(await sequence([draft, wake, b, dispatch])).toEqual(["walk", "sent"]);
  expect(await sequence([draft, { ...dispatch, tick: 1 }, wake, b])).toEqual(["walk", "sent"]);
});

const choice = { tick: 2, kind: "personal-choice", agent: "anne", version: PERSONAL_CHOICE_VERSION, route: "local", verb: a.verb, params: a.params };
const words = (seed: number) => ({ method: "POST", body: JSON.stringify({ seed, model: "local", temperature: 0.3, messages: [],
  response_format: { json_schema: { name: "personal_words" } } }) });

test("a local choice asks for nothing, and another person's model command still replays in order", async t => {
  const api = recordedEndpoint([choice, a, b], "seed", "local", 0);
  t.onTestFinished(api.close);
  expect(await (await api.send(url, request("ben"))).text()).toContain("wait");
  expect(api.verify()).toMatchObject({ commands: 1, local: 1, words: 0 });
  const alone = recordedEndpoint([choice, a], "seed", "local", 0);
  expect(alone.verify()).toMatchObject({ commands: 0, local: 1 });
  await expect(alone.send(url, request("anne"))).rejects.toThrow("Unmatched");
});

test("gives back every wording in order, also a rejected one, and only to its own request", async t => {
  const spoken = { ...choice, route: "fallback", words: [{ seed: 71, reply: "We sell phones.", accepted: false }, { seed: 72, reply: "", accepted: false }] };
  const api = recordedEndpoint([spoken, a, b], "seed", "local", 0);
  t.onTestFinished(api.close);
  const text = async (init: RequestInit) => {
    const body = await (await api.send(url, init)).json() as { choices: [{ message: { content: string } }] };
    return body.choices[0].message.content;
  };
  // Words are asked before the act. They never wait for another person's turn.
  const late = text(request("ben"));
  const first = await api.send(url, words(71));
  expect(first.headers.get("x-noopolis-applied-tick")).toBe("2");
  expect(await first.text()).toContain("We sell phones.");
  expect(await text(words(72))).toBe("");
  expect(await late).toContain("wait");
  expect(api.verify()).toMatchObject({ commands: 1, local: 1, words: 2 });
  expect(api.choices().map(c => c.agent)).toEqual(["ben"]);
  const swapped = recordedEndpoint([spoken, a], "seed", "local", 0);
  await expect(swapped.send(url, request("anne", { seed: 71 }))).rejects.toThrow("Unmatched");
  const unused = recordedEndpoint([spoken, a], "seed", "local", 0);
  await unused.send(url, words(71));
  expect(unused.verify).toThrow("missing decisions");
});

test("keeps a model-made act a command, skips a dropped choice, and declines a tape that contradicts itself", () => {
  const open = (...events: Record<string, unknown>[]) => recordedEndpoint(events, "seed", "local", 0);
  const waiting = open({ ...choice, route: "legacy" }, a);
  expect(waiting.verify).toThrow("missing decisions");
  expect(open({ ...choice, applied: false, dropped: "moved" }, choice, a).verify()).toMatchObject({ local: 1 });
  for (const events of [[choice], [choice, b], [choice, { ...a, verb: "wait" }], [choice, { ...a, params: { text: "No." } }], [choice, { ...a, tick: 3 }],
    [choice, choice, a], [{ ...choice, words: [{ seed: 71 }] }, a], [{ ...choice, version: undefined }, a]])
    expect(() => open(...events)).toThrow("personal choice");
  expect(() => open({ ...choice, words: [{ seed: 71, reply: "a", accepted: false }, { seed: 71, reply: "b", accepted: true }] }, a)).toThrow("Ambiguous");
});

test("a recording without a provider accepts no request at all, and another rule is named", async () => {
  const api = silentEndpoint([choice, a]);
  expect(api.verify()).toMatchObject({ commands: 0, local: 1 });
  await expect(api.send(url, words(71))).rejects.toThrow("sent a request");
  expect(api.verify).toThrow("sent a request");
  checkRule([choice, a]);
  expect(() => checkRule([{ ...choice, version: "personal-v0" }, a])).toThrow("personal-v0");
  checkRule([{ ...choice, version: "personal-v0" }, a], null);
  for (const version of [undefined, null]) expect(() => checkRule([{ ...choice, route: "legacy" }, a], version)).toThrow("riding");
  checkRule([a, b]);
});

test("marks only the words that arrived after the last step", async () => {
  const dropped = (reason: string, seed: number) => ({ ...choice, applied: false, dropped: reason, words: [{ seed, reply: "Hi.", accepted: true }] });
  const api = recordedEndpoint([dropped("moved", 71), dropped("cutoff", 72), choice, a], "seed", "local", 0);
  const mark = async (seed: number) => (await api.send(url, words(seed))).headers.get("x-noopolis-dropped");
  expect(await mark(71)).toBeNull();
  expect(await mark(72)).toBe("1");
  expect(api.verify()).toMatchObject({ local: 1, words: 2 });
});

test("an open wording at a prefix boundary has no supplied line and still needs an exact key",async t=>{
  const prefix=()=>recordedEndpoint([], "seed","local",0,20000,undefined,[81]);
  const api=prefix();
  t.onTestFinished(api.close);
  const reply=await api.send(url,words(81));
  expect(reply.status).toBe(204);
  expect(reply.headers.get("x-noopolis-open")).toBe("1");
  expect(await reply.text()).toBe("");
  expect(api.verify()).toMatchObject({commands:0});
  await expect(api.send(url,words(81))).rejects.toThrow("Unmatched");
  const wrong=prefix();
  t.onTestFinished(wrong.close);
  await expect(wrong.send(url,words(82))).rejects.toThrow("Unmatched");
  expect(()=>prefix().verify()).toThrow("missing decisions");
});

test("replay recognizes only the supported prior rule families and checks the whole tape",()=>{
  for (const version of RECORDED_RULES) {
    const old={...choice,version:"personal-v"+version};
    expect(recordedRules([old])).toBe(version);
    expect(()=>checkRule([old,choice],old.version)).toThrow();
  }
  expect(recordedRules([choice])).toBeUndefined();
  expect(recordedRules([{kind:"task-change"}])).toBeUndefined();
  expect(recordedRules([{kind:"task_end"}])).toBe(7);
  const kettle=[{kind:"kettle-click"},{kind:"kettle-heard"}];
  expect(recordedRules(kettle)).toBe(9);
  expect(recordedRules([...kettle,{kind:"pan-left"}])).toBe(10);
  expect(recordedRules([...kettle,{kind:"kettle-heard",wake:false}])).toBeUndefined();
});
