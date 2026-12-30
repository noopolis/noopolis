import { describe, expect, it } from "vitest";
import {
  addressedDelivery, auditBehavior, bodyRecorder, buildBehaviorTrace, evaluateBehaviorPack, parseBehaviorPack, renderScreenplay,
} from "./index.ts";

const at = (tick: number, kind: string, fields: Record<string, unknown> = {}) =>
  ({ tick, kind, agent: "a", place: "home", room: "kitchen", ...fields });
const seen = (worldEvents: Record<string, unknown>[], durationSec = 20, body = views(() => ({}), durationSec)) =>
  buildBehaviorTrace({ worldEvents, durationSec, simSecondsPerTick: 1, body });
const views = (change: (tick: number, id: string) => Record<string, unknown>, ticks = 20) => {
  const log = bodyRecorder();
  for (let tick = 0; tick < ticks; tick++) {
    log.ingest({ tick, agents: ["a", "b"].map(id => ({ id, place: "home", room: "kitchen", ...change(tick, id) })) });
  }
  return log.record;
};
const spot = at(0, "spot", { spot: "kitchen" });
const say = at(1, "say", { to: "b", text: "The milk is yours.", line: "1" });
const heard = at(1, "heard", { agent: "b", band: "clear", line: "1" });
const wake = at(3, "wake", { agent: "b", heardLines: ["1"], text: "A said: “The milk is yours.”" });
const policy = parseBehaviorPack(`schema: noopolis.behavior-eval.v1
id: observations
name: Observer
requireInteraction: true
rules:
  - { id: integrity, name: tasks, kind: distribution, stream: action, category: action, metric: task-integrity, gate: true }
  - { id: awake, name: awake, kind: distribution, stream: action, category: action, metric: turn-integrity, gate: true }
  - { id: placement, name: placement, kind: distribution, stream: action, category: action, metric: body-consistency, gate: true }
  - { id: heard, name: heard, kind: distribution, stream: action, category: action, metric: addressed-delivery, gate: true }
`);

describe("a judge can check the events against the bodies", () => {
  const go = at(2, "go", { place: "shop" }), arrive = at(15, "arrive", { place: "shop" });
  it("shows a frozen body even when the ledger says the person arrived", () => {
    const t = seen([spot, go, arrive]);
    const r = evaluateBehaviorPack(policy, t);
    expect(r.failedGates).toContain("placement");
    expect(auditBehavior(t).embodiment.errors).toMatchObject([{ agent: "a", clock: "00:00:15", place: "shop" }]);
    const script = renderScreenplay(t, { observableOnly: true });
    expect(script).toContain("00:00:15 [shop] *a arrives*");
    expect(script).toContain("00:00:15 [home/kitchen] *a still seen");
  });
  it("distinguishes a stationary walking animation from measured progress and from absent telemetry", () => {
    for (const mode of ["frozen", "moving", "unknown"]) {
      const body = views((tick, id) => id !== "a" || tick < 2 ? {} : { place: "", room: "", activity: "walking",
        ...(mode === "unknown" ? {} : { progress: mode === "frozen" ? 0.12 : tick / 20 }) });
      const t = seen([spot, go], 20, body);
      const trip = auditBehavior(t).embodiment.trips[0];
      expect(trip).toMatchObject({ status: "censored", walkingSec: 18, measuredSec: mode === "unknown" ? 0 : 17,
        longestStaticSec: mode === "frozen" ? 17 : 0, advancingSec: mode === "moving" ? 17 : 0 });
      expect(evaluateBehaviorPack(policy, t).missingEvidence.includes("travel progress")).toBe(mode === "frozen");
      expect(renderScreenplay(t, { observableOnly: true })).toContain("last frame, walking");
    }
  });
  it("allows speaking before a move in the same tick and detects wrong-room, sleeping and absent listeners", () => {
    const moved = views((tick, id) => id === "a" && tick >= 1 ? { room: "hall" } : {});
    const step = at(1, "spot", { room: "hall", spot: "hall" });
    expect(auditBehavior(seen([spot, say, heard, step], 20, moved)).embodiment.errors).toEqual([]);
    expect(auditBehavior(seen([spot, step, say, heard], 20, moved)).embodiment.errors).toHaveLength(1);
    for (const change of [{ sleeping: true }, { place: "elsewhere" }]) {
      const body = views((_, id) => id === "b" ? change : {});
      expect(auditBehavior(seen([spot, say, heard], 20, body)).embodiment.errors).toMatchObject([{ agent: "b" }]);
    }
  });
  it("requires the full modeled line to be available and catches self-overlap", () => {
    const long = { ...say, estimatedSpeechSec: 5 };
    const t = seen([spot, long, heard, wake, { ...say, line: "2", tick: 5 }]);
    expect(auditBehavior(t).embodiment.errors).toHaveLength(2);
    expect(auditBehavior(seen([spot, long, heard, { ...wake, tick: 6 }, { ...say, line: "2", tick: 6 }])).embodiment.errors).toEqual([]);
  });
});

