// A preset chosen in the offline file opens there, whatever the browser keeps of its storage for the next document.
import { afterEach, expect, it, vi } from "vitest";
import { openPage } from "../workbench/shared/browser-page-test-support.ts";
import type { Session, Shell } from "./shell.ts";

afterEach(() => { vi.unstubAllGlobals(); });

it("shows the project from the page's own memory, back to the chooser and forward again", { timeout: 60_000 }, async () => {
  const chooser = "file:///app/offline.html?start=presets", page = openPage(chooser);
  const [{ createProjectActions }, { openWorkspaceData, workspaceStorage }, { bindNavigation, initialView, openUrl, pageUrl, projectForUrl }, { projectFromTemplate, registryTemplate }] = await Promise.all([
    import("./project-actions.ts"), import("./workspace-storage.ts"), import("../workbench/shared/index.ts"), import("../simulation/catalog/index.ts")]);
  const { data } = openWorkspaceData(), project = projectFromTemplate(registryTemplate("society/berlin"), "Berlin");
  const session: Session = { data, readError: "", page: "home", store: workspaceStorage(data, () => {}), folderId: "", folderState: null, graph: null, revision: 0, liveRevision: 0 };
  const society = () => projectForUrl(session.data.societies, new URL(location.href)), shown: unknown[] = [];
  bindNavigation(new EventTarget() as HTMLElement, (next) => { shown.push([next, society()?.id]); });
  const shell: Partial<Shell> = { session, ui: { ...initialView(project), page: "home", memories: new Map() }, society, render: () => {}, toast: (text) => { throw Error(text); },
    navigate: (next, view, id) => { page.getItem.mockClear(); openUrl(pageUrl(next, location.href, id) + (view ? "#" + view : "")); } };
  createProjectActions(shell as Shell).openNew(project);
  expect(page.loads, "no new document").toEqual([]); expect(shown).toEqual([["map", project.id]]); expect(page.getItem, "nothing is read from the storage").not.toHaveBeenCalled();
  page.back(); page.forward(); expect(shown.slice(1)).toEqual([["home", undefined], ["map", project.id]]); expect(page.addresses()[0]).toBe(chooser);
});
