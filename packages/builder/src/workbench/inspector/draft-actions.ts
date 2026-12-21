// What the setup panels do with a draft: change it live, confirm it or cancel it. Each change goes through editProject,
// so the map and the canvas draw it at once; typing a name redraws only the canvas until the draft is confirmed.
import { type Person, type Society, type Team } from "@noopolis/model";
import { editProject, fitRoles, type AgentDraft, type Draft, type GroupDraft, type ViewState } from "../shared/index.ts";
import { dropAgent } from "./agent-draft.ts";
import { dropGroup, placingOf } from "./group-draft.ts";

/** The new group or agent a draft adds, if it is still in the project. */
export const draftNode = (s: Society, draft: Draft): Team | Person | undefined =>
  draft.kind === "group" ? s.teams.find((team) => team.id === draft.id) : s.people.find((person) => person.id === draft.id);

/** Changes the group a draft adds; `redraw` draws the map again, else only the canvas follows until it is confirmed. */
export function changeGroup(ui: ViewState, draft: GroupDraft, change: (s: Society, team: Team) => void, redraw: boolean): void {
  if (!redraw) draft.stale = true;
  editProject((s) => {
    const team = s.teams.find((group) => group.id === draft.id);
    if (!team) throw Error("This new group is no longer in the project.");
    change(s, team);
    // A new type may change how its building is chosen, a new name or building what its people do.
    ui.placing = placingOf(s, team);
    fitRoles(s, team, draft.people);
    if (redraw) draft.stale = false;
  }, { redraw });
}

/** Changes the agent a draft adds, as `changeGroup` does. */
export function changeAgent(draft: AgentDraft, change: (person: Person) => void, redraw: boolean): void {
  if (!redraw) draft.stale = true;
  editProject((s) => {
    const person = s.people.find((p) => p.id === draft.id);
    if (!person) throw Error("This new agent is no longer in the project.");
    change(person);
    if (redraw) draft.stale = false;
  }, { redraw });
}

/** Keeps what a draft added: the sidebar opens it (a group's Overview, an agent's Profile, or back to the Members tab
 *  it was added from). */
export function confirmDraft(ui: ViewState): void {
  const draft = ui.draft;
  if (!draft) return;
  Object.assign(ui, { draft: null, placing: null });
  if (draft.kind === "agent" && draft.inline) Object.assign(ui, { selected: draft.group, tab: "members" });
  else Object.assign(ui, { selected: draft.id, tab: "about" });
  editProject((s) => {
    const node = draftNode(s, draft);
    if (!node) return;
    const group = draft.kind === "agent" ? s.teams.find((team) => team.id === draft.group) : undefined;
    return node.name + (group ? " joins " + group.name + "." : " added.");
  }, { redraw: draft.stale });
}

/** Takes out what a draft added and goes back to what the sidebar showed before. */
export function cancelDraft(ui: ViewState): void {
  const draft = ui.draft;
  if (!draft) return;
  Object.assign(ui, { draft: null, placing: null, selected: draft.back.selected, tab: draft.back.tab ?? "about" });
  if (draft.back.mobile !== undefined) ui.mobileInspector = draft.back.mobile;
  editProject((s) => {
    if (draft.kind === "group") dropGroup(s, draft);
    else dropAgent(s, draft);
  }, { redraw: true });
}