describe("hearing, action, reply and censorship are different observations", () => {
  it("flags a heard statement discarded before the next wake and gives only an actual cutoff the benefit of doubt", () => {
    const omitted = seen([spot, say, heard, { ...wake, heardLines: [] }]);
    expect(evaluateBehaviorPack(policy, omitted).failedGates).toContain("heard");
    expect(auditBehavior(omitted).questions).toEqual({});
    expect(addressedDelivery(seen([spot, say, heard], 2))[0]).toMatchObject({ status: "no-later-wake", censored: true });
    expect(evaluateBehaviorPack(policy, seen([spot, say, heard], 900)).missingEvidence).toContain("listener attention after address");
  });
  it("tracks replies across sections and excludes unrelated later speech from prompt linkage", () => {
    const answer = at(3, "say", { line: "2", agent: "b", to: "a", text: "Great.", room: "counter" });
    const back = at(3, "heard", { line: "2", band: "partial", text: "Great." });
    const end = at(3, "decided", { agent: "b", outcome: "acted" });
    const t = seen([spot, say, heard, wake, answer, back, end]);
    expect(addressedDelivery(t)[0]).toMatchObject({ status: "presented", nextAddressBackSec: 2, heardBack: "partial", sameLocation: false });
    const extra = seen([spot, say, heard, wake, end, { ...answer, room: "kitchen", tick: 12 }]);
    expect(auditBehavior(extra).conversation.promptLinkedOnsetSec.samples).toBe(0);
    expect(addressedDelivery(extra)[0]?.speechDuringTurnSec).toBeNull();
  });
  it("does not accept an embellished decision outcome, or equate repeated waiting with action", () => {
    const action = at(3, "verb", { agent: "b", verb: "wait", ok: true });
    const end = at(3, "decided", { agent: "b", outcome: "wait" });
    for (const verbs of [[], [action], [{ ...action, verb: "use", ok: false }]]) {
      const t = seen([spot, say, heard, wake, ...verbs, { ...end, outcome: "acted" }]);
      expect(auditBehavior(t).decisions.unresolved).toMatchObject([{ outcome: "inconsistent" }]);
      expect(evaluateBehaviorPack(policy, t).failedGates).toContain("awake");
    }
    const wait = seen([spot, say, heard, wake, action, end, { ...wake, tick: 4 }, { ...action, tick: 4 }, { ...end, tick: 4 }]);
    expect(auditBehavior(wait).activity.longestUnobserved.find(g => g.agent === "b")?.intentionalWaits).toBe(2);
    expect(evaluateBehaviorPack(policy, wait).failedGates).toEqual([]);
  });
});

