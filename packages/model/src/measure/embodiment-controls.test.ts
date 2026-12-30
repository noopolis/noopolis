import { describe, expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, questionDelivery, type BodySpan } from "./index.ts";
import { interactionEvidence } from "./behavior-audit.ts";

const at = (tick: number, kind: string, fields: Record<string, unknown> = {}) =>
  ({ tick, kind, agent: "p", place: "flat", room: "kitchen", ...fields });
const body = (overrides: Partial<BodySpan> = {}): BodySpan =>
  ({ agent: "p", place: "flat", room: "kitchen", begin: 0, end: 12, activity: "", taskId: "", sleeping: false, ...overrides });
function record(events: ReturnType<typeof at>[], spans: BodySpan[], durationSec = 12) {
  const t = buildBehaviorTrace({ worldEvents: [at(0, "arrive"), ...events], simSecondsPerTick: 1, durationSec });
  t.body = { frames: durationSec, spans };
  return t;
}

describe("controls from observer review", () => {
  it("only treats a wake at or after line availability as a chance to include the full utterance", () => {
    const line = at(1, "say", { agent: "other", text: "Tea with milk?", to: "p", line: "1", estimatedSpeechSec: 2 });
    const heard = at(1, "heard", { line: "1", band: "clear" });
    const empty = at(2, "wake", { heardLines: [] });
    const cutoff = record([line, heard, empty], [], 3);
    expect(questionDelivery(cutoff)[0]).toMatchObject({ status: "no-later-wake", censored: true });
    const missed = record([line, heard, empty, at(3, "wake", { heardLines: [] })], []);
    expect(questionDelivery(missed)[0]?.status).toBe("omitted");
    const received = record([line, heard, empty, at(3, "wake", { heardLines: ["1"], text: "Other said: “Tea with milk?”" })], []);
    expect(questionDelivery(received)[0]).toMatchObject({ status: "presented", firstPrompt: true });
    const leaked = record([line, heard, at(2, "wake", { heardLines: ["1"], text: "Other said: “Tea with milk?”" })], []);
    expect(auditBehavior(leaked).embodiment.errors[0]?.summary).toMatch(/before modeled availability/);
  });

  it("checks both people on acceptance and distinguishes a deposit from a direct exchange", () => {
    const item = { item: "milk", transferId: "d1" };
    const offer = at(1, "hand", { ...item, to: "q" });
    const take = at(10, "take", { ...item, agent: "q", from: "p" });
    const q = body({ agent: "q" });
    const away = [body({ end: 3 }), body({ begin: 3, place: "shop" }), q];
    const arrive = at(3, "arrive", { place: "shop" });
    const audit = (events: ReturnType<typeof at>[], spans: BodySpan[]) => auditBehavior(record(events, spans)).embodiment;
    expect(audit([offer, take], [body(), q]).errors).toEqual([]);
    expect(audit([offer, arrive, take], away).errors).toMatchObject([{ agent: "p", summary: expect.stringMatching(/transfer.*shop/) }]);
    expect(audit([offer, take], [body(), { ...q, room: "bathroom" }]).errors[0]?.summary).toMatch(/across rooms/);
    expect(audit([offer, take, { ...arrive, tick: 10 }], [body({ end: 10 }), body({ begin: 10, place: "shop" }), q]).errors).toEqual([]);
    expect(audit([at(1, "leave-item", item), arrive, at(10, "take", { ...item, agent: "q" })], away).errors).toEqual([]);
  });

  it("allows speech across the studio but catches a handoff and work done across areas", () => {
    const room = "open room", zone = "kitchen";
    const p = body({ room, zone }), q = body({ room, zone: "bedroom", agent: "q" });
    const call = at(2, "say", { room, zone, text: "Hey", to: "q" });
    const offer = at(3, "hand", { room, item: "cup", to: "q" });
    const check = (...events: ReturnType<typeof at>[]) => auditBehavior(record(events, [p, q]));
    expect(check(call).embodiment.errors).toEqual([]);
    expect(check(offer).embodiment.errors[0]?.summary).toMatch(/across areas/);
    expect(check(at(2, "say", { room, text: "Hi", zone: "living room" })).embodiment.errors[0]?.summary).toMatch(/speech from/);
    const take = { room, itemId: "placed/flat/1", item: "pencils", spot: "fridge" };
    expect(check(at(2, "take", take)).embodiment.errors).toEqual([]);
    expect(check(at(2, "take", { ...take, agent: "q" })).embodiment.errors[0]?.summary).toMatch(/fridge.*bedroom/);
    expect(check(at(2, "take", { ...take, agent: "q" }), at(2, "spot", { agent: "q", spot: "bedroom" })).embodiment.errors).toEqual([]);
    const job = { room, zone: "bedroom", taskId: "job", action: "read", prop: "book", durationSec: 2 };
    expect(check(at(2, "used", job), at(4, "task_end", { ...job, status: "completed" })).activity.errors)
      .toMatchObject([{ issue: "body contradicts task" }]);
  });

  it("reports missing boundaries when frames show an unexplained task id", () => {
    const detail = { taskId: "task-a", prop: "stove", action: "cook", durationSec: 8 };
    const spans = [body({ end: 1 }), body({ begin: 1, end: 9, taskId: detail.taskId, activity: "cook stove" }), body({ begin: 9 })];
    const t = record([at(1, "used", detail), at(9, "task_end", { ...detail, status: "completed" })], spans);
    expect(interactionEvidence(t, auditBehavior(t))).not.toContain("task boundaries");
    t.tasks = [];
    expect(interactionEvidence(t, auditBehavior(t))).toContain("task boundaries");
    expect(auditBehavior(t).activity.orphanTaskIds).toEqual(["task-a"]);
  });

  it("distinguishes a fully observed jump from a walk, missing samples, and a one-tick trip", () => {
    const travel = (mid: BodySpan[], arrival = 11) => record([
      at(1, "go", { place: "shop" }), at(arrival, "arrive", { place: "shop" }),
    ], [body({ end: 1 }), ...mid, body({ begin: arrival, place: "shop" })]);
    const span = body({ begin: 1, end: 11 });
    const jump = travel([span]);
    expect(interactionEvidence(jump, auditBehavior(jump))).toContain("travel depiction");
    expect(auditBehavior(travel([{ ...span, activity: "walking", place: "" }])).embodiment.unseenTravel).toEqual([]);
    expect(auditBehavior(travel([{ ...span, begin: 2 }])).embodiment.unseenTravel).toEqual([]);
    expect(auditBehavior(travel([{ ...span, end: 2 }], 2)).embodiment.unseenTravel).toEqual([]);
  });
});

