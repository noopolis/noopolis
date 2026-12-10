import * as React from "react";
import { Action, Card, Chip, ChipButton, DockCard, Equipment, Icon, Inventory, Note, PresetCard, Row, Section, type EquipmentSlot } from "@noopolis/ui/react";
import { Group, Item } from "./parts.tsx";

const starts = [
  ["society", "New society", "Build a city of households and organizations."],
  ["organization", "New organization", "Design teams, agents and how they work together."],
  ["presets", "Use a preset", "Start with a newsroom, a summit or a whole neighborhood."],
] as const;
const face = (initials: string, tone: string): React.JSX.Element => <span className={"avatar " + tone}><span className="initials">{initials}</span></span>;

// Every kind of card the app draws. Each is one shared part: Card with Rows, PresetCard or DockCard.
export function Cards(): React.JSX.Element {
  return (
    <Group id="cards" title="Cards" intro="Three shared cards cover the app: Card with Rows for settings and lists, PresetCard for things you pick or browse, DockCard for entries in a dock list.">
      <Item label="Library: a city (PresetCard)">
        <div className="gallery-library">
          <PresetCard
            cover={<div className="gallery-cover" />}
            title="Amsterdam" description="The old centre, its canals, households and the people who keep it running." meta="63 agents · 46 buildings"
            actions={<><Action action="gallery" label="Add to sim" icon="plus" className="button ink preset-add" /><Action action="gallery" label="Customize" icon="settings" className="button outline card-customize" /></>}
          />
        </div>
      </Item>
      <Item label="Library: an agent (PresetCard)">
        <div className="gallery-library">
          <PresetCard
            leading={<span className="mini-face card-inline-avatar">{face("PV", "blue")}</span>}
            title="Pieter de Vries" description="Window host who catalogues old canal maps." meta="Agent · Amsterdam"
            actions={<Action action="gallery" label="Add to sim" icon="plus" className="button ink preset-add" />}
          />
        </div>
      </Item>
      <Item label="Library: a place (PresetCard)">
        <div className="gallery-library">
          <PresetCard
            leading={<span className="card-inline-icon"><Icon name="home" /></span>}
            title="Bakery" description="Bread before seven, cake after noon." meta="Place · 3 staff"
            actions={<Action action="gallery" label="Add to…" icon="plus" className="button ink preset-add" />}
          />
        </div>
      </Item>
      <Item label="Agents page (PresetCard as a choice)">
        <div className="people-grid gallery-people">
          <PresetCard as="button" className="directory-card" cover={face("PV", "blue")} title="Pieter de Vries" description="Window host" meta="De Vries household" />
          <PresetCard as="button" className="directory-card is-selected" cover={face("AB", "coral")} title="Anouk Bakker" description="Librarian" meta="Library · Book club" />
        </div>
      </Item>
      <Item label="Home: start a project (PresetCard as a choice)" wide>
        <div className="welcome-tools gallery-starts">
          {starts.map(([id, label, detail]) => (
            <PresetCard key={id} as="button" className={"start-card " + id} ariaLabel={label} cover={<span className="start-art" aria-hidden="true" />}
              title={label} headerEnd={<Icon name="right" />} description={detail} />
          ))}
        </div>
      </Item>
      <Item label="Home: a saved project (DockCard)">
        <div className="recent-list gallery-recent">
          <div className="project-row is-active"><DockCard className="recent-project" art={<Icon name="map" />} title="Amsterdam" detail="City · 63 agents" mark="right" /></div>
          <div className="project-row"><DockCard className="recent-project" art={<Icon name="people" />} title="Newsroom" detail="Organization · 8 agents" mark="right" /></div>
        </div>
      </Item>
      <Item label="Simulation panel (Section, Card, Rows, Chip)">
        <div className="gallery-sim">
          <Section title="Simulation clock" action={<Action action="gallery" label="Edit" icon="settings" className="ds-link" />}>
            <Card>
              <Row label="Real tick">1s real</Row>
              <Row label="World step">1m world</Row>
              <Row label="Daylight" hint="Sun and light follow the clock."><Chip tone="brand">Built-in</Chip></Row>
              <Row label="Weather" hint="Rain and wind."><Action action="gallery" label="Add" icon="plus" className="ds-link" /></Row>
            </Card>
            <Note>One minute of city time every second.</Note>
          </Section>
        </div>
      </Item>
      <Item label="Chips (Chip, ChipButton)">
        <div className="gallery-wrap">
          <Chip>Neutral</Chip><Chip tone="brand">Brand</Chip><Chip tone="green">Active</Chip><Chip tone="blue">Saw</Chip>
          <Chip tone="coral">Felt</Chip><Chip tone="gold">Tool</Chip><Chip tone="strong">Said</Chip><Chip mono>daily_drift</Chip>
          <ChipButton>Match <small>4</small></ChipButton>
        </div>
      </Item>
      <Item label="Profile panel (Card, the reference)">
        <div className="gallery-sim">
          <Card><Row label="Call sign">Pieter de Vries</Row><Row label="Role">Window host</Row></Card>
        </div>
      </Item>
      <Item label="Inventory (an agent's items; pick a slot, + adds)">
        <div className="gallery-sim"><GalleryInventory /></div>
      </Item>
      <Item label="Equipment (an agent's outfit; click a slot to pick or clear)">
        <div className="gallery-sim"><GalleryEquipment /></div>
      </Item>
    </Group>
  );
}