it("shows high loads and repeated open offers as review leads without failing legitimate overlap or retries", () => {
  const reply = at(2, "say", { agent: "b", to: "a", line: "2", text: "Right" });
  const offer = at(4, "hand", { to: "b", item: "flour", transferId: "first" });
  const renew = { ...offer, transferId: "second", tick: 8 };
  const take = at(9, "take", { from: "a", agent: "b", item: "flour", transferId: "second" });
  const a = auditBehavior(seen([spot, { ...say, text: "The milk really is yours." }, heard, reply, offer, renew, take]));
  expect(a.conversation.reciprocal).toMatchObject({ samples: 1, wouldExceed240: [{ requiredWpm: 300 }] });
  expect(a.transfers.repeatedOffers).toMatchObject([{ firstClock: "00:00:04", renewalSec: 4, status: "received" }]);
  expect(a.transfers.inconsistent).toEqual([]);
  const t = seen([offer, { ...take, tick: 6, transferId: "first" }, renew, take]);
  expect(auditBehavior(t).transfers.repeatedOffers).toEqual([]);
});

describe("task timing and social attention", () => {
  const task = { taskId: "a-1", action: "eat", prop: "table", durationSec: 59 };
  const start = at(1, "used", task);
  const ended = (status = "completed") => at(60, "task_end", { ...task, status });
  const joined = (leave = 70) => views((tick, id) => id === "b" && (tick < 10 || tick >= leave)
    ? { room: "hall" } : id === "a" && tick >= 1 && tick < 60 ? { taskId: task.taskId } : {}, 70);
  const reply = (tick: number) => [{ ...say, tick }, { ...heard, tick }];
  const cue = [at(12, "say", { agent: "b", line: "2", text: "Morning." }),
    at(12, "heard", { agent: "a", band: "clear", line: "2" })];
  const during = (events: Record<string, unknown>[], body = joined()) =>
    auditBehavior(seen([spot, start, ...events], 70, body)).conversation.duringTasks;

  it("tracks later questions after a greeting, grouping several cues that share one prompt and one utterance", () => {
    const ask = (tick: number, text: string) => [at(tick, "say", { agent: "b", line: String(tick), to: "a", text }),
      at(tick, "heard", { agent: "a", band: "clear", line: String(tick), text })];
    const result = during([...cue, ...reply(13), ...ask(15, "Where are the keys?"), ...ask(16, "The blue ones?"),
      at(18, "wake", { heardLines: ["15", "16"], text: "B said: “Where are the keys?” | B said: “The blue ones?”" }),
      ended(), { ...say, tick: 60, line: "answer" }, { ...heard, tick: 60, line: "answer" }]);
    expect(result.events.map(r => r.afterSec)).toEqual([3, 1, 45, 44]);
    expect(result.delayedAtCompletion).toMatchObject([{ line: "15", promptDuringTask: "00:00:18" }, { line: "16" }]);
    expect(result.groups.atCompletion).toEqual({ cues: 2, distinctPrompts: 1, distinctUtterances: 1 });
  });

  it("keeps a visitor and their audible greeting distinct while finding speech tied to completion", () => {
    expect(during([...cue, ended(), ...reply(60)]).delayedAtCompletion).toMatchObject([
      { kind: "arrival", afterSec: 50, offsetSec: 0 }, { kind: "audible", afterSec: 48, offsetSec: 0 },
    ]);
    expect(during([...cue, ...reply(25), ended(), ...reply(60)]).delayedAtCompletion).toEqual([]);
    expect(during([...cue, ...reply(50), ended()]).delayed).toBe(2);
    expect(during([...cue, ended(), ...reply(62)]).delayedAtCompletion).toEqual([]);
  });

  it("respects silence, interruption, the recording boundary, and people already present or gone", () => {
    expect(during([ended()]).events).toMatchObject([{ kind: "arrival", afterSec: null, atCompletion: false }]);
    expect(during([ended("interrupted"), ...reply(60)]).delayedAtCompletion).toEqual([]);
    expect(during([...reply(60)]).events[0]).toMatchObject({ terminal: "censored", atCompletion: false });
    expect(during([ended(), ...reply(60)], views(() => ({}), 70)).events).toEqual([]);
    expect(during([ended(), ...reply(60)], joined(58)).events[0]?.afterSec).toBeNull();
    expect(during([...reply(12), ...cue, ended()]).events[1]?.afterSec).toBeNull();
    expect(during([...cue, ...reply(12), ended()]).events[1]?.afterSec).toBe(0);
  });
});

