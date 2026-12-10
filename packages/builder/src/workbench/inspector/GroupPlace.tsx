// Where a group stands in the world, in the group form. On a real city's map: one of the city's free buildings that
// suits it (homes for a household, workplaces for a team or an organization), found by street, neighbourhood or name,
// or left to the city. In a world of empty lots: what kind of building its lot gets. Elsewhere there is nothing to ask.
import * as React from "react";
import { BUILDING_USES, type Society, type Team } from "@noopolis/model";
import { ChoiceTiles, type ChoiceTile } from "@noopolis/ui/react";
import { cityPlaces, skins, streetOnMap, type BuildingWant } from "../../worlds/contract/index.ts";
import { BuildingPicker } from "../shared/index.ts";

export type PlaceMode = { mode: "map"; want: BuildingWant } | { mode: "lot"; household: boolean } | { mode: "none" };

/** How the form asks where `draft` goes: nothing unless it is a place of its own in a street world. */
export function placeMode(s: Society, draft: Team): PlaceMode {
  if (skins.resolve(s).engine !== "street" || draft.id === s.rootGroupId) return { mode: "none" };
  // A work team becomes a place once someone works in it, so the draft gets a stand-in member.
  const member = { id: "draft-member", name: "", role: "", story: "", goal: "", instructions: "", tools: [], teamIds: [draft.id] };
  const project = { ...s, teams: [...s.teams.filter((team) => team.id !== draft.id), draft], people: [...s.people, member] };
  const place = cityPlaces(project).places.get(draft.id);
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
];

function LotKind({ household, use }: { household: boolean; use: string | undefined }): React.JSX.Element {
  const [chosen, setChosen] = React.useState(use || "office");
  // A workplace of another kind keeps its own tile.
  const options = use && !lots.some((lot) => lot.id === use) ? [...lots, { id: use, label: BUILDING_USES[use] ?? use, icon: "desk" as const }] : lots;
  if (household) return <p className="form-note">It gets a house on a free lot in the neighbourhood.</p>;
  return <>
    <p className="form-note">It gets a building of this kind on a free lot.</p>
    <ChoiceTiles label="Building" name="buildingUse" value={chosen} options={options} onChange={setChosen} className="lot-kinds" />
  </>;
}

/** The "Where it goes" part of the group form, for the mode `placeMode` gives. */
export function GroupPlace({ s, mode, team, building }: { s: Society; mode: PlaceMode; team: Team | null; building: number | undefined }):
  React.JSX.Element | null {
  if (mode.mode === "none") return null;
  return <fieldset className="group-place" aria-label="Where it goes">
    <legend>Where it goes</legend>
    {mode.mode === "map" ? <BuildingPicker key={mode.want} s={s} want={mode.want} value={building} name="mapBuilding" />
      : <LotKind household={mode.household} use={team?.buildingUse} />}
  </fieldset>;
}
