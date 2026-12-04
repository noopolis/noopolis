// The new-, edit- and apply-skin actions: they open the forms and save what they return.
import { chosenSkin, civicPlaces, dropNode, entity, isCivicPlaceKind, kind, nodeLayout, repairLeads, sceneHash, setBehavior, setLayout, setSkin, teamFields, uid, type GraphNode, type Person, type Relation, type Society, type Team } from "@noopolis/model";
import { skins } from "../../worlds/contract/index.ts";
import { confirmChange, pageUrl, personForm, sceneUrl, type ViewState } from "../shared/index.ts";
import { relationForm, societyForm, teamForm, type TeamEdit } from "./forms.tsx";
import { tripForm } from "./Routine.tsx";

export interface EditingContext {
  society: () => Society;
  ui: ViewState;
  persist: () => void;
  toast: (message: string) => void;
  // Follows a page link in this tab.
  open: (href: string) => void;
}

const isPerson = (n: GraphNode | undefined): n is Person => !!n && "teamIds" in n;

// A group edit leaves out the optional fields it clears.
function teamOf(edit: TeamEdit, previous: Team | null): Team {
  const { groupType, mapSymbol, buildingUse, cityDistrict, cityArchitecture, prompt, sceneRenderer, ...base } = edit;
  const team: Team = previous ? { ...previous, ...base } : base;
  const fields = { groupType, mapSymbol, buildingUse, cityDistrict, cityArchitecture, prompt, sceneRenderer };
  for (const key of Object.keys(fields) as (keyof typeof fields)[]) {
    const value = fields[key];
    if (value === undefined) delete team[key];
    else team[key] = value;
  }
  return team;
}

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
  function changeSkin(s: Society, node: GraphNode, skin: string): void {
    if ((chosenSkin(s, node) || "") === skin) return;
    setSkin(s, node, skin);
    focusAfterWorldChange(s, node);
  }
  function changeLayout(s: Society, node: GraphNode, layout: string): void {
    const target = node === s || node.id === s.rootGroupId ? s : node;
    const before = nodeLayout(target) || "";
    if (!layout || before === layout) return;
    setLayout(s, node, layout);
    focusAfterWorldChange(s, node);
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
  function saveTeam(edit: TeamEdit, previous: Team | null): void {
    const s = society(), team = teamOf(edit, previous);
    if (previous) s.teams[s.teams.indexOf(previous)] = team;
    else s.teams.push(team);
    saved(team, previous);
  }
  function savePerson(edit: Person, previous: Person | null): void {
    const s = society(), person: Person = { ...previous, ...edit };
    if (previous) s.people[s.people.indexOf(previous)] = person;
    else s.people.push(person);
    saved(person, previous);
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
      case "apply-skin": {
        const group = entity(s, target ?? ui.presetParent ?? ui.focus) || s;
        if (isPerson(group)) throw Error("Choose a group to apply a visual skin.");
        changeSkin(s, group, id);
        ui.shelf = false;
        persist();
        toast(skins.all.find((skin) => skin.id === id)?.name + " applied to " + group.name + ".");
        if (ui.page === "library") open(sceneUrl(group.id, sceneHash(s, group.id), pageUrl("map")));
        break;
      }
      case "set-layout": {
        const group = entity(s, target ?? ui.presetParent ?? ui.focus) || s;
        if (isPerson(group)) throw Error("Choose a group to change world layout.");
        changeLayout(s, group, id);
        ui.shelf = false;
        persist();
        toast((skins.all.find((skin) => skin.id === id)?.name ?? id) + " layout applied to " + group.name + ".");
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
        societyForm(s, (name, description, prompt, cityLandscape, skin, cityArchitecture, behavior, worldLayout) => {
          changeSkin(s, s, skin);
          if (worldLayout) changeLayout(s, s, worldLayout);
          setBehavior(s, behavior);
          Object.assign(s, { name, description, prompt, cityLandscape, cityArchitecture });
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
          n && kind(s, n) === "team" ? n.id : ui.focus === s.id ? s.rootGroupId || null : ui.focus,
          (v, skin, behavior, worldLayout) => {
            if (t) {
              changeSkin(s, t, skin);
              if (worldLayout) changeLayout(s, t, worldLayout);
              if (behavior !== undefined) setBehavior(s, behavior);
              v.sceneRenderer = t.sceneRenderer;
              if (t.id === s.rootGroupId) {
                Object.assign(s, { cityArchitecture: v.cityArchitecture });
                v.cityArchitecture = undefined;
              }
            } else if (skin) v.sceneRenderer = skin;
            saveTeam(v, t);
          },
          () => t && removeNode(t),
        );
        break;
      }
      case "new-person":
      case "edit-person": {
        const p = action === "edit-person" && isPerson(n) ? n : null,
          parent = action === "new-person" && n ? (n.id === s.id ? s.rootGroupId || null : n.id) : selectedParent();
        personForm(s, p, parent, (v) => savePerson(v, p), () => p && removeNode(p));
        break;
      }
      case "new-trip":
      case "edit-trip": {
        const person = entity(s, ui.selected);
        if (!isPerson(person)) return;
        tripForm(person, action === "edit-trip" ? person.trips?.find((t) => t.id === id) : null, persist);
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
