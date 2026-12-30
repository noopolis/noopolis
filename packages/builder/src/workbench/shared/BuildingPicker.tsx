// A searchable list of a real city's free buildings to move into: homes for a household or a person's home, workplaces
// for a team, an organization or a person's work, nearest the society's places (or one of them: "near the bakery")
// first, with "Let the city choose" on top.
// Each reads by its address, then what it is, its neighbourhood and its floors. It reports the chosen building's map
// index (and, inside a form, submits it as a field); the layout puts the group there (city-map-sites.ts).
import * as React from "react";
import type { Society } from "@noopolis/model";
import {
  buildingDetail, buildingDistance, buildingLabel, loadStreetData, mapBuildingChoice, mapBuildingChoices, onMapLaidOut, placedBuilding, streetDataReady,
  type BuildingChoice, type BuildingWant,
} from "../../worlds/contract/index.ts";

function Option({ choice, checked, onPick, away }: { choice: BuildingChoice; checked: boolean; onPick: () => void; away?: string | undefined }):
  React.JSX.Element {
  return <label className="building-option" data-building={choice.index}>
    <input type="radio" checked={checked} onChange={onPick} />
    <span><b>{buildingLabel(choice)}</b><small>{buildingDetail(choice) + (away ? " · " + buildingDistance(choice) + " from " + away : "")}</small></span>
  </label>;
}

/** The places a building can be looked for near: the groups that stand in a building of the map, but never the group
 *  choosing its own building. */
export function landmarksOf(s: Society, ready: boolean, self?: string): { name: string; index: number }[] {
  if (!ready) return [];
  return s.teams.flatMap((team) => {
    if (team.id === s.rootGroupId || team.id === self) return [];
    const index = team.mapBuilding ?? placedBuilding(s, team.id);
    return index === undefined ? [] : [{ name: team.name, index }];
  });
}

export interface BuildingPickerProps {
  s: Society;
  // The group choosing its building, which is no place to look near.
  self?: string | undefined;
  want: BuildingWant;
  // The building chosen so far, by its map index; none leaves it to the city.
  value: number | undefined;
  // The form field the choice submits as, inside a form: the index, or empty for the city's choice.
  name?: string | undefined;
  onChange?: ((index: number | undefined) => void) | undefined;
}

/** A searchable list of a real city's free buildings that suit `want`, "Let the city choose" first. */
export function BuildingPicker({ s, self, want, value, name, onChange }: BuildingPickerProps): React.JSX.Element {
  const [ready, setReady] = React.useState(() => streetDataReady(s));
  const [query, setQuery] = React.useState("");
  const [chosen, choose] = React.useState(value);
  React.useEffect(() => choose(value), [value]);
  const setChosen = (index: number | undefined): void => { choose(index); onChange?.(index); };
  React.useEffect(() => {
    if (ready) return;
    let live = true;
    void loadStreetData(s).then(() => { if (live) setReady(true); }, () => {});
    return () => { live = false; };
  }, [ready, s]);
  // The groups' buildings are known once the city is laid out, which an edit starts again: list them afresh then.
  const [layouts, laidOut] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => onMapLaidOut(laidOut), []);
  // The place to look near keeps its name while the city lays itself out again after a pick.
  const [near, setNear] = React.useState<{ name: string; index: number } | undefined>(undefined);
  const known = landmarksOf(s, ready, self), places = near && !known.some((place) => place.index === near.index) ? [near, ...known] : known;
  const choices = React.useMemo(() => ready ? mapBuildingChoices(s, want, query, 40, near?.index) : [],
    [ready, s, want, query, near, layouts]);
  const saved = React.useMemo(() => ready && value !== undefined ? mapBuildingChoice(s, value) : undefined, [ready, s, value]);
  const home = want === "home";
  return <div className="building-picker">
    {name && <input type="hidden" name={name} value={chosen ?? ""} />}
    <label className="field building-search"><span>Find a building</span>
      <input type="search" aria-label="Find a building" placeholder="Address, street or kind (cafe, school)" autoComplete="off" value={query}
        onChange={(event) => setQuery(event.currentTarget.value)} onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }} />
    </label>
    {places.length > 0 && <label className="field building-near"><span>Near</span>
      <select aria-label="Near" value={near?.index ?? ""}
        onChange={(event) => setNear(places.find((place) => String(place.index) === event.currentTarget.value))}>
        <option value="">The others, anywhere</option>
        {places.map((place) => <option key={place.index} value={place.index}>{place.name}</option>)}
      </select>
    </label>}
    <div className="building-list" role="radiogroup" aria-label="Buildings" aria-busy={!ready}>
      <label className="building-option">
        <input type="radio" checked={chosen === undefined} onChange={() => setChosen(undefined)} />
        <span><b>Let the city choose</b><small>{home ? "A free home near the others" : "A free building that fits, near the others"}</small></span>
      </label>
      {saved && <Option choice={saved} checked={chosen === saved.index} onPick={() => setChosen(saved.index)} />}
      {choices.filter((choice) => choice.index !== saved?.index).map((choice) =>
        <Option key={choice.index} choice={choice} checked={chosen === choice.index} onPick={() => setChosen(choice.index)} away={near?.name} />)}
      {!ready && <p className="form-note">Loading the city's buildings…</p>}
      {ready && query && !choices.length && <p className="form-note">No free {home ? "home" : "building"} matches “{query}”.</p>}
    </div>
  </div>;
}

