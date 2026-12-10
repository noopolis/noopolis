// An agent's Tools tab (TOOLS_DESIGN.md sections 3 and 5): what it holds when a run starts (cash, a phone, a ticket),
// its body's hearing, and the networks it reaches from where. Items move in a run only by hand, take and use.
import * as React from "react";
import {
  BODY_KINDS, carriedNetworks, itemPresets, itemText, societyNetworks, uid, type BodyKind, type Item, type Person, type Senses, type Society,
} from "@noopolis/model";
import { Icon, ToggleSwitch } from "../../ui/components.ts";
import { editProject } from "../shared/index.ts";
import { Card, Row, Section } from "./kit.tsx";

const BODY_NOTES: Record<BodyKind, string> = {
  human: "Hears at 1: a normal voice carries 10 m in a calm room.",
  dog: "Hears at 2, and understands names and tone only.",
  robot: "Hearing set per model. Without gist it gets exact words or nothing.",
};

function editAgent(id: string, change: (person: Person) => void): void {
  editProject((draft) => {
    const person = draft.people.find((p) => p.id === id);
    if (!person) throw Error("This agent is no longer in the project.");
    change(person);
    return undefined;
  });
}

function setItems(person: Person, items: Item[]): void {
  if (items.length) person.items = items;
  else delete person.items;
}

function setSenses(person: Person, senses: Senses): void {
  if (senses.body === "human") delete person.senses;
  else person.senses = senses;
}

function Items({ person }: { person: Person }): React.JSX.Element {
  const items = person.items ?? [];
  const [preset, setPreset] = React.useState("");
  const count = (item: Item, next: number): void => editAgent(person.id, (agent) => setItems(agent, (agent.items ?? []).map((entry) => (entry.id === item.id ? { ...entry, count: next } : entry))));
  return (
    <Card>
      {items.length ? (
        <ul className="agent-items" aria-label="Starting items">
          {items.map((item) => (
            <li key={item.id}>
              <span>{itemText(item)}<small>{item.kind}{item.bundles?.length ? ", reaches " + carriedNetworks([item]).map((c) => c.recipe).join(", ") : ""}</small></span>
              {item.kind === "tool" ? <span /> : (
                <input className="insp-inline" type="number" min={1} max={999} aria-label={"How many " + item.label} value={item.count}
                  onChange={(event) => count(item, Math.max(1, Math.floor(Number(event.target.value) || 1)))} />
              )}
              <button type="button" className="insp-link" aria-label={"Remove " + item.label}
                onClick={() => editAgent(person.id, (agent) => setItems(agent, (agent.items ?? []).filter((entry) => entry.id !== item.id)))}><Icon name="x" /></button>
            </li>
          ))}
        </ul>
      ) : <p className="insp-note">Holds nothing when a run starts.</p>}
      <div className="bundle-add">
        <select className="insp-inline" aria-label="Add an item" value={preset} onChange={(event) => setPreset(event.target.value)}>
          <option value="">Add an item...</option>
          {Object.keys(itemPresets).map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
        <button type="button" className="button ink" disabled={!preset} onClick={() => {
          const make = itemPresets[preset];
          if (make) editAgent(person.id, (agent) => setItems(agent, [...agent.items ?? [], { id: uid(preset), ...make() }]));
          setPreset("");
        }}><Icon name="plus" />Add</button>
      </div>
    </Card>
  );
}

function Body({ person }: { person: Person }): React.JSX.Element {
  const senses: Senses = person.senses ?? { body: "human" };
  return (
    <Card>
      <Row label="Body" hint={BODY_NOTES[senses.body]}>
        <select className="insp-inline" aria-label="Body" value={senses.body}
          onChange={(event) => editAgent(person.id, (agent) => setSenses(agent, { body: event.target.value as BodyKind }))}>
          {BODY_KINDS.map((kind) => <option key={kind} value={kind}>{kind}</option>)}
        </select>
      </Row>
      {senses.body === "robot" && (
        <>
          <Row label="Hearing">
            <input className="insp-inline" type="number" min={0.5} max={5} step={0.1} aria-label="Hearing" value={senses.hearing ?? 1.5}
              onChange={(event) => editAgent(person.id, (agent) => setSenses(agent, { ...senses, hearing: Math.min(5, Math.max(0.5, Number(event.target.value) || 1.5)) }))} />
          </Row>
          <div className="insp-switches">
            <ToggleSwitch label="Gist" description="Off: exact words or nothing." checked={senses.gist !== false}
              onCheckedChange={(on) => editAgent(person.id, (agent) => setSenses(agent, { ...senses, gist: on }))} />
          </div>
        </>
      )}
    </Card>
  );
}

export function AgentItems({ s, person }: { s: Society; person: Person }): React.JSX.Element {
  const placeName = (id: string): string => s.teams.find((t) => t.id === id)?.name ?? id;
  const carried = carriedNetworks(person.items ?? []);
  const reach = societyNetworks(s).filter((n) => !n.members || n.members.includes(person.id)).map((n) => {
    const by = carried.find((c) => c.recipe === n.recipe);
    return { id: n.id, name: n.name, where: by ? "Anywhere, with the " + by.item : "At " + n.places.map(placeName).join(", ") };
  });
  return (
    <>
      <Section title="Starting items" label="Starting items">
        <Items person={person} />
        <p className="insp-note">Cash pays at a counter by hand. A phone reaches the internet anywhere and carries messages.</p>
      </Section>
      <Section title="Body" label="Body"><Body person={person} /></Section>
      <Section title="Networks" label="Networks">
        {reach.length ? (
          <ul className="network-reach" aria-label="Networks this agent reaches">
            {reach.map((n) => <li key={n.id}><strong>{n.name}</strong><small>{n.where}</small></li>)}
          </ul>
        ) : <p className="insp-note">No network reaches this agent yet. Add network access to its home or workplace, or give it a phone.</p>}
      </Section>
    </>
  );
}