it("checks reach for groceries on home surfaces while keeping a shop counter distinct", () => {
  const put = at(3, "leave-item", { item: "lentils", spot: "table", transferId: "a" });
  const take = at(6, "take", { item: "lentils", spot: "table", transferId: "a", agent: "q" });
  const b = body({ agent: "q", room: "living room" });
  const wrong = auditBehavior(record([put, take], [body(), b]));
  expect(wrong.embodiment.errors).toMatchObject([{ agent: "q", summary: "transfer at table while body was in living room" }]);
  const late = at(6, "spot", { agent: "q", spot: "living room", room: "living room" });
  expect(auditBehavior(record([put, take, late], [body(), b])).embodiment.errors).toEqual([]);
  const shop = at(3, "leave-item", { item: "lentils", spot: "counter", place: "shop", room: "checkout" });
  const visit = record([at(1, "arrive", { place: "shop", room: "checkout" }), shop],
    [body({ end: 1 }), body({ begin: 1, place: "shop", room: "checkout" })]);
  expect(auditBehavior(visit).embodiment.errors).toEqual([]);
});

describe("hearing needs a body over the actual interval", () => {
  const line = at(1, "say", { agent: "p", line: "1", text: "The keys are in the blue tin.", estimatedSpeechSec: 6 });
  const begin = at(1, "listening", { agent: "q", line: "1" });
  const full = at(7, "heard", { agent: "q", line: "1", band: "clear", as: "Pat" });
  const interrupted = at(3, "heard", { agent: "q", line: "1", band: "partial", text: "The keys ...", interrupted: true });
  const sleeper = (agent: string, start: number, end = 10) => [
    body({ agent, end: start }), body({ agent, begin: start, end, sleeping: true }), body({ agent, begin: end }),
  ];
  it("rejects a complete receipt when the listener or speaker slept through part of it", () => {
    for (const agent of ["p", "q"]) {
      const other = body({ agent: agent === "q" ? "p" : "q" });
      const input = record([line, begin, at(2, "sleep", { agent }), at(6, "wake-up", { agent }), full], [other, ...sleeper(agent, 2, 6)]);
      expect(auditBehavior(input).embodiment.errors).toMatchObject([{ agent, t: 2, summary: expect.stringMatching(/asleep/) }]);
      expect(auditBehavior(record([line, begin, full], [other, ...sleeper(agent, 7)])).embodiment.errors).toEqual([]);
      expect(auditBehavior(record([line, begin, interrupted], [other, ...sleeper(agent, 3)])).embodiment.errors).toEqual([]);
    }
  });
  it("tracks a silent listener and cannot fill a missing body interval using another frame twice", () => {
    const q = body({ agent: "q" });
    for (const partial of [[], [{ ...q, end: 3 }, { ...q, begin: 2, end: 5 }, { ...q, begin: 6 }]]) {
      const t = record([line, begin, full], [body(), ...partial]);
      const audit = auditBehavior(t);
      expect(interactionEvidence(t, audit)).toContain("actor coverage");
      expect(audit.activity.cast).toBe(2);
    }
    const observed = record([line, begin, full], [body(), q]);
    expect(interactionEvidence(observed, auditBehavior(observed))).not.toContain("actor coverage");
  });
});

