import assert from "node:assert/strict";
import { test } from "vitest";
import { demo, emptyWorkspace, type Society } from "@noopolis/model";
import type { LibraryWorkspace } from "../simulation/catalog/index.ts";
import type { WorkspaceFolder } from "../simulation/export/index.ts";
import type { ViewState } from "../workbench/shared/index.ts";
import { syncLiveRunAgentFolder } from "./live-run-sync.ts";
import type { Session } from "./shell.ts";

function mockStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    key(index: number) {
      return [...map.keys()][index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

function makeHarness(project: Society, dirty: boolean) {
  const data: LibraryWorkspace = {
    ...emptyWorkspace(),
    active: project.id,
    societies: [project],
    favourites: [],
    libraries: [],
    savedAgents: [],
  };
  const initialFolder: WorkspaceFolder = {
    key: "folder-key-1",
    name: project.name,
    revision: "rev-1",
    society: structuredClone(project),
    source: "imported",
  };
  const session: Session = {
    data,
    readError: "",
    page: "map",
    store: {
      read: () => session.data,
      write: (next) => next as LibraryWorkspace,
    },
    folderId: project.id,
    folderState: initialFolder,
    graph: null,
    revision: 0,
    liveRevision: 0,
  };
  const ui: ViewState = {
    memories: new Map(),
    page: "map",
    focus: project.id,
    folder: initialFolder,
    dirty,
  };
  const writes: { markDirty: boolean; society: Society | undefined }[] = [];
  let renders = 0;
  return {
    session,
    ui,
    writes,
    get renders() {
      return renders;
    },
    writeChanges(proj: Society | undefined, markDirty: boolean) {
      writes.push({ markDirty, society: proj });
      return "";
    },
    render() {
      renders += 1;
    },
    toast() {},
  };
}

test("syncLiveRunAgentFolder reloads project from disk when clean so external edits are never overwritten", async (t) => {
  const prevStorage = globalThis.localStorage;
  Object.defineProperty(globalThis, "localStorage", { value: mockStorage(), configurable: true });
  t.onTestFinished(() => {
    Object.defineProperty(globalThis, "localStorage", { value: prevStorage, configurable: true });
  });

  const project = demo();
  const [first, second] = project.people;
  assert.ok(first && second);
  const harness = makeHarness(project, false);

  // Simulate an external edit to the second agent on disk alongside the live-run edit to the first agent.
  const diskSociety = structuredClone(project);
  const [diskFirst, diskSecond] = diskSociety.people;
  assert.ok(diskFirst && diskSecond);
  diskFirst.runtime = "picoclaw";
  diskSecond.role = "Externally edited role on disk";
  const diskFolder: WorkspaceFolder = {
    key: "folder-key-1",
    name: diskSociety.name,
    revision: "rev-2",
    society: diskSociety,
    source: "imported",
  };

  first.runtime = "picoclaw";
  await syncLiveRunAgentFolder(project, {
    session: harness.session,
    ui: harness.ui,
    readFolder: async () => diskFolder,
    writeChanges: harness.writeChanges,
    render: harness.render,
    toast: harness.toast,
  });

  // Revision advances ONLY together with the reloaded project containing the external edit.
  assert.equal(harness.session.folderState?.revision, "rev-2");
  assert.equal(harness.ui.folder?.revision, "rev-2");
  const reloaded = harness.session.data.societies.find((p) => p.id === project.id);
  assert.equal(reloaded?.people[0]?.runtime, "picoclaw");
  assert.equal(reloaded?.people[1]?.role, "Externally edited role on disk");
  assert.equal(harness.renders, 1);
});

test("syncLiveRunAgentFolder never adopts a new revision when dirty or when folder reload fails", async () => {
  // 1. Dirty editor keeps the original revision and saves the local draft so Save to folder conflicts cleanly.
  const dirtyProject = demo();
  const dirtyHarness = makeHarness(dirtyProject, true);
  let readCalls = 0;
  await syncLiveRunAgentFolder(dirtyProject, {
    session: dirtyHarness.session,
    ui: dirtyHarness.ui,
    readFolder: async () => {
      readCalls += 1;
      return null;
    },
    writeChanges: dirtyHarness.writeChanges,
    render: dirtyHarness.render,
    toast: dirtyHarness.toast,
  });
  assert.equal(readCalls, 0);
  assert.equal(dirtyHarness.session.folderState?.revision, "rev-1");
  assert.equal(dirtyHarness.writes[0]?.markDirty, true);

  // 2. Clean editor whose folderRead fails keeps the old revision intact.
  const cleanProject = demo();
  const cleanHarness = makeHarness(cleanProject, false);
  await syncLiveRunAgentFolder(cleanProject, {
    session: cleanHarness.session,
    ui: cleanHarness.ui,
    readFolder: async () => {
      throw new Error("disk unreadable");
    },
    writeChanges: cleanHarness.writeChanges,
    render: cleanHarness.render,
    toast: cleanHarness.toast,
  });
  assert.equal(cleanHarness.session.folderState?.revision, "rev-1");
  assert.equal(cleanHarness.ui.folder?.revision, "rev-1");
});