describe("follow-up on an observable change", () => {
  it("distinguishes a new request from an arrival at the superseded destination", () => {
    const outbound = at(3, "go", { place: "neighbor" }), redirect = at(5, "go", { place: "shop" });
    const trip = (place: string) => seen([spot, outbound, redirect, at(15, "arrive", { place })], 20,
      views((tick, id) => id === "b" || tick < 3 ? {} : tick < 15
        ? { place: "", room: "", activity: "walking", progress: tick / 20 } : { place }));
    const okay = auditBehavior(trip("shop")).embodiment;
    expect(okay.errors).toEqual([]);
    expect(okay.trips.map(t => t.status)).toEqual(["rerouted", "arrived"]);
    const wrong = trip("neighbor");
    expect(auditBehavior(wrong).embodiment.trips[1]).toMatchObject({
      destination: "shop", status: "unexpected-arrival", arrivedAt: "neighbor",
    });
    expect(evaluateBehaviorPack(policy, wrong).failedGates).toContain("placement");
    expect(auditBehavior(seen([spot, outbound, redirect])).embodiment.trips.at(-1)?.status).toBe("censored");
  });

  it("uses the room for speech and the spot for physical location", () => {
    const events = [at(0, "spot", { spot: "dining table" }), at(1, "say", { room: undefined, text: "Tea?" })];
    const t = seen(events);
    expect(t.speech[0]).toMatchObject({ room: "kitchen", spot: "dining table" });
    expect(auditBehavior(t).embodiment.errors).toEqual([]);
  });

  it("groups failed pickups across agents until an offer, success, change of place or a long break", () => {
    const failure = (tick: number, fields: Record<string, unknown> = {}) =>
      at(tick, "verb", { verb: "take", ok: false, params: { item: "the box" }, result: "Unavailable", ...fields });
    const row = (tick: number) => failure(tick, { params: { item: "BOX" }, agent: "b", room: "hall" });
    const check = (...events: Record<string, unknown>[]) => auditBehavior(seen([spot, ...events])).review.pickupRetries;
    expect(check(failure(1), row(4))).toMatchObject([{ attempts: 2, people: ["a", "b"], durationSec: 3 }]);
    expect(check(failure(1), at(4, "hand", { to: "b", item: "box" }), row(4))).toEqual([]);
    expect(check(failure(1), row(4), at(4, "hand", { to: "b", item: "box" }))).toHaveLength(1);
    expect(check(failure(1), failure(3, { ok: true }), row(4))).toEqual([]);
    expect(check(failure(1), failure(4, { place: "shop" }))).toEqual([]);
    expect(check(failure(1), row(302))).toEqual([]);
    const leak = at(1, "say", { text: "I can't grab it. There's no button." });
    const cues = (...events: Record<string, unknown>[]) => auditBehavior(seen([spot, ...events])).review.interfaceSpeech;
    expect(cues(failure(1), leak)).toHaveLength(1);
    expect(cues(leak, failure(1))).toEqual([]);
    expect(cues(failure(1, { agent: "b" }), leak)).toEqual([]);
    expect(cues(failure(1), { ...leak, tick: 18 })).toEqual([]);
  });

  it("only marks a question about a recently encountered person after direct, clear speech", () => {
    const contact = { ...say, to: "lucia" }, receipt = { ...heard, agent: "lucia" };
    const ask = at(12, "say", { text: "Is Lucía in?", to: "b" });
    const check = (...events: Record<string, unknown>[]) => auditBehavior(seen([spot, ...events])).review.whereabouts;
    expect(check(contact, receipt, ask)).toMatchObject([{ other: "lucia", afterSec: 11 }]);
    expect(check(contact, { ...receipt, band: "gist" }, ask)).toEqual([]);
    expect(check({ ...contact, kind: "phone" }, receipt, ask)).toEqual([]);
    expect(check(contact, receipt, { ...ask, tick: 62 })).toEqual([]);
    expect(check(contact, receipt, { ...ask, text: "Is Lucía hungry?" })).toEqual([]);
  });
});