function GalleryInventory(): React.JSX.Element {
  const [selected, setSelected] = React.useState<string | undefined>("cash");
  return (
    <Inventory label="Items held" selected={selected} onSelect={setSelected} addLabel="Add item" onAdd={() => undefined}
      slots={[
        { id: "cash", icon: "coin", label: "cash", count: 10, showCount: true, tone: "gold", note: "Money", countable: true },
        { id: "phone", icon: "phone", label: "phone", tone: "blue", note: "Tool, reaches internet" },
        { id: "ticket", icon: "ticket", label: "ticket", count: 2, tone: "coral" },
        { id: "debit", icon: "card", label: "debit card", tone: "coral", note: "Token, pays from the account" },
        { id: "credit", icon: "credit", label: "credit card", tone: "coral", note: "Token, pays on credit" },
      ]}
      choices={[{ value: "laptop", label: "laptop", icon: "laptop" }, { value: "key", label: "key", icon: "key" }, { value: "newspaper", label: "newspaper", icon: "newspaper" }]}
      onCount={() => undefined} onRemove={() => undefined} />
  );
}

const outfitSlots: EquipmentSlot[] = [
  { id: "head", label: "Head", area: "head", icon: "hat", choices: [{ value: "hat", label: "Hat", icon: "hat", note: "+2 warm" }, { value: "cap", label: "Cap", icon: "hat", note: "+1 warm" }] },
  { id: "top", label: "Top", area: "chest", icon: "shirt", tone: "blue", choices: [{ value: "shirt", label: "Shirt", icon: "shirt", note: "+1 warm" }, { value: "sweater", label: "Sweater", icon: "shirt", note: "+4 warm" }] },
  { id: "legs", label: "Legs", area: "legs", icon: "trousers", tone: "blue", choices: [{ value: "trousers", label: "Trousers", icon: "trousers", note: "+2 warm" }] },
  { id: "feet", label: "Feet", area: "feet", icon: "boot", tone: "blue", choices: [{ value: "boots", label: "Boots", icon: "boot", note: "+2 warm, rain 1" }] },
  { id: "outerwear", label: "Outerwear", area: "left", icon: "coat", tone: "gold", choices: [{ value: "coat", label: "Coat", icon: "coat", note: "+8 warm, rain 1" }] },
  { id: "accessory", label: "Accessory", area: "right", icon: "bag", tone: "green", choices: [{ value: "umbrella", label: "Umbrella", icon: "umbrella", note: "rain 2" }, { value: "bag", label: "Bag", icon: "bag" }] },
];

function GalleryEquipment(): React.JSX.Element {
  const [worn, setWorn] = React.useState<Record<string, string>>({ top: "sweater", legs: "trousers", feet: "boots", outerwear: "coat" });
  return (
    <Equipment label="Outfit" slots={outfitSlots.map((slot) => ({ ...slot, value: worn[slot.id] }))}
      onPick={(slot, value) => setWorn((old) => ({ ...old, [slot]: value }))}
      onClear={(slot) => setWorn((old) => Object.fromEntries(Object.entries(old).filter(([id]) => id !== slot)))}
      summary={{ icon: "shirt", title: "Wrapped up", note: "Warmth +16, keeps off 2 rain bands" }} />
  );
}
