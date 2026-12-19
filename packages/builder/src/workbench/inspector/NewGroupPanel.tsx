// Setting up a new group in the sidebar, beside a live world. The group is already on the map and the canvas: its type
// as four buttons, a name and purpose that fit it, how many people it starts with, and where it goes (click a
// highlighted building on the map, pick one from the list, or let the city choose). Add keeps it; Cancel takes
// it out again, and Escape never does.
import * as React from "react";
import { ADDED_GROUP_TYPES, familyMemberName, sceneLayout, type AddedGroupType, type Society, type Team } from "@noopolis/model";
import { Card, ChoiceTiles, PanelBody, Row, Section, type ChoiceTile } from "@noopolis/ui/react";
import { BuildingPicker, type GroupDraft, type ViewState } from "../shared/index.ts";
import { changeGroup, confirmDraft } from "./draft-actions.ts";
import { DraftFoot, LiveText, Stepper, useDraftLeave } from "./draft-fields.tsx";
import { joinGroup, MAX_PEOPLE, resizeGroup, retypeGroup } from "./group-draft.ts";
import { JoinSomeone, LookingForWork } from "./GroupMembers.tsx";
import { ChosenBuilding, LOT_HOME, PlaceKindTiles, picksKind, placeMode } from "./GroupPlace.tsx";
import { setPlaceKind } from "./place-kind.ts";

const typeTiles: Record<AddedGroupType, Omit<ChoiceTile<string>, "id">> = {
  Household: { label: "Household", detail: "People who live together", icon: "home" },
  Organization: { label: "Organization", detail: "A workplace or business", icon: "org" },
  Team: { label: "Team", detail: "People who work side by side", icon: "team" },
  Circle: { label: "Circle", detail: "Friends who meet up", icon: "people" },
};
// Inside an organization a team is one of its departments.
export const typesIn = (parent: Team | undefined): ChoiceTile<string>[] => ADDED_GROUP_TYPES.map((id) => ({ id, ...typeTiles[id],
  ...(id === "Team" && parent?.groupType === "Organization" ? { label: "Department", detail: "A part of " + parent.name } : {}) }));

/** What a group of this type is called in a sentence: "household", "department". */
export const typeWord = (s: Society, team: Team): string =>
  (typesIn(s.teams.find((group) => group.id === team.parentId)).find((tile) => tile.id === team.groupType)?.label ?? "group").toLowerCase();

function Where({ s, team, ui }: { s: Society; team: Team; ui: ViewState }): React.JSX.Element | null {
  const mode = placeMode(s, team), [listing, setListing] = React.useState(false);
  const draft = ui.draft as GroupDraft;
  if (mode.mode === "none") return null;
  if (mode.mode === "lot") return mode.household ? <Section title="Its building"><p className="form-note">{LOT_HOME}</p></Section> : null;
  const pick = (index: number | undefined): void => changeGroup(ui, draft, (_, t) => {
    if (index === undefined) delete t.mapBuilding;
    else t.mapBuilding = index;
  }, true);
  return <Section title="Where it is" action={<button type="button" className="ds-link" aria-expanded={listing} onClick={() => setListing(!listing)}>
    {listing ? "Hide the list" : "Pick from a list"}</button>}>
    <ChosenBuilding s={s} team={team} want={mode.want} />
    <p className="draft-hint">Or click a highlighted {mode.want === "home" ? "home" : "building"} on the map.</p>
    {listing && <BuildingPicker s={s} self={team.id} want={mode.want} value={team.mapBuilding} onChange={pick} />}
  </Section>;
}

export interface NewGroupPanelProps {
  s: Society;
  ui: ViewState;
  draft: GroupDraft;
  // A Build flow (New home, New shop) has chosen the type already and brings its own foot.
  flow?: { foot: React.ReactNode } | undefined;
}

export function NewGroupPanel({ s, ui, draft, flow }: NewGroupPanelProps): React.JSX.Element | null {
  useDraftLeave(ui);
  const team = s.teams.find((group) => group.id === draft.id);
  if (!team) return null;
  const parent = s.teams.find((group) => group.id === team.parentId);
  const people = draft.people.map((id) => s.people.find((p) => p.id === id)?.name).filter(Boolean);
  const joined = s.people.filter((p) => p.teamIds.includes(team.id) && !draft.people.includes(p.id));
  const join = (id: string): void => changeGroup(ui, draft, (society, t) => {
    const person = society.people.find((p) => p.id === id);
    const moved = person && joinGroup(society, person, t.id);
    if (moved) draft.moved = [...draft.moved ?? [], moved];
  }, true);
  return <PanelBody label="New group" foot={flow ? flow.foot : <DraftFoot ui={ui} add={"Add " + typeWord(s, team)} />}>
    {!flow && <Section title="Kind of group">
      <ChoiceTiles label="Group type" value={team.groupType ?? "Team"} options={typesIn(parent)} className="group-types"
        onChange={(type) => changeGroup(ui, draft, (society) => retypeGroup(society, draft, type), true)} />
    </Section>}
    {!flow && picksKind(s, team) && <Section title="Kind of place">
      <PlaceKindTiles team={team} onChange={(kind) => changeGroup(ui, draft, (society, t) => setPlaceKind(society, t, kind, draft), true)} />
    </Section>}
    <Section title="About it">
      <Card>
        <Row label="Name" htmlFor="draft-group-name">
          <LiveText id="draft-group-name" label="Name" value={team.name} required onEnter={() => confirmDraft(ui)}
            onType={(name) => changeGroup(ui, draft, (society, t) => {
              t.name = name;
              draft.named = true;
              // The new people of a household carry its family name.
              if (t.groupType === "Household") for (const p of society.people)
                if (draft.people.includes(p.id)) p.name = familyMemberName(p.name, name, sceneLayout(society));
            }, false)} />
        </Row>
        <Row label="Purpose" htmlFor="draft-group-purpose">
          <LiveText id="draft-group-purpose" label="Purpose" multiline value={team.description ?? ""} onEnter={() => confirmDraft(ui)}
            onType={(text) => changeGroup(ui, draft, (_, t) => { t.description = text; draft.described = true; }, false)} />
        </Row>
      </Card>
    </Section>
    <Section title="Who is in it">
      <Card>
        <Row label="New people" hint={people.length ? people.join(", ") : "None. Pick people already here below."}>
          <Stepper label="New people" value={draft.people.length} min={0} max={MAX_PEOPLE}
            onChange={(count) => changeGroup(ui, draft, (society) => resizeGroup(society, draft, count), true)} />
        </Row>
        {joined.length > 0 && <Row label="Already here">
          <span className="draft-joined">{joined.map((p) => p.name).join(", ")}</span>
        </Row>}
        <LookingForWork s={s} team={team} onJoin={join} />
      </Card>
      <JoinSomeone s={s} team={team} onJoin={join} />
    </Section>
    <Where s={s} team={team} ui={ui} />
  </PanelBody>;
}