it("checks paid baskets against distinct ledger entries and distinguishes ordinary refusals from cash blocked by banking", () => {
  const pay = (ok: boolean, result: string, method = "in cash") => at(1, "verb", { verb: "use", ok, result,
    params: { thing: "checkout till", action: "pay basket " + method } });
  const debit = at(1, "bank", { action: "pay basket by debit card", sum: 32 });
  const success = pay(true, "Paid", "by debit card");
  const account = "You have no bank account here.";
  const check = (...events: Record<string, unknown>[]) =>
    auditBehavior(seen([at(0, "opening", { accounts: {} }), ...events])).checkout;
  expect(check(debit, success)).toMatchObject({ openingAccounts: 0, errors: [], attempts: [{ amount: 32 }] });
  expect(check(pay(false, account, "by debit card"), pay(false, "You hold only cash 1."))).toMatchObject({ errors: [] });
  expect(check(pay(false, account)).errors).toHaveLength(1);
  expect(check(debit, success, success).errors).toHaveLength(1);
  expect(check(success, debit).errors).toHaveLength(1);
  expect(check({ ...debit, agent: "b" }, success).errors).toHaveLength(1);
});

it("surfaces a follow-up after contact and preserves a partially heard response to a repeated question", () => {
  const speech = (tick: number, who: string, to: string, text: string, band: string) => [
    at(tick, "say", { agent: who, to, line: String(tick), text }),
    at(tick, "heard", { agent: to, band, line: String(tick), called: true, text }),
  ];
  const { review } = auditBehavior(seen([
    ...speech(1, "a", "b", "Any deliveries?", "clear"),
    ...speech(3, "b", "a", "No deliveries today.", "partial"),
    ...speech(7, "a", "b", "Did we get any deliveries?", "clear"),
    at(9, "phone", { to: "b", text: "Was wondering how you're doing." }),
    at(12, "phone", { to: "c", text: "Will you be in?" }),
  ]));
  expect(review.recurringQuestions).toMatchObject([{ shared: ["deliveries"], replyHeard: "partial" }]);
  expect(review.textsAfterContact).toMatchObject([{ to: "b", afterSec: 2, contact: { clock: "00:00:07" } }]);
});

it("distinguishes an interrupted preparation from doing the same preparation twice", () => {
  const finish = (tick: number, status: string) => at(tick, "task_end", { taskId: "task-" + tick, status, action: "make coffee", prop: "kettle" });
  const { review } = auditBehavior(seen([finish(1, "completed"), finish(3, "interrupted"),
    at(5, "bank", { action: "pay basket in cash", goods: [{ label: "coffee", count: 1 }] }), finish(12, "completed")]));
  expect(review.repeatedPreparation).toMatchObject([{ agent: "a", afterSec: 11, interveningPurchaseOrReceipt: true }]);
});

