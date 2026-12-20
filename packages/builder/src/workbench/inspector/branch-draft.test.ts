import assert from "node:assert/strict";
import { test } from "vitest";
import { forgetWhatIf } from "../shared/index.ts";
import { draftOf, dropVariant, FULL, MAX_VARIANTS, readDraft, readVariants, saveDraft, saveVariant, type BranchDraft, type DraftChoices } from "./branch-draft.ts";
import { readMoments, saveMoment } from "./branch-moments.ts";

const memory = (): Storage => {
  const data = new Map<string, string>();
  return { get length() { return data.size; }, key: (i) => [...data.keys()][i] ?? null, getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value), removeItem: (key) => void data.delete(key), clear: () => data.clear() };
};
const choices: DraftChoices = { steps: ["moment", "arms", "measure"], kinds: ["staff", "credit", "message"], people: ["max", "dev"], channels: ["tv", "chat"],
  buildings: ["home-hayes"], messages: ["pieter-key"], windows: [30, 60, 1440], trials: [1, 20],
  measures: ["entries", "visits", "spending", "mood"], primaries: ["entries", "visits", "spending"], spans: ["all", "first30", "first60", "last60"], maxText: 280 };
const draft: BranchDraft = { step: "measure", kind: "message", person: "dev", credit: 150, after: 15, text: "Open now", channel: "chat", building: "home-hayes", withheld: "pieter-key", changed: "A",
  shared: 200, window: 1440, trials: 20, measures: ["visits", "mood"], primary: "visits", span: "last60", moment: { run: "run-1", tick: 67 } };

test("a setup is read back as kept, per project and place", () => {
  const store = memory();
  assert.equal(saveDraft("cafe", "brewed", draft, store), undefined);
  assert.deepEqual(readDraft("cafe", "brewed", choices, store), draft);
  assert.deepEqual(readDraft("cafe", "other-place", choices, store), {}, "another place starts fresh");
  assert.deepEqual(readDraft("other", "brewed", choices, store), {}, "another project starts fresh");
});

test("kept fields that no longer fit fall back one by one; unreadable setups are ignored", () => {
  const store = memory();
  store.setItem("noopolis.whatif.draft.v1.cafe/brewed", JSON.stringify({ ...draft, person: "gone", window: 999, trials: 7, kind: "weather", credit: -5,
    text: "x".repeat(281), withheld: "unscheduled", changed: "C", measures: ["entries", "passersby"], primary: "mood", span: "noon", moment: { run: 3, tick: 1 } }));
  assert.deepEqual(readDraft("cafe", "brewed", choices, store), { step: "measure", after: 15, channel: "chat", building: "home-hayes", shared: 200 });
  store.setItem("noopolis.whatif.draft.v1.cafe/brewed", "{broken");
  assert.deepEqual(readDraft("cafe", "brewed", choices, store), {});
});

test("a failed save says so and keeps nothing half written", () => {
  const full: Pick<Storage, "setItem"> = { setItem: () => { throw new Error("QuotaExceededError"); } };
  assert.match(saveDraft("cafe", "brewed", draft, full)!, /could not be kept in this browser \(QuotaExceededError\)/);
});

test("removing a project forgets its moments and setups and nothing of another project", () => {
  const store = memory();
  const moment = { run: "run-1", session: 0, tick: 67, minute: 426, digest: "d", present: {} };
  saveMoment("cafe", moment, store); saveMoment("cafe-2", moment, store);
  saveDraft("cafe", "brewed", draft, store); saveDraft("cafe", "bakery", draft, store); saveDraft("cafe-2", "brewed", draft, store);
  store.setItem("noopolis.workspace", "kept");
  assert.equal(forgetWhatIf("cafe", store), 3);
  assert.deepEqual(readMoments("cafe", store), []);
  assert.deepEqual(readDraft("cafe", "brewed", choices, store), {});
  assert.equal(readMoments("cafe-2", store).length, 1, "a project whose id starts the same keeps its moments");
  assert.deepEqual(readDraft("cafe-2", "brewed", choices, store), draft);
  assert.equal(store.getItem("noopolis.workspace"), "kept");
});