it("does not invent a missing actor when the household itself owns a pantry entry", () => {
  const trace = record([at(1, "pantry", { homeId: "flat", action: "pantry-consumed", agent: "", item: "bread", remaining: 2 })], [body()]);
  expect(trace.mind.some(e => e.agent === "flat")).toBe(true);
  expect(auditBehavior(trace).activity.incompleteActors).toEqual([]);
});

it("catches successful tools while sleeping, preserving rejected calls and the transition into sleep", () => {
  const verb = (verb: string, ok = true) => at(2, "verb", { verb, ok, result: ok ? "Done." : "You are asleep." });
  const sleeps = [body({ end: 2 }), body({ begin: 2, sleeping: true })];
  const fall = [verb("read"), at(2, "sleep"), at(2, "verb", {
    verb: "use", ok: true, params: { thing: "bed", action: "nap" }, result: "You lie down for a nap.",
  })];
  const check = (...events: ReturnType<typeof at>[]) => auditBehavior(record([...fall, ...events], sleeps)).embodiment.errors;
  expect(check(verb("go", false), verb("read", false), at(4, "phone", { text: "Auto-send", to: "q" }))).toEqual([]);
  for (const name of ["say", "take", "leave", "read", "go", "hand", "wait", "use"]) {
    expect(check(verb(name))).toMatchObject([{ agent: "p", t: 2, summary: expect.stringContaining(name + " while asleep") }]);
  }
});

it("reviews clear normal-volume words through a change of rooms, allowing shouts, prefixes, studios and end boundaries", () => {
  const review = (atTick: number, volume = "normal", band = "clear", separate = true) => {
    const input = record([
      at(1, "say", { volume, line: "1", estimatedSpeechSec: 6, text: "The milk was by the door" }),
      at(1, "listening", { agent: "q", line: "1" }),
      at(band === "partial" ? atTick : 7, "heard", { agent: "q", line: "1", band, ...(band === "partial" && { interrupted: true, text: "The ..." }) }),
    ], [body(), body({ agent: "q", end: atTick }), body({ agent: "q", begin: atTick, room: separate ? "bathroom" : "kitchen", zone: separate ? "bathroom" : "kitchen" })]);
    if (!separate) for (const b of input.body?.spans ?? []) b.room = "open room";
    return auditBehavior(input).embodiment.separatedHearing;
  };
  expect(review(1)).toMatchObject([{ agent: "q", t: 2 }]);
  expect(review(3)).toMatchObject([{ agent: "q", speaker: "p", t: 3, earlier: 1 }]);
  expect(review(3, "shout")).toEqual([]);
  expect(review(3, "normal", "partial")).toEqual([]);
  expect(review(3, "normal", "clear", false)).toEqual([]);
  expect(review(7)).toEqual([]);
});