it("catches a stop near the end of a trip while allowing short yields, queues, steps aside and missing observations", () => {
  const run = (options: { gap?: boolean; aside?: boolean; resume?: boolean; navigation?: string; cutoff?: number } = {}) => {
    const end = options.cutoff ?? 155;
    const log = bodyRecorder();
    for (let tick = 0; tick < end; tick++) {
      if (options.gap && tick === 85) continue;
      log.ingest({ tick, agents: [{ id: "a", activity: "walking", progress: tick < 30 ? tick / 30 : options.resume && tick > 151 ? 1 : .99,
        navigation: tick < 30 ? "" : options.navigation ?? "crowded", at: [0, 0, options.aside ? tick : 0] }] });
    }
    const t = seen([spot, at(2, "go", { place: "shop" })], end, log.record), audit = auditBehavior(t);
    return { audit, incomplete: evaluateBehaviorPack(policy, t).missingEvidence.includes("progress after prolonged stop"),
      script: renderScreenplay(t, { observableOnly: true }) };
  };
  const blocked = run();
  expect(blocked.incomplete).toBe(true);
  expect(blocked.audit.embodiment.noProgress).toHaveLength(0);
  expect(blocked.audit.embodiment.stalls).toMatchObject([{ hold: { seconds: 124, reason: "crowded" }, unresolved: true }]);
  expect(blocked.script).toContain("no measured movement (crowded)");
  for (const options of [{ gap: true }, { aside: true }, { navigation: "waiting" }, { navigation: "full" }, { cutoff: 150 }]) {
    expect(run(options).audit.embodiment.stalls).toHaveLength(0);
  }
  expect(run({ resume: true }).incomplete).toBe(false);
  expect(run({ resume: true }).audit.embodiment.stalls).toMatchObject([{ unresolved: false }]);
});

it("separates an initial pickup from an interpersonal receipt and catches duplicate initial stock", () => {
  const take = (tick: number) => at(tick, "take", { openingItem: "entry/home/1", item: "bag", count: 1 });
  const { transfers } = auditBehavior(seen([spot, take(1), take(2)]));
  expect(transfers.records).toEqual([]);
  expect(transfers.unmatched).toEqual([]);
  expect(transfers.openingPickups).toHaveLength(1);
  expect(transfers.inconsistent).toMatchObject([{ item: "bag", t: 2 }]);
});

it("counts errors before or after the recorded wake, and never counts two choices for one prompt as healthy", () => {
  const errored = at(4, "decided", { beat: 8, outcome: "error" });
  for (const events of [[spot, errored], [spot, at(3, "wake", { beat: 8 }), errored]]) {
    const t = seen(events);
    expect(evaluateBehaviorPack(policy, t).failedGates).toContain("awake");
    expect(auditBehavior(t).decisions).toMatchObject({ total: 1, outcomes: { error: 1 }, unresolved: [{ outcome: "error" }] });
  }
  const done = at(4, "decided", { outcome: "wait" });
  const duplicate = seen([spot, at(3, "wake"), at(3, "verb", { verb: "wait", ok: true }), done, done]);
  expect(auditBehavior(duplicate).decisions.outcomes).toEqual({ wait: 1, inconsistent: 1 });
  expect(evaluateBehaviorPack(policy, duplicate).failedGates).toContain("awake");
});

it("distinguishes catching a voice from hearing words and from missing the recipient", () => {
  const t = seen([spot, say, { ...heard, band: "gist" }, { ...say, line: "2" }, { ...say, line: "3" },
    { ...heard, agent: "r", line: "3", band: "partial", text: "The milk ..." }, { ...say, line: "4" }, { ...heard, line: "4" },
    at(2, "say", { text: "Legacy line" })]);
  const c = auditBehavior(t).conversation;
  expect(c.normalHearing).toEqual({ clear: 1, partialOnly: 1, voiceOnly: 1, unheard: 1, unknown: 1 });
  expect(c.noWords).toMatchObject([{ band: "voiceOnly", faint: 1 }, { band: "unheard", faint: 0 }]);
  expect(c.unintelligible).toHaveLength(3);
});

