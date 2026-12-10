// Saving a project agent to My library, exporting My library, and using a Library entry: start a project
// from it, or add it to the open project.
import * as React from "react";
import { agentDefinition, isAssetKind, uid, validateSociety, type LibraryDefinition, type Person, type Position, type Society } from "@noopolis/model";
import {
  availableProjectName, blankProject, captureTemplate, copyProject, personalLibrary, presetParent, projectRoot,
  type LibraryItem, type LibraryWorkspace, type SavedAgent,
} from "../../simulation/catalog/index.ts";
import { saveDownload } from "../../simulation/export/index.ts";
import { Field } from "@noopolis/ui/react";
import { modal, type BuilderPage, type ViewState } from "../shared/index.ts";
import { catalogAction } from "./asset-actions.tsx";
import type { LibraryStore } from "./library-store.ts";
import { presetAction } from "./preset-actions.tsx";

export function saveAgent(data: LibraryWorkspace, project: Society, node: Person): LibraryWorkspace {
  const source = project.id + "/" + node.id;
  const id = data.savedAgents.find((a) => a.source === source)?.id || "profile:" + source;
  const item: SavedAgent = { id, source, name: node.name, kind: "agent", description: node.role, definition: agentDefinition(node) };
  return { ...data, savedAgents: [...data.savedAgents.filter((a) => a.source !== source), item] };
}

export function exportLibrary(data: LibraryWorkspace): void {
  modal("Export my library", <Field title="Library name" name="name" value="My library" required />, "Download JSON", (form) => {
    const index = personalLibrary(data, String(form.get("name")));
    saveDownload(index.id + ".library.json", JSON.stringify(index, null, 2) + "\n", "application/json");
  });
}

/** Adds a Library agent to a project, its loadout (items, outfit, bank settings) included. */
export function addAgent(project: Society, profile: Person, parent: string | null, point?: Position): Person {
  const agent: Person = { ...structuredClone(profile), id: uid(profile.name), teamIds: parent ? [parent] : [] };
  if (point && !parent) agent.position = point;
  const people = [...project.people, agent];
  validateSociety({ ...project, people });
  project.people = people;
  return agent;
}

// Where a dropped or chosen entry goes.
export interface UseOptions { target?: string; drop?: boolean; parent?: string | null; point?: Position }

export interface UseContext {
  getData: () => LibraryWorkspace;
  getProject: () => Society | null | undefined;
  libraries: LibraryStore;
  ui: ViewState;
  openNew: (project: Society) => void;
  navigate: (page: BuilderPage) => void;
  persist: (dirty?: boolean) => void;
  render: () => void;
  toast: (message: string, undo?: () => void) => void;
  select: (id: string, reveal?: boolean) => void;
}

const designOf = (definition: LibraryDefinition | undefined): Society => {
  if (definition && "society" in definition) return definition.society;
  throw Error("This entry has no design.");
};

export async function useLibraryItem(item: LibraryItem, name: string, options: UseOptions, context: UseContext): Promise<void> {
  const { getData, getProject, libraries, ui, openNew, navigate, persist, render, toast, select } = context;
  const before = location.href;
  const definition = item.shared ? await libraries.resolve(item.id) : item.definition;
  if (before !== location.href) return;
  const data = getData(), project = getProject();
  const agentProfile = definition && "agent" in definition ? definition.agent : undefined;
  if (name === "start-template") {
    if (item.kind === "agent" && agentProfile) {
      const team = blankProject(availableProjectName(data, agentProfile.name + " team"), "team");
      const agent = addAgent(team, agentProfile, team.rootGroupId ?? null);
      openNew(team);
      select(agent.id, true);
    } else {
      const copy = copyProject(designOf(definition), availableProjectName(data, designOf(definition).name));
      projectRoot(copy).name = copy.name;
      openNew(validateSociety(copy));
    }
    return;
  }
  if (!project) throw Error("Choose a project to add this entry.");
  const ctx = { data, s: project, ui, persist, render, toast, navigate };
  if (isAssetKind(item.kind)) {
    const asset = definition && "asset" in definition ? { ...definition.asset, id: item.id } : undefined;
    return catalogAction("assign-asset", asset?.id, ctx, options.target ?? (ui.shelf ? ui.assetTarget : undefined), asset);
  }
  if (item.kind === "agent" && agentProfile) {
    const parent = (options.drop ? options.parent : presetParent(project, ui)) || project.rootGroupId || null;
    const agent = addAgent(project, agentProfile, parent, options.point);
    Object.assign(ui, { selected: agent.id, tab: "about", shelf: false, autoFit: true, reveal: agent.id });
    persist();
    if (ui.page !== "map") navigate("map");
    select(agent.id, true);
    toast(agent.name + " added to " + (project.teams.find((t) => t.id === parent)?.name || project.name) + ".");
    return;
  }
  const design = designOf(definition);
  const template = captureTemplate(design, projectRoot(design));
  return presetAction("use-template", item.id, ctx, { ...options, template });
}