test("two named drafts at one shop each reopen with their own change, measure window and pairs", () => {
  const store = memory();
  const brighter: BranchDraft = { ...draft, kind: "credit", window: 60, trials: 1 }, display: BranchDraft = { ...draft, kind: "message", window: 1440, trials: 20 };
  assert.equal(saveVariant("cafe", "brewed", "Credit hour", brighter, 1, store), undefined);
  assert.equal(saveVariant("cafe", "brewed", "Message day", display, 2, store), undefined);
  const kept = readVariants("cafe", "brewed", store);
  assert.deepEqual(kept.map((v) => v.name), ["Message day", "Credit hour"], "newest first");
  assert.deepEqual(draftOf(kept[1]!.draft, choices), brighter);
  assert.deepEqual(draftOf(kept[0]!.draft, choices), display);
  assert.deepEqual(readVariants("cafe", "bakery", store), [], "another place keeps its own");
  assert.equal(saveVariant("cafe", "brewed", "Credit hour", { ...brighter, trials: 20 }, 3, store)?.code, "exists", "the same name asks first");
  assert.equal(saveVariant("cafe", "brewed", "Credit hour", { ...brighter, trials: 20 }, 3, store, "Credit hour"), undefined);
  assert.deepEqual(readVariants("cafe", "brewed", store).map((v) => [v.name, (v.draft as BranchDraft).trials]), [["Credit hour", 20], ["Message day", 20]], "the confirmed name replaces");
  assert.equal(dropVariant("cafe", "brewed", "Message day", store), undefined);
  assert.deepEqual(readVariants("cafe", "brewed", store).map((v) => v.name), ["Credit hour"]);
  for (let i = 0; i < 7; i++) assert.equal(saveVariant("cafe", "brewed", "v" + i, draft, 10 + i, store), undefined);
  const eight = readVariants("cafe", "brewed", store).map((v) => v.name);
  assert.equal(eight.length, MAX_VARIANTS);
  // The ninth: refused, and every draft stays, until the user picks one to replace.
  assert.deepEqual(saveVariant("cafe", "brewed", "ninth", draft, 30, store), { code: "full", target: "Credit hour", message: FULL });
  assert.deepEqual(readVariants("cafe", "brewed", store).map((v) => v.name), eight, "nothing dropped");
  assert.equal(saveVariant("cafe", "brewed", "v0", { ...draft, trials: 1 }, 31, store, "v0"), undefined, "the confirmed name still replaces at the limit");
  assert.equal(saveVariant("cafe", "brewed", "ninth", draft, 32, store, "Credit hour"), undefined, "replacing the one the user chose");
  const after = readVariants("cafe", "brewed", store).map((v) => v.name);
  assert.equal(after.length, MAX_VARIANTS);
  assert.ok(after.includes("ninth") && !after.includes("Credit hour") && after.includes("v1"), JSON.stringify(after));
  assert.match(saveVariant("cafe", "brewed", "  ", draft, 1, store)!.message, /Name the draft/);
  const full: Pick<Storage, "getItem" | "setItem"> = { getItem: () => null, setItem: () => { throw new Error("QuotaExceededError"); } };
  assert.match(saveVariant("cafe", "brewed", "x", draft, 1, full)!.message, /could not be kept in this browser \(QuotaExceededError\)/);
  store.setItem("noopolis.whatif.draft.v1.cafe/brewed#named", "{broken");
  assert.deepEqual(readVariants("cafe", "brewed", store), [], "an unreadable list is ignored");
});

test("removing a project forgets its named drafts and keeps another project's", () => {
  const store = memory();
  saveVariant("cafe", "brewed", "A", draft, 1, store); saveVariant("cafe-2", "brewed", "B", draft, 1, store);
  assert.equal(forgetWhatIf("cafe", store), 1);
  assert.deepEqual(readVariants("cafe", "brewed", store), []);
  assert.equal(readVariants("cafe-2", "brewed", store).length, 1);
});
