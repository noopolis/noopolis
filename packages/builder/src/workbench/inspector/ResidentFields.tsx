// The Profile fields of a new resident in the V33 flow (Design-Board v33-desktop-addpersonprofile): name, job, home,
// workplace, look, traits, goal, story and standing instructions, each saved to the draft as it changes. Mind, memory,
// routine and ties open in the resident's full profile once they are added.
import * as React from "react";
import { livesAt, workPlaces, worksAt, type Society } from "@noopolis/model";
import { BodyLookPicker, type AgentDraft, type ViewState } from "../shared/index.ts";
import { changeAgent, confirmDraft } from "./draft-actions.ts";
import { LiveText } from "./draft-fields.tsx";

const NO_WORK = "";

export function ResidentFields({ s, ui, draft }: { s: Society; ui: ViewState; draft: AgentDraft }): React.JSX.Element | null {
  const person = s.people.find((p) => p.id === draft.id);
  if (!person) return null;
  const text = (key: "goal" | "story" | "instructions", label: string, multiline = false): React.JSX.Element =>
    <label className={"v33-field" + (multiline ? " is-wide" : "")}><small>{label}</small>
      <LiveText id={"draft-resident-" + key} label={label} value={person[key]} multiline={multiline} onEnter={() => confirmDraft(ui)}
        onType={(value) => changeAgent(draft, (p) => { p[key] = value; }, false)} /></label>;
  const work = worksAt(s, person);
  return <div className="v33-fields" role="group" aria-label="Profile">
    <label className="v33-field"><small>Name</small>
      <LiveText id="draft-resident-name" label="Name" value={person.name} required onEnter={() => confirmDraft(ui)}
        onType={(name) => changeAgent(draft, (p) => { p.name = name; }, false)} /></label>
    <label className="v33-field"><small>Job</small>
      <LiveText id="draft-resident-role" label="Job" value={person.role} placeholder="Baker, nurse, student" onEnter={() => confirmDraft(ui)}
        onType={(role) => changeAgent(draft, (p) => { p.role = role; }, false)} /></label>
    <div className="v33-field"><small>Home</small><b className="t-clip">{livesAt(s, person)?.name ?? "Chosen by the city"}</b></div>
    <label className="v33-field"><small>Workplace</small>
      <select aria-label="Workplace" value={work?.id ?? NO_WORK}
        onChange={(event) => changeAgent(draft, (p) => { p.work = event.target.value || null; }, true)}>
        <option value={NO_WORK}>No workplace</option>
        {workPlaces(s).map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
      </select></label>
    <label className="v33-field is-wide"><small>Look</small>
      <BodyLookPicker id="draft-resident-look" value={person.bodyLook}
        onChange={(look) => changeAgent(draft, (p) => { if (look) p.bodyLook = look; else delete p.bodyLook; }, false)} /></label>
    {(person.traits?.length ?? 0) > 0 && <div className="v33-field is-wide"><small>Traits</small>
      <span className="v33-tags">{person.traits?.map((trait) => <span key={trait}>{trait}</span>)}</span></div>}
    {text("goal", "Goal", true)}
    {text("story", "Story")}
    {text("instructions", "Standing instructions")}
  </div>;
}
