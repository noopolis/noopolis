// The short step a new agent starts from: a name fitting the city, a role fitting its group and how it looks in the
// world, prefilled and already on the map and the canvas. It shows on its own in the sidebar, or inline in a group's
// Members tab; everything else is set in the agent's profile tabs afterwards.
import * as React from "react";
import { isSimulation, type Society } from "@noopolis/model";
import { robotFaces } from "@noopolis/ui";
import { Card, PanelBody, Row } from "@noopolis/ui/react";
import { BodyLookPicker, ModelPortrait, type AgentDraft, type ViewState } from "../shared/index.ts";
import { changeAgent, confirmDraft } from "./draft-actions.ts";
import { DraftFoot, LiveText, useDraftLeave } from "./draft-fields.tsx";

/** The name, role and look of a new agent, each saved as it changes. */
export function AgentStep({ s, ui, draft }: { s: Society; ui: ViewState; draft: AgentDraft }): React.JSX.Element | null {
  useDraftLeave(ui);
  const person = s.people.find((p) => p.id === draft.id);
  if (!person) return null;
  const id = "draft-agent-" + (draft.inline ? "inline-" : "");
  return <Card className="agent-step">
    <Row label={robotFaces && !isSimulation(s) ? "Call sign" : "Name"} htmlFor={id + "name"}>
      <LiveText id={id + "name"} label="Name" value={person.name} required onEnter={() => confirmDraft(ui)}
        onType={(name) => changeAgent(draft, (p) => { p.name = name; }, false)} />
    </Row>
    <Row label="Role" htmlFor={id + "role"}>
      <LiveText id={id + "role"} label="Role" value={person.role} placeholder="Baker, student, lead editor…" onEnter={() => confirmDraft(ui)}
        onType={(role) => changeAgent(draft, (p) => { p.role = role; }, false)} />
    </Row>
    {isSimulation(s) && <Row label="Look" htmlFor={id + "look"} hint="World mix lets the city pick a look that fits.">
      <span className="insp-body-look">
        {person.bodyLook && <ModelPortrait art={{ kind: "look", look: person.bodyLook }} />}
        <BodyLookPicker id={id + "look"} value={person.bodyLook}
          onChange={(look) => changeAgent(draft, (p) => { if (look) p.bodyLook = look; else delete p.bodyLook; }, false)} />
      </span>
    </Row>}
  </Card>;
}

/** A new agent set up on its own in the sidebar; Add opens its profile. */
export function NewAgentPanel({ s, ui, draft }: { s: Society; ui: ViewState; draft: AgentDraft }): React.JSX.Element {
  const group = s.teams.find((team) => team.id === draft.group);
  return <PanelBody label="New agent" foot={<DraftFoot ui={ui} add="Add agent" />}>
    {group && <p className="draft-hint">Joins <b>{group.name}</b>. Their goal, story and mind are set in their profile next.</p>}
    <AgentStep s={s} ui={ui} draft={draft} />
  </PanelBody>;
}
