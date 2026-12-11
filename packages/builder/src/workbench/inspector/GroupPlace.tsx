// Where a group stands in the world. On a real city's map: one of the city's free buildings that suits it (homes for a
// household, workplaces for a team or an organization), chosen on the map or from the building list, or left to the
// city. In a world of empty lots: what kind of building its lot gets. Elsewhere there is nothing to ask.
import * as React from "react";
import { BUILDING_USES, type Society, type Team } from "@noopolis/model";
import { ChoiceTiles, type ChoiceTile } from "@noopolis/ui/react";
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

const lots: readonly ChoiceTile<string>[] = [
  { id: "office", label: "Office", icon: "desk" },
  { id: "market", label: "Shop", icon: "bag" },
  { id: "cafe", label: "Cafe", icon: "meal" },
  { id: "workshop", label: "Workshop", icon: "cog" },
  { id: "clinic", label: "Clinic", icon: "vitals" },
  { id: "grocery", label: "Grocery", icon: "bag" },
  { id: "bakery", label: "Bakery", icon: "meal" },
  { id: "restaurant", label: "Restaurant", icon: "meal" },
  { id: "bar", label: "Bar", icon: "moon" },
  { id: "pharmacy", label: "Pharmacy", icon: "vitals" },
  { id: "library", label: "Library", icon: "library" },
  { id: "gym", label: "Gym", icon: "footsteps" },
  { id: "community-centre", label: "Community centre", icon: "people" },
];

/** What kind of building a workplace's lot gets; a household gets a house. */
export function LotKind({ household, use, onChange }: { household: boolean; use: string | undefined; onChange: (use: string) => void }):
  React.JSX.Element {
  // A workplace of another kind keeps its own tile.
  const options = use && !lots.some((lot) => lot.id === use) ? [...lots, { id: use, label: BUILDING_USES[use] ?? use, icon: "desk" as const }] : lots;
  if (household) return <p className="form-note">It gets a house on a free lot in the neighbourhood.</p>;
  return <ChoiceTiles label="Kind of building" value={use || "office"} options={options} onChange={onChange} className="lot-kinds" />;
}

/** The building a group chose on a real city's map, by its address, or the city's choice. */
export function ChosenBuilding({ s, team, want }: { s: Society; team: Team; want: BuildingWant }): React.JSX.Element {
  const [ready, setReady] = React.useState(() => streetDataReady(s));
  React.useEffect(() => {
    if (ready) return;
    let live = true;
    void loadStreetData(s).then(() => { if (live) setReady(true); });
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
