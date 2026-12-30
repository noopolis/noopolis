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
