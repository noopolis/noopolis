// The action dispatcher: every data-action click, canvas drop and key lands here and is routed to the
// workbench feature that owns it.
import { entity, isPerson, kind, repairLeads, sceneHash, setBehavior, setToolContext, type Society } from "@noopolis/model";
import { toggleTheme } from "../ui/index.ts";
import { behaviors } from "../worlds/contract/index.ts";
import { availableProjectName, portableItems, projectFromTemplate, projectTemplates } from "../simulation/catalog/index.ts";
import { hasLocalLauncher, restoreFolder } from "../simulation/export/index.ts";
import { installWorldPackage, removeTransportPackage } from "../simulation/world/index.ts";
import { togglePalette } from "../workbench/editor/index.ts";
import { showStarter } from "../workbench/home/index.ts";
import { changeAccess, createEditing, editSimulation, openRepoResourceForm } from "../workbench/inspector/index.ts";
import { catalogAction, presetAction, saveAgent, useLibraryItem, type UseOptions } from "../workbench/library/index.ts";
import { openUrl, setProjectEditor, type CanvasView, type InspectorTab } from "../workbench/shared/index.ts";
import { openReplay } from "../workbench/timeline/index.ts";
import { fileAction } from "./file-actions.ts";
import type { ProjectActions } from "./project-actions.ts";
import { saveView } from "./page-state.ts";
import type { ActionOptions, Dispatch, Shell } from "./shell.ts";

const views: readonly string[] = ["map", "3d", "split"];
const tabs: readonly string[] = ["about", "live", "relations", "tools", "simulation", "routine", "memory"];
const isView = (id: string): id is CanvasView => views.includes(id);
const isTab = (id: string): id is InspectorTab => tabs.includes(id);

// Where a dropped or chosen Library entry goes, without the fields the action left out.
function placement({ target, drop, parent, point }: ActionOptions): UseOptions {
  return {
    ...(target === undefined ? {} : { target }),
    ...(drop === undefined ? {} : { drop }),
    ...(parent === undefined ? {} : { parent }),
    ...(point ? { point: { x: point.x, y: point.y } } : {}),
  };
}

