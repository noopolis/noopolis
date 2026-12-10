// The new- and edit- actions, which open the forms and save what they return, and the world actions: apply a world
// preset (layout and skin together), a skin (looks only) or a layout, each to the chosen group or the project.
import {
  applyBlueprint, chosenSkin, civicPlaces, dropNode, entity, isCivicPlaceKind, kind, ownLayout, repairLeads, sceneHash, setLayout, setSkin, teamFields,
  uid, type GraphNode, type Person, type Relation, type Society, type Team,
} from "@noopolis/model";
import { blueprints, layouts, skins } from "../../worlds/contract/index.ts";
import { confirmChange, editProject, pageUrl, sceneUrl, type ViewState } from "../shared/index.ts";
import { relationForm, societyForm, teamForm } from "./forms.tsx";
import { tripForm } from "./Routine.tsx";
import { agentForm, startingPeople } from "./agent-form.tsx";
import { applyWorldEdit, districtWorldBlocked, saveGroup } from "./world-edit.ts";

export interface EditingContext {
  society: () => Society;
  ui: ViewState;
  persist: () => void;
  toast: (message: string) => void;
  // Follows a page link in this tab.
  open: (href: string) => void;
}

const isPerson = (n: GraphNode | undefined): n is Person => !!n && "teamIds" in n;
// The map building a new group was asked for from the world ("map/<index>"), if any.
const mapBuildingIndex = (target: string | undefined): number | undefined =>
  /^map\/\d+$/.test(target ?? "") ? Number(target?.slice(4)) : undefined;