it("requires continuous availability for a direct offer even if both people are there again by pickup", () => {
  const item = { item: "milk", transferId: "d1" };
  const offer = at(1, "hand", { ...item, to: "q" });
  const take = at(10, "take", { ...item, agent: "q", from: "p" });
  const continuous = [body(), body({ agent: "q" })];
  const check = (events: ReturnType<typeof at>[], spans = continuous) => auditBehavior(record(events, spans)).transfers.inconsistent.length;
  for (const agent of ["p", "q"]) {
    expect(check([offer, at(4, "sleep", { agent }), at(5, "wake-up", { agent }), take])).toBe(1);
    expect(check([offer, at(5, "go", { agent, to: "shop" }), take])).toBe(1);
    expect(check([at(1, "wake-up", { agent }), offer, take, at(10, "sleep", { agent })])).toBe(0);
    for (const interruption of [{ sleeping: true }, { place: "shop" }, { activity: "walking", place: "" }]) {
      const spans = [body({ agent, end: 3 }), body({ agent, begin: 3, end: 4, ...interruption }), body({ agent, begin: 4 }),
        body({ agent: agent === "p" ? "q" : "p" })];
      expect(check([offer, take], spans)).toBe(1);
      expect(check([at(1, "leave-item", item), at(10, "take", { ...item, agent: "q" })], spans)).toBe(0);
    }
  }
});

it("checks the order of sleeping and receiving a prompt or a first display", () => {
  const frames = [body({ end: 2 }), body({ begin: 2, sleeping: true })];
  const show = at(2, "phone-presented", { via: "prompt", from: "q", messageId: "I", text: "Here" });
  const prompt = at(2, "wake", { text: "Text message from Q: “Here”" }), sleep = at(2, "sleep");
  for (const row of [show, prompt]) {
    expect(auditBehavior(record([row, sleep], frames)).embodiment.errors).toEqual([]);
    expect(auditBehavior(record([sleep, row], frames)).embodiment.errors).toMatchObject([{ t: 2, summary: expect.stringMatching(/asleep/) }]);
  }
  const packet = at(3, "phone", { agent: "q", text: "Here", to: "p" });
  expect(auditBehavior(record([sleep, packet], frames)).embodiment.errors).toEqual([]);
  expect(auditBehavior(record([sleep, show, prompt], frames)).embodiment.errors).toHaveLength(1);
});

it("requires a body for observed readers and typists but not unseen message destinations", () => {
  const draft = at(2, "phone-draft", { agent: "q", to: "unseen", messageId: "out", durationSec: 5 });
  const display = at(4, "phone-presented", { agent: "r", from: "elsewhere", messageId: "in", via: "read" });
  expect(auditBehavior(record([draft, display], [body()])).activity.incompleteActors)
    .toEqual(expect.arrayContaining([{ agent: "q", frames: 0 }, { agent: "r", frames: 0 }]));
  expect(auditBehavior(record([draft, display], [body(), body({ agent: "q" }), body({ agent: "r" })])).activity.incompleteActors).toEqual([]);
});

it("checks ongoing composition against sleep without extending it through transport latency", () => {
  const draft = at(2, "phone-draft", { messageId: "m", to: "q", characters: 15, typingWpm: 36, durationSec: 5 });
  const send = at(9, "phone", { messageId: "m", to: "q", text: "x".repeat(15), composed: true });
  for (const t of [2, 4, 6, 7, 8]) {
    const frames = [body({ end: t }), body({ begin: t, end: t + 1, sleeping: true }), body({ begin: t + 1 })];
    const part = [draft, at(t, "sleep"), at(t + 1, "wake-up")];
    const audit = auditBehavior(record([...part, send], frames));
    expect(audit.embodiment.errors).toHaveLength(t < 7 ? 1 : 0);
    if (t < 7) expect(audit.embodiment.errors[0]).toMatchObject({ t, summary: "asleep during typing of m" });
    expect(auditBehavior(record([...part, at(t + 1, "phone-cancel", { messageId: "m" })], frames)).embodiment.errors).toEqual([]);
  }
});