export function createDispatcher(shell: Shell, projects: ProjectActions): Dispatch {
  const { session, ui, app, dialog, libraries, society, render, navigate, toast, select } = shell;
  const { writeLibrary, writeChanges, persist, openProject, openNew, removeProject } = projects;
  const current = (): Society => {
    const s = society();
    if (!s) throw Error("Open a project first.");
    return s;
  };
  const edit = createEditing({ society: current, ui, persist, toast, open: (href) => openUrl(href) });
  // The sidebar's inline edits: apply the change to the open project, keep the selection valid, save and redraw.
  setProjectEditor((change, { redraw = false }) => {
    const s = current();
    const note = change(s);
    repairLeads(s);
    if (ui.selected && !entity(s, ui.selected)) Object.assign(ui, { selected: s.id, focus: s.id, tab: "about" });
    writeChanges(s, true, redraw);
    render(!redraw);
    if (note) toast(note);
  });

  async function action(name: string, id = "", options: ActionOptions = {}): Promise<void> {
    const s = society(),
      n = s && entity(s, id);
    if (name === "library-project") return navigate("library", null, id);
    if (name === "save-agent") {
      if (!s || !n || !isPerson(n)) throw Error("Choose an agent to save.");
      writeLibrary(saveAgent(session.data, s, n));
      return toast(n.name + " saved to My library.");
    }
    if (["assign-asset", "use-template", "start-template"].includes(name)) {
      const item = portableItems(session.data).find((entry) => entry.id === id);
      if (item) return useLibraryItem(item, name, placement(options), {
        getData: () => session.data, getProject: society, libraries, ui, openNew, navigate, persist, render, toast, select,
      });
    }
    if (["apply-blueprint", "apply-skin", "set-layout", "add-place"].includes(name)) return edit(name, id, options.target);
    if (name === "choose-asset" && session.page === "map")
      return action("group-palette", n && isPerson(n) ? n.teamIds[0] || current().id : id, { assetTarget: id });
    if (["assign-asset", "choose-asset", "detach-asset", "create-asset", "configure-asset"].includes(name))
      return catalogAction(
        name,
        id,
        { data: session.data, s, ui, persist, render, toast },
        options.target || (name === "assign-asset" && ui.shelf ? ui.assetTarget : undefined),
      );
    if (["attach-repo", "edit-repo", "detach-repo"].includes(name)) {
      const target = s && (name === "attach-repo" ? entity(s, id) : entity(s, ui.selected));
      if (!s || !target || isPerson(target)) throw Error("Select a society, organization or team first.");
      const list = target.resources || [];
      if (name === "detach-repo") {
        target.resources = list.filter((r) => r.id !== id);
        if (!target.resources.length) delete target.resources;
        persist();
        render();
        return toast("Removed repository.");
      }
      const existing = name === "edit-repo" ? list.find((r) => r.id === id) : undefined;
      return openRepoResourceForm(
        target,
        existing,
        (next) => {
          const rest = (target.resources || []).filter((r) => r.id !== existing?.id && r.id !== next.id);
          target.resources = [...rest, next];
          persist();
          render();
          toast((existing ? "Updated " : "Attached ") + next.name + ".");
        },
        existing
          ? () => {
              target.resources = (target.resources || []).filter((r) => r.id !== existing.id);
              if (!target.resources.length) delete target.resources;
              persist();
              render();
              toast("Removed " + existing.name + ".");
            }
          : null,
      );
    }
    if (/^(new|edit)-/.test(name)) {
      ui.shelf = false;
      ui.connectTarget = options.target;
      ui.dropPosition = options.position;
      ui.pendingPort = null;
      ui.navOpen = false;
      render();
      edit(name, id);
      return;
    }
    switch (name) {
      case "reopen-folder": {
        const folder = session.folderState;
        if (!folder?.society) return;
        delete session.data.dismissedFolders?.[folder.key];
        session.folderId = restoreFolder(folder, session.data, toast).s?.id ?? "";
        return action("open-society", session.folderId);
      }
      case "summit-replay":
        return openReplay(society, persist);
      case "tool":
        if (id === "select" || id === "pan") ui.tool = id;
        ui.pendingPort = null;
        render();
        break;
      case "outline":
        ui.outline = !ui.outline;
        saveView(ui);
        render(true);
        break;
      case "set-behavior": {
        const project = current();
        if ((project.behavior ?? "") === id) break;
        setBehavior(project, id || undefined);
        persist();
        toast((behaviors.choices.find(([ref]) => ref === id)?.[1] ?? "Default behavior") + " now runs " + project.name + ".");
        break;
      }
      case "live-run": {
        if (!ui.folder || !hasLocalLauncher()) break;
        const open = !ui.liveRunOpen;
        if (open) {
          const wasEditing = !!ui.worldBuilderOpen;
          Object.assign(ui, {
            shelf: false,
            sessionActivityOpen: false,
            returnSessionActivity: false,
            inspectorOpen: false,
            mobileInspector: false,
            worldBuilderOpen: false,
            liveRunOpen: true,
          });
          if (wasEditing) {
            window.dispatchEvent(new CustomEvent("noopolis:world-mode", { detail: { mode: "live" } }));
            window.dispatchEvent(new CustomEvent("noopolis:live-playback", { detail: { action: "resume-from-edit" } }));
          }
        } else {
          ui.liveRunOpen = false;
        }
        render(true);
        break;
      }
      case "world-mode":
      case "world-builder": {
        const open = name === "world-mode" ? id === "edit" : !ui.worldBuilderOpen;
        if (open === !!ui.worldBuilderOpen) break;
        if (open) {
          Object.assign(ui, { shelf: false, sessionActivityOpen: false, returnSessionActivity: false, inspectorOpen: false, mobileInspector: false, liveRunOpen: false, worldBuilderOpen: true });
        } else {
          ui.worldBuilderOpen = false;
        }
        window.dispatchEvent(new CustomEvent("noopolis:world-mode", { detail: { mode: open ? "edit" : "live" } }));
        window.dispatchEvent(new CustomEvent("noopolis:live-playback", { detail: { action: open ? "pause-for-edit" : "resume-from-edit" } }));
        render(true);
        break;
      }
      case "close-inspector": {
        const wasEditing = !!ui.worldBuilderOpen;
        const restoreActivity = !!ui.inspectorOpen && !!ui.returnSessionActivity;
        Object.assign(ui, {
          inspectorOpen: false,
          mobileInspector: false,
          sessionActivityOpen: restoreActivity,
          returnSessionActivity: false,
          worldBuilderOpen: false,
          liveRunOpen: false,
        });
        if (wasEditing) {
          window.dispatchEvent(new CustomEvent("noopolis:world-mode", { detail: { mode: "live" } }));
          window.dispatchEvent(new CustomEvent("noopolis:live-playback", { detail: { action: "resume-from-edit" } }));
        }
        render(restoreActivity);
        break;
      }
      case "simulation-settings":
        return editSimulation(current(), persist);
      case "remove-world-package":
      case "world-package": {
        const project = current();
        (name === "world-package" ? installWorldPackage : removeTransportPackage)(project, id);
        Object.assign(ui, { selected: project.rootGroupId || project.id, tab: "simulation", inspectorOpen: true, mobileInspector: true, shelf: false, sessionActivityOpen: false, returnSessionActivity: false, worldBuilderOpen: false });
        persist();
        if (session.page === "library") navigate("map");
        break;
      }
      case "project-settings": {
        const project = current();
        ui.navOpen = false;
        select(project.rootGroupId || project.id, true);
        break;
      }
      case "app-settings":
        await import("./SettingsDialog.tsx").then((mod) => mod.openSettingsDialog(id === "providers" || id === "memory" ? id : "general"));
        break;
      case "theme":
        toggleTheme();
        render();
        break;
      case "nav":
        ui.navOpen = !ui.navOpen;
        render();
        break;
      case "starter":
        return showStarter(id, ui, render, app);
      case "starter-type":
        ui.starterType = id;
        render();
        break;
      case "start-project":
        if (session.page === "home") return action("starter", "welcome");
        navigate("home");
        break;
      case "start-template":
      case "use-society": {
        const preset = projectTemplates(session.data).find((p) => p.id === id);
        if (!preset) throw Error("Choose a project preset.");
        const create = (template: typeof preset): void =>
          openNew(projectFromTemplate(template, availableProjectName(session.data, template.name)));
        create(preset);
        break;
      }
      case "group-palette":
      case "shelf":
        ui.sessionActivityOpen = false;
        ui.returnSessionActivity = false;
        ui.worldBuilderOpen = false;
        ui.liveRunOpen = false;
        return togglePalette(name, id, options.assetTarget === undefined ? {} : { assetTarget: options.assetTarget }, ui, app, render);
      case "access": {
        const project = current(), agent = entity(project, ui.selected);
        if (!agent || !isPerson(agent)) throw Error("Choose an agent.");
        changeAccess(project, agent, id, options.key ?? "", !!options.enabled);
        persist();
        break;
      }
      case "tool-context": {
        const project = current(), agent = entity(project, ui.selected);
        try { setToolContext(project, agent && isPerson(agent) ? agent : undefined, id); }
        catch (error) { render(); throw error; }
        persist();
        break;
      }
      case "open-society":
        return openProject(session.data.societies.find((project) => project.id === id));
      case "configure-node": {
        if (!s || !n) break;
        return action("edit-" + kind(s, n), id);
      }
      case "select":
        if (!options.pane && session.graph?.follow(id)) break;
        select(id, true);
        break;
      case "follow-agent":
        if (session.graph?.followAgent(id, options.label)) break;
        select(id, true);
        break;
      case "visit-place":
        if (session.graph?.visitPlace(id)) break;
        select(id, true);
        break;
      case "focus": {
        const project = current();
        if (session.page !== "map") ui.view = "map";
        Object.assign(ui, { orbitMembers: false, orbitPage: 0, orbitPan: { x: 0, y: 0 } });
        ui.focus = id === project.rootGroupId ? project.id : id;
        ui.zoom = 1;
        ui.autoFit = true;
        select(id);
        if (session.page !== "map") navigate("map");
        break;
      }
      case "up": {
        const project = current(), parent = project.teams.find((t) => t.id === ui.focus)?.parentId;
        ui.focus = parent && parent !== project.rootGroupId ? parent : project.id;
        ui.zoom = 1;
        ui.autoFit = true;
        select(ui.focus);
        break;
      }
      case "tab":
        if (isTab(id)) ui.tab = id;
        render();
        break;
      case "view": {
        const project = current();
        ui.pendingPort = null;
        if (isView(id)) ui.view = id;
        const url = new URL(location.href);
        url.hash = id === "3d" ? sceneHash(project, ui.focus) : id === "split" ? "split" : "2d";
        if (ui.focus !== project.id) url.searchParams.set("place", ui.focus);
        else url.searchParams.delete("place");
        history.replaceState(null, "", url);
        saveView(ui);
        render();
        break;
      }
      case "zoom-in":
      case "zoom-out":
        session.graph?.zoom(name === "zoom-in" ? 0.15 : -0.15, options.pane);
        break;
      case "fit":
        session.graph?.fit(options.pane);
        break;
      case "preset-tab":
      case "favourite":
      case "use-template":
      case "remove-agent":
      case "remove-template": {
        const group = n && !isPerson(n) ? n : undefined;
        return presetAction(name, id, { data: session.data, s, n: group, ui, persist, toast, render, navigate, writeLibrary }, placement(options));
      }
      case "export":
      case "send-github":
      case "delete-project":
      case "open-folder":
      case "import":
      case "memory-file":
      case "save-folder":
        return fileAction(name, id, {
          data: session.data,
          s,
          n,
          ui,
          dialog,
          render,
          openProject,
          persist,
          toast,
          removeProject,
          setFolder: (folder) => {
            session.folderState = folder;
          },
        });
    }
  }
  return action;
}
