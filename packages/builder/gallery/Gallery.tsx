import * as React from "react";
import {
  Card, CardNote, DocRow, Empty, Icon, InlineText, inlineControl, Kicker, LinkButton, Note, Panel, PanelBody, PanelHeader, PanelTabs,
  RailTabs, Row, Section, Stack,
} from "@noopolis/ui/react";

const sizes = ["2xs", "xs", "sm", "md", "lg", "xl", "2xl"] as const;
const panelTabs = [{ id: "profile", label: "Profile" }, { id: "live", label: "Live" }, { id: "ties", label: "Ties" }, { id: "tools", label: "Tools" }] as const;
const railTabs = [
  { id: "basics", label: "Basics", icon: "plus" }, { id: "places", label: "Places", icon: "home" },
  { id: "agents", label: "Agents", icon: "agent", badge: 3, badgeLabel: "3 matches" }, { id: "teams", label: "Teams", icon: "team" },
] as const;

const Item = ({ label, children }: { label: string; children: React.ReactNode }): React.JSX.Element =>
  <div className="gallery-item"><span className="gallery-label">{label}</span>{children}</div>;

// One of every shared part, as each panel will draw it.
export function Gallery(): React.JSX.Element {
  const [tab, setTab] = React.useState<string>("profile");
  const [rail, setRail] = React.useState<string>("basics");
  const [name, setName] = React.useState("Pieter de Vries");
  return (
    <main className="gallery">
      <header>
        <h1>Noopolis UI</h1>
        <p className="gallery-intro">Every shared part from @noopolis/ui, drawn with the app's stylesheet. The agent profile is the reference; every side panel is built from these.</p>
      </header>
      <div className="gallery-row">
        <Item label="Panel · PanelHeader · PanelTabs · PanelBody">
          <Panel className="gallery-panel" aria-label="Sample panel">
            <PanelHeader title="Pieter de Vries" subtitle="Window host" icon="agent">
              <LinkButton icon="eye">Follow</LinkButton>
            </PanelHeader>
            <PanelTabs label="Sample tabs" tabs={panelTabs} current={tab} onPick={setTab} />
            <PanelBody foot={<button type="button" className="button">Remove agent</button>}>
              <Section title="Identity">
                <Card>
                  <Row label="Call sign"><InlineText label="Call sign" value={name} onCommit={setName} /></Row>
                  <Row label="Household" hint="Who this agent lives with.">
                    <select className={inlineControl} aria-label="Household" defaultValue="adult"><option value="adult">Adult</option><option value="child">Child</option></select>
                  </Row>
                </Card>
              </Section>
              <Section title="Purpose" action={<LinkButton icon="plus">Add</LinkButton>}>
                <Card>
                  <DocRow title="Current goal" preview="This week, sort the box of photographs from the 1953 flood." missing="No goal" onEdit={() => undefined} />
                  <DocRow title="Storyline" preview="" missing="No storyline" onEdit={() => undefined} />
                  <CardNote>A quiet line inside a card.</CardNote>
                </Card>
              </Section>
              <Section title="Places and groups">
                <Empty icon="home">Not part of any place or group yet.</Empty>
                <Note>Fine print under a section.</Note>
                <Note error>Something went wrong.</Note>
              </Section>
            </PanelBody>
          </Panel>
        </Item>
        <Item label="Panel · RailTabs">
          <Panel className="gallery-rail" aria-label="Sample rail panel">
            <PanelHeader title="Add to sim" subtitle="Click, or drag into place" icon="plus" />
            <div className="gallery-rail-body">
              <RailTabs label="Sample kinds" tabs={railTabs} current={rail} onPick={setRail} />
              <div className="gallery-rail-list">The list for {rail} scrolls here.</div>
            </div>
          </Panel>
        </Item>
        <Item label="Type scale (--text-*)">
          <Stack>
            <div className="gallery-type">
              {sizes.map((size) => <span key={size} style={{ fontSize: `var(--text-${size})` }}>--text-{size} The quick brown fox</span>)}
            </div>
            <Section title="Kicker"><Kicker>Section caption</Kicker></Section>
            <Section title="Icons"><span><Icon name="agent" /> <Icon name="home" /> <Icon name="people" /></span></Section>
          </Stack>
        </Item>
      </div>
    </main>
  );
}
