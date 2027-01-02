// Named What if drafts: a replacement writes only the exact record the user confirmed, by name and revision. A taken
// name, a record removed, edited or made again in another tab, unreadable rows and storage errors all refuse before any
// write, and every other row stays byte for byte.
import assert from "node:assert/strict";
import { test, vi } from "vitest";
import { whatifVariantsKey } from "../shared/index.ts";
import type { BranchDraft } from "./branch-draft.ts";
import { checkSave, dropVariant, FULL, MAX_VARIANTS, NO_LOCK, readVariants, saveVariant, withDraftLock, type VariantRef } from "./branch-variants.ts";

type Memory = Pick<Storage, "getItem" | "setItem"> & { writes: number; fail?: boolean };
const memory = (): Memory => {
  const data = new Map<string, string>();
  return { writes: 0, getItem: (key) => data.get(key) ?? null,
    setItem(key, value) { if (this.fail) throw new Error("QuotaExceededError"); this.writes++; data.set(key, value); } };
};
const draft = (window: number): BranchDraft => ({ step: "measure", kind: "credit", person: "", credit: 200, after: 0, text: "", channel: "tv", building: "", withheld: "",
  changed: "B", shared: null, window, trials: 1, measures: ["entries"], primary: "entries", span: "all", moment: null });
const key = whatifVariantsKey("cafe", "brewed");
/** `count` drafts named Review 1 to Review n, each one hour; Review n is newest. */
function filled(count: number): Memory {
  const store = memory();
  for (let i = 1; i <= count; i++) assert.equal(saveVariant("cafe", "brewed", "Review " + i, draft(60), i, store), undefined);
  return store;
}
const ref = (store: Memory, name: string): VariantRef => { const v = readVariants("cafe", "brewed", store).find((x) => x.name === name)!; return { name: v.name, rev: v.rev }; };
const unchanged = (store: Memory, run: () => unknown): void => {
  const before = store.getItem(key), writes = store.writes;
  run();
  assert.equal(store.getItem(key), before, "every row byte for byte");
  assert.equal(store.writes, writes, "no write");
};

test("confirming Review 2 while the name reads Review 3 writes nothing (a taken name, in any case or spacing)", () => {
  const store = filled(MAX_VARIANTS), two = ref(store, "Review 2");
  for (const name of ["Review 3", "review  3 "]) unchanged(store, () => {
    const refused = saveVariant("cafe", "brewed", name, draft(180), 99, store, two);
    assert.equal(refused?.code, "conflict");
    assert.equal(refused?.message, "Another draft is named Review 3. Rename this setup, or pick Review 3 to replace. Nothing was saved.");
  });
});

test("a record edited under the same name in another tab is not the one confirmed, so the replacement is refused", () => {
  const store = filled(MAX_VARIANTS), three = ref(store, "Review 3");
  assert.equal(saveVariant("cafe", "brewed", "Review 3", draft(120), 50, store, three), undefined, "the other tab's edit");
  unchanged(store, () => assert.deepEqual(saveVariant("cafe", "brewed", "Fresh", draft(180), 99, store, three),
    { code: "stale", message: "The draft Review 3 changed in another tab since you chose it, so nothing was replaced. Choose the draft to replace again." }));
  assert.equal(saveVariant("cafe", "brewed", "Fresh", draft(180), 99, store, ref(store, "Review 3")), undefined, "a fresh choice replaces it");
});

test("a record removed and made again with the same name and content is a new revision, and the old confirmation is refused", () => {
  const store = filled(MAX_VARIANTS), one = ref(store, "Review 1"), was = readVariants("cafe", "brewed", store).find((v) => v.name === "Review 1")!;
  assert.equal(dropVariant("cafe", "brewed", one, store), undefined);
  assert.equal(saveVariant("cafe", "brewed", "Review 1", draft(60), was.saved, store), undefined);
  assert.notEqual(ref(store, "Review 1").rev, one.rev);
  unchanged(store, () => assert.equal(saveVariant("cafe", "brewed", "Another", draft(180), 99, store, one)?.code, "stale"));
  unchanged(store, () => assert.equal(dropVariant("cafe", "brewed", one, store)?.code, "stale", "nor removed by its old revision"));
});

test("a confirmed record gone in another tab is stale; a plain save under a taken name asks; the limit drops nothing", () => {
  const store = filled(MAX_VARIANTS), five = ref(store, "Review 5");
  assert.equal(dropVariant("cafe", "brewed", five, store), undefined);
  unchanged(store, () => assert.match(saveVariant("cafe", "brewed", "Review 9", draft(180), 99, store, five)!.message, /Review 5 is no longer kept here, so nothing was replaced/));
  unchanged(store, () => assert.deepEqual(saveVariant("cafe", "brewed", " review 1", draft(180), 99, store)?.target, ref(store, "Review 1")));
  assert.equal(saveVariant("cafe", "brewed", "Review 9", draft(180), 99, store), undefined, "seven kept, room for one");
  unchanged(store, () => assert.deepEqual(saveVariant("cafe", "brewed", "Review 10", draft(180), 99, store), { code: "full", target: ref(store, "Review 1"), message: FULL }));
});