export function createEditing({ society, ui, persist, toast, open }: EditingContext) {
  function focusAfterWorldChange(s: Society, node: GraphNode): void {
    if (ui.page !== "map") return;
    ui.focus = node.id === s.rootGroupId ? s.id : node.id;
    Object.assign(ui, {
      view: ui.view === "split" ? "split" : "3d",
      zoom: 1,
      orbitPan: { x: 0, y: 0 },
      cityPlan: false,
      buildingFloor: null,
      buildingRoom: null,
    });
    history.replaceState(null, "", sceneUrl(ui.focus === s.id ? null : ui.focus, sceneHash(s, ui.focus)));
  }
  // Each world change edits one axis (or applies a preset), then refocuses the scene it changed.
  function changeWorld(s: Society, node: GraphNode, change: () => void): void {
    const before = [chosenSkin(s, node), ownLayout(s, node)].join("/");
    change();
    if ([chosenSkin(s, node), ownLayout(s, node)].join("/") !== before) focusAfterWorldChange(s, node);
  }
  function selectedParent(): string | null {
    const s = society(),
      n = entity(s, ui.selected);
    if (n && kind(s, n) === "team") return n.id;
    return ui.focus !== s.id ? ui.focus : s.rootGroupId || null;
  }
  function saved(node: Team | Person, previous: Team | Person | null): void {
    const s = society();
    if (previous) {
      if (isPerson(node) && node.toolContext && !node.teamIds.includes(node.toolContext)) node.toolContext = "@none";
      const moved = isPerson(node) && isPerson(previous)
        ? node.teamIds[0] !== previous.teamIds[0]
        : "parentId" in node && "parentId" in previous && node.parentId !== previous.parentId;
      if (moved) delete node.position;
    }
    const dropped = !previous && ui.dropPosition ? ui.dropPosition(node) : undefined;
    if (dropped) node.position = dropped;
    if (node.id === s.rootGroupId) Object.assign(s, { name: node.name, description: "description" in node ? node.description : undefined });
    repairLeads(s);
    ui.selected = node.id;
    ui.tab = "about";
    if (!previous && !ui.dropPosition) ui.autoFit = true;
    persist();
    toast(previous ? "Changes saved." : node.name + " added.");
  }

  function addPerson(person: Person): void {
    society().people.push(person);
    saved(person, null);
  }
  function saveRelation(edit: Relation, previous: Relation | null): void {
    const s = society(), relation: Relation = { ...previous, ...edit };
    if (previous) s.relations[s.relations.indexOf(previous)] = relation;
    else s.relations.push(relation);
    repairLeads(s);
    ui.selected = relation.from;
    ui.tab = "relations";
    persist();
    toast(previous ? "Changes saved." : "Relationship created.");
  }
  function removeNode(node: Team | Person): void {
    const s = society();
    confirmChange(
      "Remove " + node.name + "?",
      kind(s, node) === "team"
        ? "Its members move up one level. Its own relationships will be removed."
        : "This removes the agent from every team in this society and removes their relationships.",
      "Remove",
      () => {
        dropNode(s, node);
        ui.focus = s.id;
        ui.selected = s.id;
        ui.tab = "about";
        persist();
      },
    );
  }
  function edit(action: string, id: string, target?: string): void {
    const s = society(),
      n = entity(s, id);
    switch (action) {
      case "apply-blueprint":
      case "apply-skin":
      case "set-layout": {
        const group = entity(s, target ?? ui.presetParent ?? ui.focus) || s;
        if (isPerson(group)) throw Error("Choose a group to change its world.");
        const blocked = districtWorldBlocked(s, group);
        if (blocked) throw Error(blocked);
        const change = { "apply-blueprint": applyBlueprint, "apply-skin": setSkin, "set-layout": setLayout }[action];
        changeWorld(s, group, () => change(s, group, id));
        ui.shelf = false;
        persist();
        const named = action === "apply-blueprint" ? blueprints.get(id)?.name + " world"
          : action === "apply-skin" ? skins.get(id)?.name + " skin" : layouts.get(id)?.name + " layout";
        toast(named + " applied to " + group.name + ".");
        if (action !== "set-layout" && ui.page === "library") open(sceneUrl(group.id, sceneHash(s, group.id), pageUrl("map")));
        break;
      }
      case "add-place": {
        // A civic place from the Add dock: a workplace of that kind, named in the project's skin.
        if (!isCivicPlaceKind(id)) return;
        const group = entity(s, target ?? ui.presetParent ?? ui.focus);
        const parentId = group && !isPerson(group) && group.id !== s.id ? group.id : s.rootGroupId || null;
        const name = skins.resolve(s).places[id]?.name ?? civicPlaces[id].label;
        const team: Team = { ...teamFields(uid("place"), name, parentId, "gold"), groupType: "Organization", mapSymbol: "office",
          buildingUse: id, description: civicPlaces[id].visitors + " come here; " + civicPlaces[id].staff.toLowerCase() + "s work here." };
        ui.shelf = false;
        s.teams.push(team);
        saved(team, null);
        break;
      }
      case "edit-society": {
        if (s.rootGroupId) return edit("edit-team", s.rootGroupId);
        societyForm(s, (name, description, prompt, cityLandscape, world) => {
          changeWorld(s, s, () => { if (world) applyWorldEdit(s, s, world); });
          Object.assign(s, { name, description, prompt, cityLandscape });
          persist();
        });
        break;
      }
      case "new-team":
      case "edit-team": {
        const t = action === "edit-team" && n && kind(s, n) === "team" ? n as Team : null;
        teamForm(
          s,
          t,
          n && kind(s, n) === "team" ? n.id : s.teams.some((team) => team.id === ui.focus) ? ui.focus : s.rootGroupId || null,
          (v, world, people) => {
            let team: Team | undefined;
            changeWorld(s, t ?? s, () => { team = saveGroup(s, v, t, world); });
            if (team && !t) s.people.push(...startingPeople(s, team, people));
            if (team) saved(team, t);
          },
          () => t && removeNode(t),
          mapBuildingIndex(ui.connectTarget) ?? mapBuildingIndex(id),
        );
        break;
      }
      case "new-person": {
        // A new agent starts from a short form (name, role, look), then opens in the sidebar's Profile tab.
        const parent = n ? (n.id === s.id ? s.rootGroupId || null : n.id) : selectedParent();
        const group = s.teams.find((team) => team.id === parent);
        agentForm(s, group, addPerson);
        break;
      }
      case "edit-person": {
        if (!isPerson(n)) return;
        ui.selected = n.id;
        ui.tab = "about";
        persist();
        break;
      }
      case "new-trip":
      case "edit-trip": {
        const person = entity(s, ui.selected);
        if (!isPerson(person)) return;
        // A trip changes only the run, so the world stays mounted.
        tripForm(person, action === "edit-trip" ? person.trips?.find((t) => t.id === id) : null, () => editProject(() => undefined));
        break;
      }
      case "new-relation":
      case "edit-relation": {
        const r = action === "edit-relation" ? s.relations.find((v) => v.id === id) ?? null : null;
        relationForm(
          s,
          r,
          id || ui.selected,
          (v) => saveRelation(v, r),
          () =>
            confirmChange("Remove relationship?", "Both profiles will lose this relationship.", "Remove", () => {
              s.relations = s.relations.filter((v) => v.id !== id);
              persist();
            }),
          ui.connectTarget,
        );
        break;
      }
    }
  }
  return edit;
}
