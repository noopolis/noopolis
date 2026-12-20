import assert from "node:assert/strict";
import { test } from "vitest";
import { forgetWhatIf } from "../shared/index.ts";
import { readDraft, saveDraft, type BranchDraft, type DraftChoices } from "./branch-draft.ts";
import { readVariants, saveVariant } from "./branch-variants.ts";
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

test("removing a project forgets its named drafts and keeps another project's", () => {
  const store = memory();
  saveVariant("cafe", "brewed", "A", draft, 1, store); saveVariant("cafe-2", "brewed", "B", draft, 1, store);
  assert.equal(forgetWhatIf("cafe", store), 1);
  assert.deepEqual(readVariants("cafe", "brewed", store), []);
  assert.equal(readVariants("cafe-2", "brewed", store).length, 1);
});