test("an ordinary replacement keeps the seven other records exactly, legacy and unreadable rows included", () => {
  const store = filled(6), legacy = { name: "Old one", saved: 1, draft: draft(30) };
  store.setItem(key, JSON.stringify([...JSON.parse(store.getItem(key)!) as unknown[], legacy, "not a draft"]));
  const old = readVariants("cafe", "brewed", store).find((v) => v.name === "Old one")!;
  assert.equal(old.rev, "legacy:" + JSON.stringify(legacy), "a record kept before revisions reads as itself");
  const rows = JSON.parse(store.getItem(key)!) as { name?: string }[];
  assert.equal(saveVariant("cafe", "brewed", "Review 9", draft(180), 99, store, ref(store, "Review 4"), "rev-9"), undefined);
  const after = JSON.parse(store.getItem(key)!) as unknown[];
  assert.deepEqual(after[0], { name: "Review 9", saved: 99, rev: "rev-9", draft: draft(180) });
  assert.equal(JSON.stringify(after.slice(1)), JSON.stringify(rows.filter((row) => row.name !== "Review 4")), "seven others, same order, same bytes");
  assert.equal(saveVariant("cafe", "brewed", "From old", draft(15), 100, store, { name: old.name, rev: old.rev }), undefined, "a legacy record is replaced by its own text");
});

test("a write from another tab between the read and the write refuses; storage errors and unreadable drafts write nothing", () => {
  const racing = filled(3);
  let raced = false;
  // The other tab writes right after this one reads.
  const wrap: Pick<Storage, "getItem" | "setItem"> = { getItem: (k) => { const v = racing.getItem(k); if (!raced) { raced = true; racing.setItem(k, "[]"); } return v; }, setItem: (k, v) => racing.setItem(k, v) };
  assert.equal(saveVariant("cafe", "brewed", "Mine", draft(60), 9, wrap)?.code, "stale");
  assert.equal(racing.getItem(key), "[]", "the other tab's write stands");
  const failing = filled(3), kept = failing.getItem(key);
  failing.fail = true;
  assert.match(saveVariant("cafe", "brewed", "Mine", draft(60), 9, failing)!.message, /could not be kept in this browser \(QuotaExceededError\)\. Nothing changed\./);
  assert.equal(failing.getItem(key), kept);
  const broken = memory();
  broken.setItem(key, "{broken");
  unchanged(broken, () => assert.equal(saveVariant("cafe", "brewed", "Mine", draft(60), 9, broken)?.code, "storage"));
});

test("the check the confirm button shows is the one the save applies", () => {
  const kept = readVariants("cafe", "brewed", filled(MAX_VARIANTS)), two = { name: kept[6]!.name, rev: kept[6]!.rev };
  assert.equal(two.name, "Review 2");
  assert.equal(checkSave(kept, "Review 9", two), undefined);
  assert.equal(checkSave(kept, "Review 2", two), undefined, "keeping the confirmed draft's own name");
  assert.equal(checkSave(kept, "Review 3", two)?.code, "conflict");
  assert.equal(checkSave(kept, "Review 9", { ...two, rev: "other" })?.code, "stale");
  assert.equal(checkSave(kept, "", two)?.code, "name");
});

test("without a lock the tabs share, no draft is written at all; with one, the write runs while it is held", async ({ onTestFinished }) => {
  // Newer versions of Node have their own lock manager. Exercise a browser without one explicitly.
  vi.stubGlobal("navigator", {});
  onTestFinished(() => { vi.unstubAllGlobals(); });
  const store = filled(2), before = store.getItem(key);
  assert.deepEqual(await withDraftLock(() => saveVariant("cafe", "brewed", "Mine", draft(60), 9, store)), NO_LOCK, "no navigator.locks");
  assert.deepEqual(await withDraftLock(() => saveVariant("cafe", "brewed", "Mine", draft(60), 9, store), undefined), NO_LOCK);
  assert.equal(store.getItem(key), before, "nothing written");
  let held = false;
  const locks = { request: (name: string, _options: LockOptions, run: () => unknown) => { assert.equal(name, "noopolis.whatif.variants"); held = true; const out = run(); held = false; return Promise.resolve(out); } } as Pick<LockManager, "request">;
  assert.equal(await withDraftLock(() => { assert.ok(held, "written inside the lock"); return saveVariant("cafe", "brewed", "Mine", draft(60), 9, store); }, locks as LockManager), undefined);
  assert.equal(readVariants("cafe", "brewed", store)[0]?.name, "Mine");
});

test("a lock the browser refuses to grant writes nothing like a missing one; an error inside the held lock is said as it is", async () => {
  const store = filled(2), before = store.getItem(key);
  const refusing = { request: () => Promise.reject(new DOMException("The request was denied.", "SecurityError")) } as Pick<LockManager, "request">;
  assert.deepEqual(await withDraftLock(() => saveVariant("cafe", "brewed", "Mine", draft(60), 9, store), refusing as LockManager), NO_LOCK);
  assert.equal(store.getItem(key), before);
  const granting = { request: (_name: string, _options: LockOptions, run: () => unknown) => Promise.resolve().then(run) } as Pick<LockManager, "request">;
  const inside = await withDraftLock(() => { throw new Error("disk is gone"); }, granting as LockManager);
  assert.deepEqual(inside, { code: "storage", message: "The draft could not be kept (disk is gone). Nothing changed." });
});
