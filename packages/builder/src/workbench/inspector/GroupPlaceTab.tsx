// A group's Place tab: where it stands (a building chosen on the map or from the list, or the kind of building its lot
// gets), how it looks on the map, which neighbourhood it belongs to and what people can do there. A district or circle
// sets its own district settings; a group in a world of its own picks that world here. Each change saves at once.
import * as React from "react";
import { BUILDING_USES, chosenSkin, editDistrict, mapSymbols, ownLayout, placeRoles, type Society, type Team } from "@noopolis/model";
import { Card, PanelBody, Row, Section } from "@noopolis/ui/react";
import { BuildingPicker, editProject, fitRoles, rolePlace, type ViewState } from "../shared/index.ts";
import { streetOnMap } from "../../worlds/contract/index.ts";
import { editGroup } from "./GroupOverview.tsx";
import { ChosenBuilding, LOT_HOME, PlaceKindTiles, picksKind, placeMode } from "./GroupPlace.tsx";
import { setPlaceKind } from "./place-kind.ts";
import { inheritedWorld } from "./project-form.tsx";
import { applyWorldEdit, isDistrictGroup } from "./world-edit.ts";
import { AffordanceFields, DistrictFields, WorldFields } from "./world-fields.tsx";

function Building({ s, team, ui }: { s: Society; team: Team; ui: ViewState }): React.JSX.Element | null {
  const mode = placeMode(s, team), [listing, setListing] = React.useState(false);
  if (mode.mode === "none") return null;
  if (mode.mode === "lot") return mode.household ? <Section title="Its building"><p className="form-note">{LOT_HOME}</p></Section> : null;
  const choosing = ui.placing?.id === team.id;
  const pick = (index: number | undefined): void => editGroup(team.id, (t) => {
    if (index === undefined) delete t.mapBuilding;
    else t.mapBuilding = index;
  }, true);
  return <Section title="Where it is" action={<button type="button" className="ds-link" aria-expanded={listing} onClick={() => setListing(!listing)}>
    {listing ? "Hide the list" : "Pick from a list"}</button>}>
    <ChosenBuilding s={s} team={team} want={mode.want} />
    <button type="button" className="button outline" aria-pressed={choosing} data-action="choose-place" data-id={team.id}>
      {choosing ? "Done choosing on the map" : "Choose on the map"}</button>
    {choosing && <p className="draft-hint">Click a highlighted {mode.want === "home" ? "home" : "building"} on the map to move there.</p>}
    {listing && <BuildingPicker s={s} self={team.id} want={mode.want} value={team.mapBuilding} onChange={pick} />}
  </Section>;
}

export function GroupPlaceTab({ s, team, ui }: { s: Society; team: Team; ui: ViewState }): React.JSX.Element {
  const districts = s.teams.filter((g) => g.id !== team.id && (g.groupType === "Circle" || g.mapSymbol === "district" || g.id === team.cityDistrict));
  const mode = placeMode(s, team), district = isDistrictGroup(team);
  const workplace = mode.mode !== "lot" && (team.mapSymbol ? team.mapSymbol === "office" : ["Organization", "Team"].includes(team.groupType ?? ""));
  const pickOne = (key: "mapSymbol" | "buildingUse" | "cityDistrict") => (event: React.ChangeEvent<HTMLSelectElement>): void =>
    editGroup(team.id, (t) => { if (event.target.value) t[key] = event.target.value; else delete t[key]; }, true);
  return <PanelBody label="Place">
    {picksKind(s, team) && <Section title="Kind of place">
      <PlaceKindTiles team={team} onChange={(kind) => editGroup(team.id, (t, society) => {
        // People who still have the roles the last kind gave take the new kind's.
        const before = placeRoles(t.groupType ?? "", rolePlace(society, t));
        setPlaceKind(society, t, kind, { named: true, described: true });
        fitRoles(society, t, society.people.filter((p) => p.teamIds.includes(t.id) && before.includes(p.role)).map((p) => p.id));
      }, true)} />
    </Section>}
    <Building s={s} team={team} ui={ui} />
    <Section title="On the map">
      <Card>
        <Row label="Drawn as" htmlFor="group-symbol" hint="How it looks on the map. Automatic follows its kind.">
          <select id="group-symbol" className="ds-inline" aria-label="Drawn as" value={team.mapSymbol ?? ""} onChange={pickOne("mapSymbol")}>
            <option value="">Automatic</option>
            {Object.entries(mapSymbols).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </Row>
        {workplace && <Row label="Workplace" htmlFor="group-use" hint="What its building is used for: an office, a cafe, a clinic.">
          <select id="group-use" className="ds-inline" aria-label="Kind of workplace" value={team.buildingUse ?? ""} onChange={pickOne("buildingUse")}>
            <option value="">Automatic</option>
            {Object.entries(BUILDING_USES).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </Row>}
        {districts.length > 0 && <Row label="Neighbourhood" htmlFor="group-district" hint="The part of the city it belongs to.">
          <select id="group-district" className="ds-inline" aria-label="Neighbourhood" value={team.cityDistrict ?? ""} onChange={pickOne("cityDistrict")}>
            <option value="">Automatic</option>
            {districts.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        </Row>}
      </Card>
    </Section>
    {district ? <Section title="District settings">
      <DistrictFields s={s} team={team} onChange={(edit) => editProject((society) => { editDistrict(society, team.id, edit); }, { redraw: true })} />
    </Section> : <Section title="What people do here">
      <AffordanceFields affordances={team.affordances} onChange={(rows) => editGroup(team.id, (t) => {
        if (rows === undefined) delete t.affordances;
        else t.affordances = rows;
      })} />
    </Section>}
    {!streetOnMap(s) && <Section title="Its own world">
      <WorldFields nested blueprint={team.blueprint} layout={ownLayout(s, team)} skin={chosenSkin(s, team)} behavior={team.behavior}
        inherited={inheritedWorld(s, s.teams.find((g) => g.id === team.parentId) || s)}
        onChange={(world) => editGroup(team.id, (t, society) => applyWorldEdit(society, t, world), true)} />
    </Section>}
  </PanelBody>;
}
