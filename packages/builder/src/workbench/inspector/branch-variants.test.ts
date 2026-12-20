// Replacing a named What if draft writes only the draft the user confirmed: a name another draft holds, or a confirmed
// draft that is gone, is refused before any write, and every kept draft stays byte for byte.
import assert from "node:assert/strict";
import { test } from "vitest";
import { whatifVariantsKey } from "../shared/index.ts";
import { checkSave, MAX_VARIANTS, readVariants, saveVariant, type BranchDraft } from "./branch-draft.ts";

const memory = (): Pick<Storage, "getItem" | "setItem"> & { writes: number } => {
  const data = new Map<string, string>();
  return { writes: 0, getItem: (key) => data.get(key) ?? null, setItem(key, value) { this.writes++; data.set(key, value); } };
};
const draft = (window: number): BranchDraft => ({ step: "measure", kind: "credit", person: "", credit: 200, after: 0, text: "", channel: "tv", building: "", withheld: "",
  changed: "B", shared: null, window, trials: 1, measures: ["entries"], primary: "entries", span: "all", moment: null });
const raw = (store: Pick<Storage, "getItem">, place = "brewed"): string | null => store.getItem(whatifVariantsKey("cafe", place));
/** `count` drafts named Review 1 to Review n, each one hour; Review n is newest. */
function filled(count: number) {
  const store = memory();
  for (let i = 1; i <= count; i++) assert.equal(saveVariant("cafe", "brewed", "Review " + i, draft(60), i, store), undefined);
  return store;
}

test("confirming Review 2 while the name reads Review 3 writes nothing and keeps all eight (the review's exact case)", () => {
  const store = filled(MAX_VARIANTS), before = raw(store), writes = store.writes;
  const refused = saveVariant("cafe", "brewed", "Review 3", draft(180), 99, store, "Review 2");
  assert.equal(refused?.code, "conflict");
  assert.equal(refused?.target, "Review 3");
  assert.match(refused!.message, /Another draft is named Review 3\. .*Nothing was saved\./);
  assert.equal(raw(store), before, "every draft byte for byte");
  assert.equal(store.writes, writes, "no write at all");
});

test("below the limit a conflicting rename is refused the same way, and a new name replaces only the confirmed draft", () => {
  const store = filled(3), before = raw(store);
  assert.equal(saveVariant("cafe", "brewed", "review  3 ", draft(180), 9, store, "Review 2")?.code, "conflict", "case and spacing do not hide a collision");
  assert.equal(raw(store), before);
  assert.equal(saveVariant("cafe", "brewed", "Review 2b", draft(180), 9, store, "Review 2"), undefined);
  assert.deepEqual(readVariants("cafe", "brewed", store).map((v) => [v.name, (v.draft as BranchDraft).window]), [["Review 2b", 180], ["Review 3", 60], ["Review 1", 60]]);
});

test("a plain save never replaces: a taken name, in any case or spacing, asks which draft to replace", () => {
  const store = filled(2), before = raw(store);
  for (const name of ["Review 1", " review 1", "REVIEW   1"]) {
    assert.deepEqual(saveVariant("cafe", "brewed", name, draft(180), 9, store), { code: "exists", target: "Review 1", message: "A draft named Review 1 is kept here. Replace it, or rename this setup." });
    assert.equal(raw(store), before);
  }
  assert.equal(saveVariant("cafe", "brewed", " review 1", draft(180), 9, store, "Review 1"), undefined, "confirmed, it replaces under the name as typed");
  assert.deepEqual(readVariants("cafe", "brewed", store).map((v) => v.name), ["review 1", "Review 2"]);
});

test("a confirmed draft removed meanwhile (another tab) is stale: nothing is written and the rest stay", () => {
  const store = filled(MAX_VARIANTS);
  const elsewhere = readVariants("cafe", "brewed", store).filter((v) => v.name !== "Review 5");
  store.setItem(whatifVariantsKey("cafe", "brewed"), JSON.stringify(elsewhere));
  const before = raw(store), writes = store.writes;
  const refused = saveVariant("cafe", "brewed", "Review 9", draft(180), 99, store, "Review 5");
  assert.equal(refused?.code, "stale");
  assert.match(refused!.message, /Review 5 is no longer kept here, so nothing was replaced/);
  assert.equal(raw(store), before);
  assert.equal(store.writes, writes);
});

test("an ordinary replacement at the limit keeps the seven other records exactly", () => {
  const store = filled(MAX_VARIANTS), others = readVariants("cafe", "brewed", store).filter((v) => v.name !== "Review 4");
  assert.equal(saveVariant("cafe", "brewed", "Review 9", draft(180), 99, store, "Review 4"), undefined);
  const after = readVariants("cafe", "brewed", store);
  assert.deepEqual(after[0], { name: "Review 9", saved: 99, draft: draft(180) });
  assert.equal(JSON.stringify(after.slice(1)), JSON.stringify(others), "seven unrelated records, same order, same bytes");
  assert.equal(raw(store, "bakery"), null, "another place untouched");
});

test("the check the confirm button shows is the one the save applies", () => {
  const kept = readVariants("cafe", "brewed", filled(MAX_VARIANTS));
  assert.equal(checkSave(kept, "Review 9", "Review 2"), undefined);
  assert.equal(checkSave(kept, "Review 2", "Review 2"), undefined, "keeping the confirmed draft's own name");
  assert.equal(checkSave(kept, "Review 3", "Review 2")?.code, "conflict");
  assert.equal(checkSave(kept, "", "Review 2")?.code, "name");
  assert.equal(checkSave(kept, "Review 9")?.code, "full");
});
