// The action dispatcher: every data-action click, canvas drop and key lands here and is routed to the
// workbench feature that owns it.
import { entity, isPerson, kind, repairLeads, restoreSociety, sceneHash, setBehavior, setToolContext, type Society } from "@noopolis/model";
import { toggleTheme } from "@noopolis/ui";
import { behaviors } from "../worlds/contract/index.ts";
import { availableProjectName, portableItems, projectFromTemplate, projectTemplates, societyPreset } from "../simulation/catalog/index.ts";
import { hasLocalLauncher, restoreFolder } from "../simulation/export/index.ts";
import { installWorldPackage, removeTransportPackage } from "../simulation/world/index.ts";
import { togglePalette } from "../workbench/editor/index.ts";
import { showStarter } from "../workbench/home/index.ts";
import { changeAccess, createEditing, editPersonalTransport, editSimulation, placingOf } from "../workbench/inspector/index.ts";
import { catalogAction, presetAction, saveAgent, useLibraryItem, type UseOptions } from "../workbench/library/index.ts";
import { closeWorldBuilder, moveInside, notifyWorldMode, openSidebar, openUrl, setProjectEditor, type CanvasView, type InspectorTab } from "../workbench/shared/index.ts";
import { openReplay } from "../workbench/timeline/index.ts";
import { fileAction } from "./file-actions.ts";
import type { ProjectActions } from "./project-actions.ts";
import { saveView } from "./page-state.ts";
import type { ActionOptions, Dispatch, Shell } from "./shell.ts";

const views: readonly string[] = ["map", "3d", "split"];
const tabs: readonly string[] = ["about", "live", "look", "relations", "tools", "simulation", "routine", "memory", "memories", "talk", "phone", "place", "members",
  "dynamics"];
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
  setProjectEditor(function edit(change, { redraw = false, undo = false }) {
    const s = current(), before = undo ? structuredClone(s) : undefined;
    const note = change(s);
    repairLeads(s);
    if (ui.selected && !entity(s, ui.selected)) Object.assign(ui, { selected: s.id, focus: s.id, tab: "about" });
    const settled = writeChanges(s, true, redraw);
    render(!redraw);
    const said = [note, settled].filter(Boolean).join(" ");
    if (said) toast(said, before && (() => edit((society) => { restoreSociety(society, before); return "Undone."; }, { redraw: true })));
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
    if (["assign-asset", "add-bundle", "save-place-template", "detach-asset", "create-asset", "configure-asset"].includes(name))
      return catalogAction(
        name,
        id,
        { data: session.data, s, ui, persist, render, toast },
        options.target || (name === "assign-asset" && ui.shelf ? ui.assetTarget : undefined),
      );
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
        ui.outline = !(ui.outline ?? !!current().dynamics);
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
          closeWorldBuilder(ui);
          Object.assign(ui, { shelf: false, sessionActivityOpen: false, inspectorOpen: false, mobileInspector: false, liveRunOpen: true, chatOpen: null });
        } else {
          ui.liveRunOpen = false;
        }
        render(true);
        break;
      }
      case "world-mode":
      case "world-builder": {
        const open = name === "world-mode" ? id === "edit" : !ui.worldBuilderOpen;
        if (open && options.tab) ui.worldBuilderTab = options.tab;
        if (open === !!ui.worldBuilderOpen) {
          if (open && options.tab) render(true);
          break;
        }
        if (open) {
          Object.assign(ui, { shelf: false, sessionActivityOpen: false, inspectorOpen: false, mobileInspector: false, liveRunOpen: false, worldBuilderOpen: true });
        } else {
          ui.worldBuilderOpen = false;
        }
        notifyWorldMode(open);
        render(true);
        break;
      }
      // A place's chat window: the Chat control opens it for its group, again closes it. It shares the world's right side
      // with the Live Run drawer and inspector sheet, so opening chat closes them.
      case "chat": {
        ui.chatOpen = id && ui.chatOpen !== id ? id : null;
        if (ui.chatOpen) Object.assign(ui, { liveRunOpen: false, inspectorOpen: false, mobileInspector: false });
        render(true);
        break;
      }
      case "close-chat":
        ui.chatOpen = null;
        render(true);
        break;
      case "close-inspector": {
        closeWorldBuilder(ui);
        Object.assign(ui, { inspectorOpen: false, mobileInspector: false, liveRunOpen: false, inside: null });
        render(!!ui.sessionActivityOpen);
        break;
      }
      case "simulation-settings":
        return editSimulation(current(), persist);
      case "personal-transport-settings":
        return editPersonalTransport(current(), persist);
      case "remove-world-package":
      case "world-package": {
        const project = current();
        (name === "world-package" ? installWorldPackage : removeTransportPackage)(project, id);
        openSidebar(ui);
        Object.assign(ui, { selected: project.rootGroupId || project.id, tab: "simulation", mobileInspector: true, sessionActivityOpen: false });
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
        const preset = societyPreset(id) ?? projectTemplates(session.data).find((p) => p.id === id);
        if (!preset) throw Error("Choose a project preset.");
        const create = (template: typeof preset): void =>
          openNew(projectFromTemplate(template, availableProjectName(session.data, options.name || template.name)));
        create(preset);
        break;
      }
      case "government":
        Object.assign(ui, { shelf: false, inspectorOpen: false, mobileInspector: false, sessionActivityOpen: false, worldBuilderOpen: false,
          liveRunOpen: false, governmentOpen: true, governmentStart: id || "start" });
        if (session.page !== "map") navigate("map");
        else render(true);
        break;
      case "close-government":
        ui.governmentOpen = false;
        render(true);
        break;
      case "group-palette":
      case "shelf":
        // A Build category opens the Add panel on its own tab, even when the panel is already open.
        if (name === "shelf" && options.tab) Object.assign(ui, { paletteTab: options.tab, shelf: false });
        ui.sessionActivityOpen = false;
        ui.worldBuilderOpen = false;
        ui.liveRunOpen = false;
        ui.governmentOpen = false;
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
        if (!options.pane && !options.tab && session.graph?.follow(id)) break;
        select(id, true);
        if (options.tab && isTab(options.tab)) { ui.tab = options.tab; render(); }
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
      case "choose-place": {
        // A group's Place tab: start or stop choosing its building on the map.
        const team = current().teams.find((group) => group.id === id);
        ui.placing = ui.placing?.id === id || !team ? null : placingOf(current(), team);
        render(true);
        break;
      }
      case "tab":
        if (isTab(id)) ui.tab = id;
        render();
        break;
      case "inside":
        if (id.startsWith("enter:")) select(id.slice(6), true);
        moveInside(ui, id);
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
