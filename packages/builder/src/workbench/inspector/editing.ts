// The new- and edit- actions: a new group or agent goes into the project at once and opens its setup in the sidebar;
// groups and agents are edited in their sidebar tabs; the project settings, relationships and trips open their forms.
// And the world actions: apply a world preset (layout and skin together), a skin (looks only) or a layout, each to the
// chosen group or the project.
import {
  applyBlueprint, chosenSkin, civicPlaces, entity, isCivicPlaceKind, kind, ownLayout, repairLeads, sceneHash, setLayout, setSkin, teamFields,
  uid, type GraphNode, type Person, type Relation, type Society, type Team,
} from "@noopolis/model";
import { blueprints, layouts, skins } from "../../worlds/contract/index.ts";
import { confirmChange, editProject, pageUrl, sceneUrl, type ViewState } from "../shared/index.ts";
import { confirmDraft } from "./draft-actions.ts";
import { addPerson } from "./GroupMembers.tsx";
import { placingOf, startGroup } from "./group-draft.ts";
import { projectForm } from "./project-form.tsx";
import { relationForm } from "./relation-form.tsx";
import { tripForm } from "./Routine.tsx";
import { applyWorldEdit, districtWorldBlocked } from "./world-edit.ts";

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
  // A civic place added from the Add dock: where it was dropped, opened in the sidebar.
  function added(team: Team): void {
    const dropped = ui.dropPosition?.(team);
    if (dropped) team.position = dropped;
    else ui.autoFit = true;
    Object.assign(ui, { selected: team.id, tab: "about" });
    persist();
    toast(team.name + " added.");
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
        added(team);
        break;
      }
      case "edit-society": {
        projectForm(s, ({ name, description, prompt, landscape, world }) => {
          const root = s.teams.find((team) => team.id === s.rootGroupId);
          changeWorld(s, root ?? s, () => applyWorldEdit(s, s, world));
          Object.assign(s, { name, description });
          if (landscape !== undefined) s.cityLandscape = landscape;
          if (root) Object.assign(root, { name, description, prompt });
          else s.prompt = prompt;
          persist();
        });
        break;
      }
      case "edit-team": {
        // A group is edited in its sidebar tabs; the project's own group opens the project settings.
        if (!n || kind(s, n) !== "team") return;
        if (n.id === s.rootGroupId) return edit("edit-society", s.id);
        Object.assign(ui, { selected: n.id, tab: "about", inspectorOpen: true });
        persist();
        break;
      }
      case "new-team": {
        // The new group is in the project at once, on the map and the canvas; the sidebar sets it up.
        if (ui.draft) confirmDraft(ui);
        const parent = n && kind(s, n) === "team" ? n.id : s.teams.some((team) => team.id === ui.focus) ? ui.focus : s.rootGroupId || null;
        const { team, draft } = startGroup(s, { parent, building: mapBuildingIndex(ui.connectTarget) ?? mapBuildingIndex(id),
          type: /^type\/(\w+)$/.exec(ui.connectTarget ?? "")?.[1], back: { selected: ui.selected, tab: ui.tab } });
        const dropped = ui.dropPosition?.(team);
        if (dropped) team.position = dropped;
        else ui.autoFit = true;
        Object.assign(ui, { draft, placing: placingOf(s, team), selected: team.id, tab: "about", inspectorOpen: true, mobileInspector: true });
        persist();
        break;
      }
      case "new-person": {
        // A new agent starts from its short step (name, role, look) in the sidebar, already in its group.
        const parent = n ? (n.id === s.id ? s.rootGroupId || null : n.id) : selectedParent();
        addPerson(ui, s.teams.some((team) => team.id === parent) ? parent : null, false);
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
