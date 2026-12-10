import * as React from "react";
import { Action, Card, Icon, Kicker, PresetCard, Row } from "@noopolis/ui/react";
import { Group, Item } from "./parts.tsx";

const starts = [
  ["society", "New society", "Build a city of households and organizations."],
  ["organization", "New organization", "Design teams, agents and how they work together."],
  ["presets", "Use a preset", "Start with a newsroom, a summit or a whole neighborhood."],
] as const;
const face = (initials: string, tone: string): React.JSX.Element => <span className={"avatar " + tone}><span className="initials">{initials}</span></span>;

// Every kind of card the app draws, with the screen it comes from. Only Card and DockCard are shared parts so far.
export function Cards(): React.JSX.Element {
  return (
    <Group id="cards" title="Cards" intro="Every card kind in the app, with the screen it comes from. Only Card and DockCard are shared parts so far; the rest are candidates to fold together.">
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
      <Item label="Agents page (.directory-card)">
        <div className="people-grid gallery-people">
          <button type="button" className="directory-card">{face("PV", "blue")}<b>Pieter de Vries</b><span>Window host</span><small>De Vries household</small></button>
          <button type="button" className="directory-card is-selected">{face("AB", "coral")}<b>Anouk Bakker</b><span>Librarian</span><small>Library · Book club</small></button>
        </div>
      </Item>
      <Item label="Home: start a project (.start-card)" wide>
        <div className="welcome-tools gallery-starts">
          {starts.map(([id, label, detail]) => (
            <button type="button" key={id} className={"welcome-action start-card " + id} aria-label={label}>
              <span className="start-art" aria-hidden="true" />
              <span className="start-copy"><strong>{label}<Icon name="right" /></strong><small>{detail}</small></span>
            </button>
          ))}
        </div>
      </Item>
      <Item label="Home: a saved project (.project-row)">
        <div className="recent-list gallery-recent">
          <div className="project-row is-active">
            <button type="button" className="recent-project"><Icon name="map" /><span className="recent-copy"><strong className="t-clip">Amsterdam</strong><small className="t-clip">City · 63 agents</small></span></button>
          </div>
          <div className="project-row">
            <button type="button" className="recent-project"><Icon name="people" /><span className="recent-copy"><strong className="t-clip">Newsroom</strong><small className="t-clip">Organization · 8 agents</small></span></button>
          </div>
        </div>
      </Item>
      <Item label="Simulation panel (.sim-card)">
        <section className="sim-card gallery-sim">
          <div className="sim-card-head">
            <div className="sim-card-title"><Icon name="clock" /><Kicker>Simulation clock</Kicker></div>
            <Action action="gallery" label="Edit" icon="settings" className="sim-pill-btn" />
          </div>
          <p className="sim-card-note">One minute of city time every second.</p>
        </section>
      </Item>
      <Item label="Profile panel (Card, the reference)">
        <div className="gallery-sim">
          <Card><Row label="Call sign">Pieter de Vries</Row><Row label="Role">Window host</Row></Card>
        </div>
      </Item>
    </Group>
  );
}
