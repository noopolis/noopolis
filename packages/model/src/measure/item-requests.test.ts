import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace } from "./index.ts";
import { observerTimeline } from "./observer-timeline.ts";

const row = (tick: number, kind: string, extra: Record<string, unknown> = {}) =>
  ({ tick, kind, agent: "a", place: "flat", room: "kitchen", ...extra });
const ask = row(1, "say", { to: "b", line: "r", text: "Dad, can you get my pencils down? They're on the fridge.", estimatedSpeechSec: 3 });
const hear = row(4, "heard", { agent: "b", band: "clear", line: "r" });
const prompt = row(5, "wake", { agent: "b", heardLines: ["r"], text: "A said: “Dad, can you get my pencils down? They're on the fridge.”" });
const comment = row(6, "say", { agent: "c", to: "a", text: "Hold on. Let me just—one second." });
const offer = row(8, "hand", { agent: "b", to: "a", item: "Alma's colored pencils", transferId: "offer" });
const receipt = row(12, "take", { from: "b", item: "Alma's colored pencils", transferId: "offer" });
const seen = (...events: Record<string, unknown>[]) =>
  buildBehaviorTrace({ worldEvents: [row(0, "arrive"), ...events], simSecondsPerTick: 1, durationSec: 214 });
const audit = (...events: Record<string, unknown>[]) => auditBehavior(seen(...events)).review.itemRequests;

it("distinguishes speech, an offer, and the requester actually taking a matching object", () => {
  expect(audit(ask, hear, prompt, comment)).toMatchObject([{ agent: "a", to: "b", item: "pencils", delivery: "presented",
    firstAddressBack: { agent: "c", t: 6 }, receipt: null, observedAfterSec: 213, status: "no-recorded-receipt", stop: "recording-ended" }]);
  expect(audit(ask, hear, prompt, comment, offer)[0]).toMatchObject({ receipt: null, status: "offered" });
  expect(audit(ask, offer, receipt)[0]).toMatchObject({ status: "direct", receipt: { t: 12, fromAddressee: true, from: "b" } });
  expect(audit(ask, { ...offer, agent: "c" }, { ...receipt, from: "c" })[0]?.receipt)
    .toMatchObject({ fromAddressee: false, from: "c" });
  expect(audit(ask, { ...offer, to: "c" }, { ...receipt, agent: "c" })[0]?.receipt).toBeNull();
  expect(audit(ask, receipt)[0]?.status).toBe("unverified-pickup");
  expect(audit(ask, offer, { ...receipt, item: "pencil sharpener" })[0]?.receipt).toBeNull();
  const timeline = observerTimeline(seen(ask, hear, prompt, comment, offer, receipt));
  expect(timeline.pairs.some(r => r.label.includes("direct in 11s via b"))).toBe(true);
});

it("separates self-service from a deposit by another person and stops at a repeated request", () => {
  const deposit = row(7, "leave-item", { agent: "b", spot: "desk", transferId: "d", item: "pencil" });
  const take = row(9, "take", { transferId: "d", spot: "desk", item: "pencil" });
  expect(audit(ask, deposit)[0]?.status).toBe("left-on-surface");
  expect(audit(ask, deposit, take)[0]).toMatchObject({ status: "surface", receipt: { from: "b", sourceAfterRequest: true } });
  expect(audit(ask, { ...take, transferId: "", openingItem: "stock/1" })[0]?.status).toBe("self-pickup");
  const next = row(7, "say", { to: "c", text: "Mum, can you reach my pencil?" });
  expect(audit(ask, next, offer, receipt)).toMatchObject([
    { receipt: null, stop: "asked-again", observedAfterSec: 6 }, { receipt: { from: "b", fromAddressee: false } },
  ]);
  expect(audit(ask, { ...receipt, tick: 7 }, { ...offer, tick: 8 })[0]?.receipt).toBeNull();
});

it("skips vague, unaddressed, negated, metaphorical or unrelated questions", () => {
  for (const text of ["Can you give me a second?", "Could you hand it over?", "Can you not grab my pencil?",
    "Can you get me to the shop?", "Would you pass on my number?", "Can you get my pencil sharpener?"]) {
    expect(audit({ ...ask, text })).toEqual([]);
  }
  expect(audit({ ...ask, to: "" })).toEqual([]);
  expect(audit({ ...ask, text: "Could you please bring the blue book, please?" })[0]?.item).toBe("blue book");
  expect(audit({ ...ask, text: "Could you please bring the blue book?" }, offer, receipt)[0]?.receipt).toBeNull();
});
