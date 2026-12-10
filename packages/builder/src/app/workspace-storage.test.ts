import { test, type TestContext } from "vitest";
import assert from "node:assert/strict";
import { emptySociety, emptyWorkspace, mergeWorkspace, STORAGE, withoutProject, type RoadChange, type Society,
  type Workspace } from "@noopolis/model";
import { draftKey, folderDismissed, restoreFolder } from "../simulation/export/index.ts";
import { openWorkspaceData, workspaceStorage } from "./workspace-storage.ts";

function browserStorage(t: TestContext, initial: Workspace): Map<string, string> {
  const items = new Map([[STORAGE, JSON.stringify(initial)]]);
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => items.set(key, value),
    removeItem: (key: string) => items.delete(key),
  } });
  t.onTestFinished(() => {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else Reflect.deleteProperty(globalThis, "localStorage");
  });
  return items;
}

test("a stale tab cannot resurrect a deleted project, and keeps edits to surviving projects", (t) => {
  const a = emptySociety("Archive"), b = emptySociety("Archive");
  const initial = { ...emptyWorkspace(), societies: [a, b], active: a.id, favourites: [{ id: "keep" }] };
  browserStorage(t, initial);
  const removals: string[] = [], staleRemovals: string[] = [];
  const store = workspaceStorage(initial, (id) => removals.push(id));
  const other = workspaceStorage(initial, (id) => staleRemovals.push(id));
  const first = store.write(withoutProject(initial, a.id));
  assert.deepEqual(first.societies.map((p) => p.id), [b.id]);
  assert.equal(first.active, b.id);
  assert.deepEqual(first.favourites, initial.favourites);
  const edited = structuredClone(initial);
  const [lateA, lateB] = edited.societies;
  assert.ok(lateA && lateB);
  lateA.name = "Late edit";
  lateB.description = "Keep this change";
  const next = other.write(edited);
  assert.deepEqual(next.societies.map((p) => p.id), [b.id]);
  assert.equal(next.societies[0]?.description, "Keep this change");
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
  delete next.dismissedFolders?.sample;
  assert.equal(restoreFolder(folder, next, assert.fail).s?.name, "On disk");
});

test("a design naming a removed world preset reopens on the default world with every other design", (t) => {
  const kept = emptySociety("Amsterdam");
  const retired = { ...emptySociety("Roman Empire"), worldLayout: "retired-preset", sceneRenderer: "retired-preset", blueprint: "retired-preset" };
  const items = browserStorage(t, { ...emptyWorkspace(), societies: [kept, retired], active: retired.id });
  const opened = openWorkspaceData();
  assert.equal(opened.readError, "");
  assert.equal(opened.notice, "");
  assert.deepEqual(opened.data.societies.map((s) => s.name), ["Amsterdam", "Roman Empire"]);
  assert.equal(opened.data.societies[1]?.worldLayout, undefined);
  assert.equal(opened.data.active, retired.id);
  assert.equal(items.has(STORAGE + ".set-aside"), false);
});

test("a broken design is set aside and named once, and an unreadable save says what happened", (t) => {
  const kept = emptySociety("Berlin");
  const items = browserStorage(t, { ...emptyWorkspace(), societies: [kept] });
  const broken: unknown = { ...emptySociety("Broken"), teams: "none" };
  items.set(STORAGE, JSON.stringify({ ...emptyWorkspace(), societies: [kept, broken] }));
  const opened = openWorkspaceData();
  assert.equal(opened.readError, "");
  assert.match(opened.notice, /"Broken" could not be opened/);
  assert.deepEqual(opened.data.societies.map((s) => s.name), ["Berlin"]);
  assert.match(items.get(STORAGE + ".set-aside") ?? "", /"Broken"/);
  assert.equal(openWorkspaceData().notice, "");
  items.set(STORAGE, "{not json");
  const unreadable = openWorkspaceData();
  assert.deepEqual(unreadable.data.societies, []);
  assert.match(unreadable.readError, /could not be read.*will not save over it/);
});

const close = (section: string, tick = 1): RoadChange => ({ tick, section, closed: true });

test("two editor tabs can add different road changes to the same day", () => {
  const project: Society = { ...emptySociety("Town"), id: "town" };
  const base: Workspace = { ...emptyWorkspace(), active: "town", societies: [project] };
  const edit = (changes: RoadChange[]): Workspace => ({ ...base, societies: [{ ...project, liveSession: { roadChanges: changes } }] });
  const roads = (data: Workspace): unknown => data.societies[0]?.liveSession?.roadChanges;
  const first = close("high"), second = close("low");
  const merged = mergeWorkspace(base, edit([first]), edit([second]));
  assert.deepEqual(roads(merged), [first, second]);
  const reopen = { ...first, closed: false };
  const next = mergeWorkspace(merged, edit([reopen, second]), edit([first, second, close("bridge", 5)]));
  assert.deepEqual(roads(next), [reopen, second, close("bridge", 5)]);
});