it("checks identified stock changes by item and actor, leaving older household totals unattributed", () => {
  const task = { action: "unpack groceries", prop: "table", durationSec: 2, taskId: "unpack-1" };
  const start = at(1, "used", task), finish = at(3, "task_end", { ...task, status: "completed" });
  const count = at(3, "pantry", { action: "pantry-restocked", homeId: "home", added: 2, item: "flour" });
  const added = { ...count, sourceLabel: "fine flour", taskId: task.taskId };
  const goods = at(3, "unpacked", { taskId: task.taskId, tracksStock: true, goods: [{ label: "fine flour", count: 2 }] });
  const storage = (...changes: Record<string, unknown>[]) => auditBehavior(seen([spot, start, finish, ...changes])).storage;
  const body = views((tick, id) => id === "a" && tick >= 1 && tick < 3 ? { taskId: task.taskId, activity: "unpack groceries table" } : {});
  const gate = (...events: Record<string, unknown>[]) =>
    evaluateBehaviorPack(policy, seen([spot, start, finish, ...events], 20, body)).failedGates;
  const modern = { ...finish, expectsUnpack: true };
  const modernRun = (...events: Record<string, unknown>[]) => seen([spot, start, modern, ...events], 20, body);
  expect(evaluateBehaviorPack(policy, modernRun()).failedGates).toContain("integrity");
  expect(evaluateBehaviorPack(policy, modernRun(added, goods)).failedGates).not.toContain("integrity");
  expect(gate(added, goods)).not.toContain("integrity");
  expect(gate(goods)).toContain("integrity");
  expect(gate(added)).toContain("integrity");
  expect(gate({ ...added, sourceLabel: "milk" }, goods)).toContain("integrity");
  expect(storage(added, goods)).toMatchObject({ required: 1, verified: 1, errors: [] });
  for (const bad of [{ item: "bread" }, { sourceLabel: "bread" }, { agent: "b" }, { added: 1 }, { homeId: "other" }, { tick: 4 }, { taskId: "other" }]) {
    expect(storage({ ...added, ...bad }, goods).errors.length).toBeGreaterThan(0);
  }
  expect(storage(added).errors).toHaveLength(1);
  expect(storage(goods).errors).toHaveLength(1);
  expect(storage(added, added, goods).errors).toHaveLength(1);
  expect(storage({ ...goods, tracksStock: false })).toMatchObject({ required: 0, verified: 0, errors: [] });
  const old = seen([spot, start, finish, { ...count, text: "unrelated private content" }]);
  expect(renderScreenplay(old, { observableOnly: true })).toContain("household stock increases by 2 × flour (actor unverified)");
  expect(renderScreenplay(old, { observableOnly: true })).not.toContain("unrelated private");
  expect(renderScreenplay(old, { observableOnly: true, places: ["street"] })).not.toContain("household stock");
  expect(storage(count)).toMatchObject({ rows: [{ status: "household-only", pantryUnits: 2, unpackedUnits: 0 }], verified: 0, errors: [] });
  expect(storage()).toMatchObject({ rows: [{ status: "unverified" }], errors: [] });
  const cut = seen([spot, start, at(3, "task_end", { ...task, status: "interrupted" }), added]);
  expect(auditBehavior(cut).storage.errors[0]?.summary).toContain("without a completed unpack");
});

it("requires prompt delivery for additional calls without counting an explicit recipient twice", () => {
  const both = { ...say, text: "B, C, ready?" };
  const first = { ...heard, called: true };
  const shown = { ...wake, text: "A said: “B, C, ready?”" };
  const second = { ...first, agent: "c" };
  const t = seen([spot, both, first, second, shown, { ...shown, agent: "c", text: "Other", heardLines: [] }]);
  expect(auditBehavior(t).conversation.questions).toMatchObject([
    { via: "explicit", to: "b", status: "presented" }, { via: "called", to: "c", status: "omitted" }]);
  expect(evaluateBehaviorPack(policy, t).failedGates).toContain("heard");
  const complete = seen([spot, both, first, second, shown, { ...shown, agent: "c" }]);
  expect(auditBehavior(complete).questions).toEqual({ presented: 2 });
  expect(evaluateBehaviorPack(policy, complete).failedGates).not.toContain("heard");
});
