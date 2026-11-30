import { assetKinds } from "./catalog.js";
import { catalogAction } from "./catalog-ui.js";
import { uid, validateSociety } from "@noopolis/model";
import { availableProjectName, blankProject, copyProject, projectRoot, captureTemplate, presetParent } from "../simulation/catalog/index.ts";
import { presetAction } from "./preset-actions.js";
import { agentDefinition } from "./library-format.js";
import { createElement } from "react";
import { Field } from "../ui/components.ts";
import { modal } from "../workbench/shared/index.ts";
import { saveDownload } from "../simulation/export/index.ts";
import { personalLibrary } from "./library-items.js";

export function saveAgent(data, project, node) {
  const source = project.id + "/" + node.id;
  const id = data.savedAgents.find((a) => a.source === source)?.id || "profile:" + source;
  const item = { id, source, name: node.name, kind: "agent", description: node.role, definition: agentDefinition(node) };
  return { ...data, savedAgents: [...data.savedAgents.filter((a) => a.source !== source), item] };
}

export function exportLibrary(data) {
  modal("Export my library", createElement(Field, { title: "Library name", name: "name", value: "My library", required: true }), "Download JSON", (form) => {
    const index = personalLibrary(data, form.get("name"));
    saveDownload(index.id + ".library.json", JSON.stringify(index, null, 2) + "\n", "application/json");
  });
}

function addAgent(project, profile, parent, point) {
  const agent = { ...structuredClone(profile), id: uid(profile.name), teamIds: parent ? [parent] : [] };
  if (point && !parent) agent.position = point;
  const people = [...project.people, agent];
  validateSociety({ ...project, people });
  project.people = people;
  return agent;
}

export async function useLibraryItem(item, name, options, context) {
  const { getData, getProject, libraries, ui, openNew, navigate, persist, render, toast, select } = context;
  const before = location.href;
  const definition = item.shared ? await libraries.resolve(item.id) : item.definition;
  if (before !== location.href) return;
  const data = getData(), project = getProject();
  if (name === "start-template") {
    if (item.kind === "agent") {
      const team = blankProject(availableProjectName(data, definition.agent.name + " team"), "team");
      const agent = addAgent(team, definition.agent, team.rootGroupId);
      openNew(team);
      select(agent.id, true);
    } else {
      const copy = copyProject(definition.society, availableProjectName(data, definition.society.name));
      projectRoot(copy).name = copy.name;
      openNew(validateSociety(copy));
    }
    return;
  }
  if (!project) throw Error("Choose a project to add this entry.");
  const ctx = { data, s: project, ui, persist, render, toast, navigate };
  if (Object.hasOwn(assetKinds, item.kind)) {
    const asset = { ...definition.asset, id: item.id };
    return catalogAction("assign-asset", asset.id, ctx, options.target ?? (ui.shelf ? ui.assetTarget : undefined), asset);
  }
  if (item.kind === "agent") {
    const parent = (options.drop ? options.parent : presetParent(project, ui)) || project.rootGroupId || null;
    const agent = addAgent(project, definition.agent, parent, options.point);
    Object.assign(ui, { selected: agent.id, tab: "about", shelf: false, autoFit: true, reveal: agent.id });
    persist();
    if (ui.page !== "map") navigate("map");
    select(agent.id, true);
    toast(agent.name + " added to " + (project.teams.find((t) => t.id === parent)?.name || project.name) + ".");
    return;
  }
  const template = captureTemplate(definition.society, projectRoot(definition.society));
  return presetAction("use-template", item.id, ctx, { ...options, template });
}
