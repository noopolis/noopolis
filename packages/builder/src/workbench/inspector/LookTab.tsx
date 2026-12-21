// An agent's Look tab: the one place its body is set (how it looks in the world and how it hears), then what it
// wears and carries (outfit, items, bank, networks) and any tools an imported project gave it.
import * as React from "react";
import { BODY_KINDS, bodyLook, bodyLookResolver, isSimulation, type BodyKind, type BodyLookId, type GraphNode, type Person, type Senses, type Society } from "@noopolis/model";
import { Card, PanelBody, Row, Section, ToggleSwitch } from "@noopolis/ui/react";
import type { LibraryWorkspace } from "../../simulation/catalog/index.ts";
import { BodyLookPicker, ModelPortrait } from "../shared/index.ts";
import { editAgent } from "./agent-edit.ts";
import { lookSource } from "./person-sheet.ts";
import { AppearancePicker } from "./AppearancePicker.tsx";
import { ToolsPanel } from "./ToolsPanel.tsx";

const HEARING: Record<BodyKind, { name: string; note: string }> = {
  human: { name: "A person", note: "A normal voice carries about 10 m in a calm room." },
  dog: { name: "A dog", note: "Hears twice as far, and understands names and tone only." },
  robot: { name: "A robot", note: "Hears as far as set below. Without gist it gets exact words or nothing." },
};

/** How a look hears: robots as robots, animals as dogs, people as people. */
export function hearingOf(look: BodyLookId): BodyKind {
  const family = bodyLook(look).family;
  return family === "robots" ? "robot" : family === "people" ? "human" : "dog";
}

function setSenses(person: Person, senses: Senses): void {
  if (senses.body === "human") delete person.senses;
  else person.senses = senses;
}

export function BodyCard({ society, person }: { society: Society; person: Person }): React.JSX.Element {
  const senses: Senses = person.senses ?? { body: "human" };
  // Picking a look also sets how the body hears; the hearing can still be changed on its own.
  const wear = (look: BodyLookId | undefined): void => editAgent(person.id, (agent) => {
    if (!look) return void delete agent.bodyLook;
    agent.bodyLook = look;
    const body = hearingOf(look);
    if (body !== (agent.senses?.body ?? "human")) setSenses(agent, { body });
  });
  // What the world's mix dresses this body in, were it to wear no look of its own.
  const mixed = bodyLookResolver({ ...society, people: society.people.map((p) => (p.id === person.id ? { id: p.id } : p)) })?.(person.id) ?? "robot";
  return (
    <Card>
      <Row label="Look from" hint="A look of their own, or the one the project's skin and body mix give them.">
        <span className="ds-inline" data-look-source>{lookSource(society, person)}</span>
      </Row>
      {isSimulation(society) && (
        <Row stack label="Body" htmlFor="agent-body-look" hint="How they look in the world. World mix follows the world's own mix of bodies.">
          <span className="insp-body-look">
            <ModelPortrait art={{ kind: "look", look: person.bodyLook ?? mixed }} />
            <BodyLookPicker id="agent-body-look" value={person.bodyLook} onChange={wear} mix={bodyLook(mixed).name} />
          </span>
        </Row>
      )}
      <Row label="Hears like" htmlFor="agent-hearing" hint={HEARING[senses.body].note}>
        <select id="agent-hearing" className="ds-inline" aria-label="Hears like" value={senses.body}
          onChange={(event) => editAgent(person.id, (agent) => setSenses(agent, { body: event.target.value as BodyKind }))}>
          {BODY_KINDS.map((kind) => <option key={kind} value={kind}>{HEARING[kind].name}</option>)}
        </select>
      </Row>
      {senses.body === "robot" && (
        <>
          <Row label="Hearing range" htmlFor="agent-hearing-range">
            <input id="agent-hearing-range" className="ds-inline" type="number" min={0.5} max={5} step={0.1} aria-label="Hearing range"
              value={senses.hearing ?? 1.5}
              onChange={(event) => editAgent(person.id, (agent) => setSenses(agent, { ...senses, hearing: Math.min(5, Math.max(0.5, Number(event.target.value) || 1.5)) }))} />
          </Row>
          <div className="ds-switches">
            <ToggleSwitch label="Gist" description="Catches the gist of talk too far to hear word for word." checked={senses.gist !== false}
              onCheckedChange={(on) => editAgent(person.id, (agent) => setSenses(agent, { ...senses, gist: on }))} />
          </div>
        </>
      )}
    </Card>
  );
}

export function LookTab({ society, person, data }: { society: Society; person: Person; data: LibraryWorkspace }): React.JSX.Element {
  return (
    <PanelBody label="Look">
      <Section title="Body" label="Body"><BodyCard society={society} person={person} /></Section>
      {isSimulation(society) && <Section title="Appearance" label="Appearance"><AppearancePicker person={person} /></Section>}
      <ToolsPanel s={society} n={person as GraphNode} data={data} />
    </PanelBody>
  );
}
