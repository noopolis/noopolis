// Where a group stands in the world. On a real city's map: one of the city's free buildings that suits it (homes for a
// household, workplaces for a team or an organization), chosen on the map or from the building list, or left to the
// city; in a world of empty lots, a free lot. A workplace also picks its kind of place. Elsewhere there is nothing to ask.
import * as React from "react";
import { BUILDING_USES, type Society, type Team } from "@noopolis/model";
import { ChoiceTiles, type ChoiceTile } from "@noopolis/ui/react";
import { isListedKind, placeKindOf, placeKinds } from "./place-kind.ts";
import { buildingDetail, buildingLabel, cityPlaces, loadStreetData, mapBuildingChoice, onMapLaidOut, placedBuilding, skins, streetDataReady, streetOnMap, type BuildingWant } from "../../worlds/contract/index.ts";

export type PlaceMode = { mode: "map"; want: BuildingWant } | { mode: "lot"; household: boolean } | { mode: "none" };

/** How a group's place is chosen: nothing unless it is a place of its own in a street world. */
export function placeMode(s: Society, team: Team): PlaceMode {
  if (skins.resolve(s).engine !== "street" || team.id === s.rootGroupId) return { mode: "none" };
  // A work team becomes a place once someone works in it, so a team with nobody yet gets a stand-in member.
  const member = { id: "draft-member", name: "", role: "", story: "", goal: "", instructions: "", tools: [], teamIds: [team.id] };
  const project = { ...s, teams: [...s.teams.filter((group) => group.id !== team.id), team], people: [...s.people, member] };
  const place = cityPlaces(project).places.get(team.id);
  if (!place || place.kind === "park") return { mode: "none" };
  const household = place.kind === "house";
  return streetOnMap(s) ? { mode: "map", want: household ? "home" : "work" } : { mode: "lot", household };
}

/** What a household gets in a world of empty lots. */
export const LOT_HOME = "It gets a house on a free lot in the neighbourhood.";

/** What kind of place a workplace is, as tiles: each sets its interior and the roles of its people. */
export function PlaceKindTiles({ team, onChange }: { team: Team; onChange: (kind: string) => void }): React.JSX.Element {
  const value = placeKindOf(team);
  const options: ChoiceTile<string>[] = placeKinds.map(({ id, label, icon }) => ({ id, label, icon }));
  // A workplace of another kind, such as a city hall, keeps its own tile.
  if (!isListedKind(team)) options.push({ id: value, label: BUILDING_USES[value] ?? value, icon: "desk" });
  return <ChoiceTiles label="Kind of place" value={value} options={options} onChange={onChange} className="place-kinds" />;
}

/** Whether a group picks a kind of place: a workplace that stands as a building of its own. */
export function picksKind(s: Society, team: Team): boolean {
  const mode = placeMode(s, team);
  return mode.mode === "map" ? mode.want === "work" : mode.mode === "lot" && !mode.household;
}

/** The building a group chose on a real city's map, by its address, or the city's choice. */
export function ChosenBuilding({ s, team, want }: { s: Society; team: Team; want: BuildingWant }): React.JSX.Element {
  const [ready, setReady] = React.useState(() => streetDataReady(s));
  React.useEffect(() => {
    if (ready) return;
    let live = true;
    void loadStreetData(s).then(() => { if (live) setReady(true); }, () => {});
    return () => { live = false; };
  }, [ready, s]);
  // The city's own pick shows once a worker has laid the map out with this group on it.
  const [, laidOut] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => onMapLaidOut(laidOut), []);
  const index = ready ? team.mapBuilding ?? placedBuilding(s, team.id) : undefined;
  const chosen = index === undefined ? undefined : mapBuildingChoice(s, index);
  const picked = team.mapBuilding === undefined;
  return <p className="chosen-building" aria-live="polite">
    <b>{chosen ? buildingLabel(chosen) : "The city picks a free " + (want === "home" ? "home" : "building")}</b>
    <small>{chosen ? buildingDetail(chosen) + (picked ? " · picked by the city" : "") : "Near the others, once the map is ready."}</small>
  </p>;
}
