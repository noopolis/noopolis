// Where a group stands in the world, in the group form. On a real city's map: one of the city's free buildings that
// suits it (homes for a household, workplaces for a team or an organization), found by street, neighbourhood or name,
// or left to the city. In a world of empty lots: what kind of building its lot gets. Elsewhere there is nothing to ask.
import * as React from "react";
import { BUILDING_USES, type Society, type Team } from "@noopolis/model";
import { ChoiceTiles, type ChoiceTile } from "@noopolis/ui/react";
import {
  buildingLabel, cityPlaces, loadStreetData, mapBuildingChoice, mapBuildingChoices, skins, streetDataReady, streetOnMap,
  type BuildingChoice, type BuildingWant,
} from "../../worlds/contract/index.ts";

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

function Option({ choice, checked, onPick }: { choice: BuildingChoice; checked: boolean; onPick: () => void }): React.JSX.Element {
  return <label className="building-option" data-building={choice.index}>
    <input type="radio" checked={checked} onChange={onPick} />
    <span><b>{buildingLabel({ ...choice, area: undefined })}</b>
      <small>{[choice.area, choice.storeys + (choice.storeys === 1 ? " floor" : " floors")].filter(Boolean).join(" · ")}</small></span>
  </label>;
}

function BuildingList({ s, want, value }: { s: Society; want: BuildingWant; value: number | undefined }): React.JSX.Element {
  const [ready, setReady] = React.useState(() => streetDataReady(s));
  const [query, setQuery] = React.useState("");
  const [chosen, setChosen] = React.useState(value);
  React.useEffect(() => {
    if (ready) return;
    let live = true;
    void loadStreetData(s).then(() => { if (live) setReady(true); });
    return () => { live = false; };
  }, [ready, s]);
  const choices = React.useMemo(() => ready ? mapBuildingChoices(s, want, query, 40) : [], [ready, s, want, query]);
  const saved = React.useMemo(() => ready && value !== undefined ? mapBuildingChoice(s, value) : undefined, [ready, s, value]);
  const home = want === "home";
  return <div className="building-picker">
    <input type="hidden" name="mapBuilding" value={chosen ?? ""} />
    <label className="field building-search"><span>Find a building</span>
      <input type="search" aria-label="Find a building" placeholder="Street, neighbourhood or name" autoComplete="off" value={query}
        onChange={(event) => setQuery(event.currentTarget.value)} onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }} />
    </label>
    <div className="building-list" role="radiogroup" aria-label="Buildings" aria-busy={!ready}>
      <label className="building-option">
        <input type="radio" checked={chosen === undefined} onChange={() => setChosen(undefined)} />
        <span><b>Let the city choose</b><small>{home ? "A free home near the others" : "A free building that fits, near the others"}</small></span>
      </label>
      {saved && <Option choice={saved} checked={chosen === saved.index} onPick={() => setChosen(saved.index)} />}
      {choices.filter((choice) => choice.index !== saved?.index).map((choice) =>
        <Option key={choice.index} choice={choice} checked={chosen === choice.index} onPick={() => setChosen(choice.index)} />)}
      {!ready && <p className="form-note">Loading the city's buildings…</p>}
      {ready && query && !choices.length && <p className="form-note">No free {home ? "home" : "building"} matches “{query}”.</p>}
    </div>
  </div>;
}

/** The "Where it goes" part of the group form, for the mode `placeMode` gives. */
export function GroupPlace({ s, mode, team }: { s: Society; mode: PlaceMode; team: Team | null }): React.JSX.Element | null {
  if (mode.mode === "none") return null;
  return <fieldset className="group-place" aria-label="Where it goes">
    <legend>Where it goes</legend>
    {mode.mode === "map" ? <BuildingList key={mode.want} s={s} want={mode.want} value={team?.mapBuilding} />
      : <LotKind household={mode.household} use={team?.buildingUse} />}
  </fieldset>;
}
