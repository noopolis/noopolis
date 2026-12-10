import * as React from "react";
import {
  Card, CardNote, DataTable, DocRow, Empty, FormDialog, Field, InlineText, inlineControl, Kicker, LinkButton, Modal, Note, Panel, PanelBody,
  PanelHeader, PanelTabs, RailTabs, Row, Section, SettingsRow, SettingsSection, SkyArt, SkyDial, Stack, ToggleSwitch,
} from "@noopolis/ui/react";
import { Group, Item } from "./parts.tsx";

const panelTabs = [{ id: "profile", label: "Profile" }, { id: "live", label: "Live" }, { id: "ties", label: "Ties" }, { id: "tools", label: "Tools" }] as const;
const railTabs = [
  { id: "basics", label: "Basics", icon: "plus" }, { id: "places", label: "Places", icon: "home" },
  { id: "agents", label: "Agents", icon: "agent", badge: 3, badgeLabel: "3 matches" }, { id: "teams", label: "Teams", icon: "team" },
] as const;
const columns = [{ label: "Name" }, { label: "Place" }, { label: "Mood", align: "end" }] as const;
const people = [["Pieter de Vries", "Bakery", "Calm"], ["Anouk Bakker", "Library", "Busy"], ["Sem Visser", "Home", "Tired"]] as const;

// Panels, sections, cards, rows, settings, tables and dialogs: the parts screens are laid out with.
export function Surfaces(): React.JSX.Element {
  const [tab, setTab] = React.useState<string>("profile");
  const [rail, setRail] = React.useState<string>("basics");
  const [name, setName] = React.useState("Pieter de Vries");
  const [modal, setModal] = React.useState(false);
  const [sound, setSound] = React.useState(true);
  const form = React.useRef<HTMLDialogElement>(null);
  return (
    <>
      <Group id="panels" title="Panels" stage intro="Every side window is a Panel: a glass sheet with a header, tabs and a body, floating over the world. The agent profile is the reference look.">
        <Item label="Panel · PanelHeader · PanelTabs · PanelBody">
          <Panel className="gallery-panel" aria-label="Sample panel">
            <PanelHeader title="Pieter de Vries" subtitle="Window host" icon="agent"><LinkButton icon="eye">Follow</LinkButton></PanelHeader>
            <PanelTabs label="Sample tabs" tabs={panelTabs} current={tab} onPick={setTab} />
            <PanelBody foot={<button type="button" className="button outline">Remove agent</button>}>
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
      </Group>
      <Group id="text-parts" title="Section text" intro="Small text parts used inside panels.">
        <Item label="Kicker · Note · Note error · Empty">
          <Stack>
            <Kicker>Section caption</Kicker>
            <Note>Fine print under a section.</Note>
            <Note error>Something went wrong.</Note>
            <Empty icon="people">Nobody here yet.</Empty>
          </Stack>
        </Item>
        <Item label="Stat tiles (.stat-tile)">
          <dl className="gallery-stats">
            <div className="stat-tile"><dt>People</dt><dd><b>1,204</b> <small>+12 today</small></dd></div>
            <div className="stat-tile"><dt>Trips</dt><dd><b>8,930</b> <small>this hour</small></dd></div>
          </dl>
        </Item>
        <Item label="SkyArt · SkyDial">
          <div className="gallery-wrap">
            <SkyArt kind="weather" /><SkyArt kind="daylight" />
            <SkyDial state={{ minute: 600, cloud: 0.3, rain: 0, wind: 0.2 }} size={48} />
            <SkyDial state={{ minute: 1320, cloud: 0.8, rain: 0.5, wind: 0.6 }} face="sundial" size={48} />
          </div>
        </Item>
      </Group>
      <Group id="settings" title="Settings and tables" intro="Settings pages and the Library use these; they still differ from the panel parts above.">
        <Item label="SettingsSection · SettingsRow" wide>
          <SettingsSection title="Sound" description="What the city sounds like while it plays.">
            <SettingsRow label="Street sounds" description="Traffic, footsteps and bells." control={<ToggleSwitch label="Street sounds" bare checked={sound} onCheckedChange={setSound} />} />
            <SettingsRow label="Volume" htmlFor="gallery-volume" control={<input id="gallery-volume" type="range" defaultValue={60} />} />
          </SettingsSection>
        </Item>
        <Item label="DataTable" wide>
          <DataTable label="People" columns={columns} footer="3 people">
            {people.map(([who, where, mood]) => <tr key={who}><td>{who}</td><td>{where}</td><td className="is-end">{mood}</td></tr>)}
          </DataTable>
        </Item>
      </Group>
      <Group id="dialogs" title="Dialogs" intro="Modal for messages and pickers; FormDialog for editing forms.">
        <Item label="Modal">
          <button type="button" className="button outline" onClick={() => setModal(true)}>Open modal</button>
          <Modal open={modal} onOpenChange={setModal} title="Rename the city" subtitle="Everyone sees the new name." footer={<button type="button" className="button ink" onClick={() => setModal(false)}>Done</button>}>
            <p>A modal holds one short task.</p>
          </Modal>
        </Item>
        <Item label="FormDialog">
          <button type="button" className="button outline" onClick={() => form.current?.showModal()}>Open form</button>
          <dialog ref={form}>
            <FormDialog title="New place" subtitle="Somewhere agents can go" submit="Create" onSubmit={() => undefined}>
              <Field title="Name" name="name" value="Bakery" />
            </FormDialog>
          </dialog>
        </Item>
      </Group>
    </>
  );
}
