// An agent's Tools tab (TOOLS_DESIGN.md sections 3 and 5): what it holds when a run starts (cash, a phone, a ticket),
// its body's hearing, and the networks it reaches from where. Items move in a run only by hand, take and use.
import * as React from "react";
import {
  BODY_KINDS, carriedNetworks, clothingInstalled, installedPackages, offeredItemPresets, societyNetworks, supportedItems, uid, type BodyKind, type Item, type Person, type Senses, type Society,
} from "@noopolis/model";
import { Card, Inventory, Note, Row, Section, ToggleSwitch } from "@noopolis/ui/react";
import { editAgent } from "./agent-edit.ts";
import { itemChoices, itemSlots } from "./holding-looks.ts";
import { AgentBank } from "./AgentBank.tsx";
import { AgentOutfit } from "./AgentOutfit.tsx";

const BODY_NOTES: Record<BodyKind, string> = {
  human: "Hears at 1: a normal voice carries 10 m in a calm room.",
  dog: "Hears at 2, and understands names and tone only.",
  robot: "Hearing set per model. Without gist it gets exact words or nothing.",
};

function setItems(person: Person, items: Item[]): void {
  if (items.length) person.items = items;
  else delete person.items;
}

function setSenses(person: Person, senses: Senses): void {
  if (senses.body === "human") delete person.senses;
  else person.senses = senses;
}

function Items({ s, person }: { s: Society; person: Person }): React.JSX.Element {
  // A package's items show only while it is installed; edits keep the hidden ones on the agent.
  const items = supportedItems(person.items ?? [], installedPackages(s));
  const [selected, setSelected] = React.useState<string | undefined>();
  const update = (change: (items: Item[]) => Item[]): void => editAgent(person.id, (agent) => setItems(agent, change(agent.items ?? [])));
  // Base items always; a package's items only while it is installed. Items already held stay, offered or not.
  const presets = offeredItemPresets(s);
  return (
    <Inventory
      label="Items held"
      slots={itemSlots(items)}
      selected={selected}
      onSelect={setSelected}
      addLabel="Add item"
      choices={itemChoices(presets)}
      onAdd={(name) => {
        const make = presets[name];
        if (!make) return;
        const id = uid(name);
        update((list) => [...list, { id, ...make() }]);
        setSelected(id);
      }}
      onCount={(id, count) => update((list) => list.map((entry) => (entry.id === id ? { ...entry, count } : entry)))}
      onRemove={(id) => update((list) => list.filter((entry) => entry.id !== id))}
    />
  );
}

function Body({ person }: { person: Person }): React.JSX.Element {
  const senses: Senses = person.senses ?? { body: "human" };
  return (
    <Card>
      <Row label="Body" hint={BODY_NOTES[senses.body]}>
        <select className="ds-inline" aria-label="Body" value={senses.body}
          onChange={(event) => editAgent(person.id, (agent) => setSenses(agent, { body: event.target.value as BodyKind }))}>
          {BODY_KINDS.map((kind) => <option key={kind} value={kind}>{kind}</option>)}
        </select>
      </Row>
      {senses.body === "robot" && (
        <>
          <Row label="Hearing">
            <input className="ds-inline" type="number" min={0.5} max={5} step={0.1} aria-label="Hearing" value={senses.hearing ?? 1.5}
              onChange={(event) => editAgent(person.id, (agent) => setSenses(agent, { ...senses, hearing: Math.min(5, Math.max(0.5, Number(event.target.value) || 1.5)) }))} />
          </Row>
          <div className="ds-switches">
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
        <Items s={s} person={person} />
        <Note>Cash pays at a counter by hand. A phone reaches the internet anywhere and carries messages.</Note>
      </Section>
      <AgentBank s={s} person={person} />
      {clothingInstalled(s) && <AgentOutfit s={s} person={person} />}
      <Section title="Body" label="Body"><Body person={person} /></Section>
      <Section title="Networks" label="Networks">
        {reach.length ? (
          <Card>
            {reach.map((n) => <Row key={n.id} label={n.name}>{n.where}</Row>)}
          </Card>
        ) : <Note>No network reaches this agent yet. Add network access to its home or workplace, or give it a phone.</Note>}
      </Section>
    </>
  );
}
