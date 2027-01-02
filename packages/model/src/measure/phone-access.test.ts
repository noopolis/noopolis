import { expect, test } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";
import { missingPhone, phoneAccess } from "./phone-access.ts";

const say = { tick: 5, kind: "say", agent: "me", text: "Sorry, I forgot my phone at home," };
const use = { tick: 5, kind: "verb", agent: "me", verb: "use", params: { thing: "phone", action: "check balance" },
  ok: true, result: "Your account holds 462." };
const trace = (...worldEvents: Record<string, unknown>[]) => buildBehaviorTrace({ worldEvents, simSecondsPerTick: 1, durationSec: 40 });

test("only first-person missing phone language opens review", () => {
  for (const line of [say.text, "I left my phone behind!", "I washed. I don’t have a phone, Mom. Can I use yours?",
    "I lost my cellphone.", "No. I do not have my phone on me."]) expect(missingPhone(line)).toBe(true);
  for (const line of ["Sorry Tomás, I forgot you left your phone at home,", "I left my phone charger.", "I don't have a phone number.",
    "I forgot my phone at home yesterday.", "I forgot my phone?", "I don't have my phone working.", "My phone isn't working.",
    "He said, I left my phone.", "If I lost my phone, we'd know.", "“I forgot my phone”", "I forgot my phone was here.",
    "I don't have your phone.", "I said 'I forgot my phone.'"]) expect(missingPhone(line)).toBe(false);
});

test("separates utterances from distinct uses and orders ties by event with no balance or private wording in the output", () => {
  const t = trace(say, { ...use, tick: 20 }, { ...say, tick: 20 }, { ...say, tick: 36 });
  const a = auditBehavior(t), found = a.review.phoneAccess;
  expect(found.summary).toMatchObject({ claims: 3, pairs: 2, distinctUses: 1, sameTime: 1 });
  expect(found.rows).toMatchObject([{ claim: 1, command: 2, before: false, gapSec: 15 }, { claim: 3, command: 2, before: true, gapSec: 0 }]);
  expect(JSON.stringify(found)).not.toMatch(/462|forgot/);
  const timeline = observerTimeline(t, a);
  expect(timeline.summary.continuity.phoneAccess).toEqual(found.summary);
  expect(timeline.pairs.filter(p => p.label.includes("missing phone wording"))).toHaveLength(2);
});

test("requires explicit success by the same speaker and comparable event order", () => {
  for (const e of [{ ...use, ok: false }, { ...use, ok: undefined }, { ...use, agent: "someone" }, { ...use, verb: "take" },
    { ...use, params: { thing: "phone" } }, { ...use, params: { thing: "watch", action: "check balance" } }])
    expect(phoneAccess(trace(say, e)).rows).toEqual([]);
  for (const kind of ["phone", "post"]) expect(phoneAccess(trace({ ...say, kind }, use)).rows).toEqual([]);
  const t = trace(say, use);
  for (const a of t.action) delete a.seq;
  expect(phoneAccess(t).summary).toMatchObject({ pairs: 0, unknown: 1 });
});

test("a deposit or completed pickup breaks the link, an offer alone does not", () => {
  const phone = { tick: 5, agent: "me", kind: "take", item: "phone" };
  for (const e of [phone, { ...phone, kind: "leave-item" }, { ...phone, agent: "him", from: "me" }]) {
    expect(phoneAccess(trace(say, e, use)).summary).toMatchObject({ pairs: 0, changed: 1 });
    expect(phoneAccess(trace(use, e, say)).summary).toMatchObject({ pairs: 0, changed: 1 });
  }
  expect(phoneAccess(trace(use, { ...phone, kind: "hand", to: "him" }, say)).rows).toHaveLength(1);
  expect(phoneAccess(trace(say, { ...phone, agent: "other" }, use)).rows).toHaveLength(1);
});
