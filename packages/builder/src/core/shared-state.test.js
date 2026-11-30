import { test } from "vitest";
import assert from "node:assert/strict";
import { emptySociety, emptyWorkspace, STORAGE } from "@noopolis/model";
import { draftKey, folderDismissed, restoreFolder } from "../export/index.js";
import { mergeWorkspace, workspaceStorage, withoutProject } from "./shared-state.js";

function browserStorage(t, initial) {
  const items = new Map([[STORAGE, JSON.stringify(initial)]]);
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => items.set(key, value),
    removeItem: (key) => items.delete(key),
  } });
  t.onTestFinished(() => original ? Object.defineProperty(globalThis, "localStorage", original) : delete globalThis.localStorage);
  return items;
}

test("a stale tab cannot resurrect a deleted project, and keeps edits to surviving projects", (t) => {
  const a = emptySociety("Archive"), b = emptySociety("Archive");
  const initial = { ...emptyWorkspace(), societies: [a, b], active: a.id, favourites: [{ id: "keep" }] };
  browserStorage(t, initial);
  const removals = [], staleRemovals = [];
  const store = workspaceStorage(initial, (id) => removals.push(id));
  const other = workspaceStorage(initial, (id) => staleRemovals.push(id));
  const first = store.write(withoutProject(initial, a.id));
  assert.deepEqual(first.societies.map((p) => p.id), [b.id]);
  assert.equal(first.active, b.id);
  assert.deepEqual(first.favourites, initial.favourites);
  const edited = structuredClone(initial);
  edited.societies[0].name = "Late edit";
  edited.societies[1].description = "Keep this change";
  const next = other.write(edited);
  assert.deepEqual(next.societies.map((p) => p.id), [b.id]);
  assert.equal(next.societies[0].description, "Keep this change");
  assert.equal(next.active, b.id);
  assert.deepEqual(staleRemovals, [a.id]);
  const empty = store.write(withoutProject(first, b.id));
  assert.equal(empty.active, null);
  assert.deepEqual(empty.societies, []);
  assert.deepEqual(removals, [a.id, b.id]);
  assert.deepEqual(withoutProject(empty, a.id), empty);
});

test("a removed folder stays closed through reload and can be explicitly reopened from its saved copy", (t) => {
  const saved = emptySociety("On disk");
  const project = { ...saved, name: "Browser draft" };
  const folder = { key: "sample", source: "design", revision: "r1", society: saved };
  const initial = { ...emptyWorkspace(), societies: [project], active: project.id };
  const items = browserStorage(t, initial);
  items.set(draftKey(folder), JSON.stringify({ revision: "r1", society: project }));
  const next = withoutProject(initial, project.id, folder);
  assert.ok(folderDismissed(folder, next));
  assert.deepEqual(restoreFolder(folder, next, assert.fail), { s: null, dirty: false });
  assert.equal(next.societies.length, 0);
  assert.equal(saved.name, "On disk");
  assert.equal(folderDismissed({ ...folder, key: "another" }, next), false);
  items.delete(draftKey(folder));
  delete next.dismissedFolders.sample;
  assert.equal(restoreFolder(folder, next, assert.fail).s.name, "On disk");
});

const close = (section, tick = 1) => ({ tick, section, closed: true });

test("two editor tabs can add different road changes to the same day", () => {
  const project = { id: "town" }, base = { active: "town", societies: [project] };
  const edit = changes => ({ ...base, societies: [{ ...project, liveSession: { roadChanges: changes } }] });
  const first = close("high"), second = close("low");
  const merged = mergeWorkspace(base, edit([first]), edit([second]));
  assert.deepEqual(merged.societies[0].liveSession.roadChanges, [first, second]);
  const reopen = { ...first, closed: false };
  const next = mergeWorkspace(merged, edit([reopen, second]), edit([first, second, close("bridge", 5)]));
  assert.deepEqual(next.societies[0].liveSession.roadChanges, [reopen, second, close("bridge", 5)]);
});
