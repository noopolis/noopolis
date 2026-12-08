// The world fields of the society and group forms: a world preset first (layout and skin in one choice), then
// layout, skin (looks only) and behavior on their own; a district's realm, polity and overrides; a place's
// affordances. Every list comes from the registries; the forms read the fields with FormData.
import * as React from "react";
import {
  blueprintRegistry, districtRecord, layoutEngine, minuteOf, placeAffordanceKinds, placeApparatusKinds, placeNeeds, rendererRegistry,
  type MapArea, type PlaceAffordance, type Society, type Team,
} from "@noopolis/model";
import type { Choices } from "../../ui/components.ts";
import { behaviors, blueprints, layouts, mapAreas, skins } from "../../worlds/contract/index.ts";
import { SkinSample } from "./SkinSample.tsx";

function Select({ title, name, value, choices, onChange }: {
  title: string; name: string; value: string; choices: Choices; onChange?: (value: string) => void;
}): React.JSX.Element {
  return <label className="field">
    <span>{title}</span>
    <select aria-label={title} name={name} value={value} onChange={(event) => onChange?.(event.currentTarget.value)}>
      {choices.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
    </select>
  </label>;
}

// Where on a real city's map the society is laid out: the whole map at its real addresses, or one of the city's
// areas, its places then taking buildings there by kind and size (docs/cities.md).
function MapAreaField({ layout, area }: { layout: string; area: MapArea | undefined }): React.JSX.Element | null {
  const areas = mapAreas(layout);
  if (!areas.length) return null;
  const choices: Choices = [["", "Whole map (real addresses)"], ...areas.map((each): [string, string] => [each.id, each.name]),
    ...area && "polygon" in area ? [["drawn", "Drawn area"] as [string, string]] : []];
  const [value, setValue] = React.useState(area ? "area" in area ? area.area : "drawn" : "");
  return <Select title="Map area" name="mapArea" value={value} choices={choices} onChange={setValue} />;
}

export interface WorldFieldsProps {
  blueprint: string | undefined;
  layout: string | undefined;
  skin: string | undefined;
  // The behavior field: the node's own reference, or null to leave behavior out of this form.
  behavior: string | undefined | null;
  // The layout and skin the node shows when it names none: its parent's, or the project's default.
  inherited: { layout: string; skin: string };
  nested: boolean;
  // The project's area of its real city: shown when the layout is a real city's.
  mapArea?: MapArea | undefined;
}

// A world preset sets the layout and skin selects to its bundle; changing either one makes the world custom.
export function WorldFields({ blueprint, layout, skin, behavior, inherited, nested, mapArea }: WorldFieldsProps): React.JSX.Element {
  const [state, setState] = React.useState({ blueprint: blueprint ?? "", layout: layout ?? "", skin: skin ?? "", behavior: behavior ?? "" });
  const shownSkin = state.skin || inherited.skin;
  const engine = rendererRegistry.get(shownSkin)?.engine;
  const shownLayout = state.layout && layoutEngine(state.layout) === engine ? state.layout : inherited.layout;
  const inherit = nested ? "Inherit from parent" : "Default";
  const presets: Choices = [["", "Custom (choose below)"], ...blueprints.all.map((each): [string, string] => [each.id, each.name])];
  const layoutChoices: Choices = [["", inherit + " (" + (layouts.get(inherited.layout)?.name ?? inherited.layout) + ")"],
    ...layouts.all.map((each): [string, string] => [each.id, each.name + (each.engine === engine ? "" : " · " + each.engine)])];
  const skinChoices: Choices = [["", inherit + " (" + (skins.get(inherited.skin)?.name ?? inherited.skin) + ")"],
    ...skins.all.map((each): [string, string] => [each.id, each.name])];
  function preset(id: string): void {
    const chosen = blueprintRegistry.get(id);
    setState(chosen ? { ...state, blueprint: id, layout: chosen.layout, skin: chosen.skin } : { ...state, blueprint: "" });
  }
  return <fieldset className="world-fields" aria-label="World">
    <legend>World</legend>
    <Select title="World preset" name="blueprint" value={state.blueprint} choices={presets} onChange={preset} />
    <Select title="Layout" name="worldLayout" value={state.layout} choices={layoutChoices}
      onChange={(value) => setState({ ...state, layout: value, blueprint: "" })} />
    <Select title="Skin (looks only)" name="sceneRenderer" value={state.skin} choices={skinChoices}
      onChange={(value) => setState({ ...state, skin: value, blueprint: "" })} />
    <SkinSample skin={shownSkin} layout={shownLayout} />
    {!nested && <MapAreaField layout={shownLayout} area={mapArea} />}
    {behavior !== null && <Select title="Behavior" name="behavior" value={state.behavior}
      choices={nested ? [["", "Inherit from parent"], ...behaviors.choices.slice(1)] : behaviors.choices}
      onChange={(value) => setState({ ...state, behavior: value })} />}
  </fieldset>;
}

/** The district fields of a district group: realm, polity and the three axis overrides, each clearable. */
export function DistrictFields({ s, team }: { s: Society; team: Team }): React.JSX.Element {
  const record = districtRecord(s, team.id);
  const realms: Choices = [["primary", "Primary realm"], ...(s.realms ?? []).map((realm): [string, string] => [realm.id, realm.name])];
  const polities: Choices = [["", "No polity"], ...(s.polities ?? []).map((polity): [string, string] => [polity.id, polity.name])];
  const [realm, setRealm] = React.useState(record?.realmId ?? "primary");
  const [polity, setPolity] = React.useState(record?.polityId ?? "");
  const [layout, setLayout] = React.useState(record?.layout ?? "");
  const [skin, setSkin] = React.useState(record?.skin ?? "");
  const [behavior, setBehavior] = React.useState(record?.behavior ?? "");
  return <fieldset className="world-fields district-fields" aria-label="District overrides">
    <legend>District overrides</legend>
    {realms.length > 1 && <Select title="Realm" name="districtRealm" value={realm} choices={realms} onChange={setRealm} />}
    {polities.length > 1 && <Select title="Polity" name="districtPolity" value={polity} choices={polities} onChange={setPolity} />}
    <Select title="District layout" name="districtLayout" value={layout} onChange={setLayout}
      choices={[["", "No override"], ...layouts.all.map((each): [string, string] => [each.id, each.name])]} />
    <Select title="District skin" name="districtSkin" value={skin} onChange={setSkin}
      choices={[["", "No override"], ...skins.all.map((each): [string, string] => [each.id, each.name])]} />
    <Select title="District behavior" name="districtBehavior" value={behavior} onChange={setBehavior}
      choices={[["", "No override"], ...behaviors.choices.slice(1)]} />
  </fieldset>;
}

const clock = (minutes: number): string => String(Math.floor(minutes / 60)).padStart(2, "0") + ":" + String(minutes % 60).padStart(2, "0");
const blank: PlaceAffordance = { kind: "work", satisfies: ["work"] };

/**
 * A place's explicit affordances, kept as JSON in a hidden "affordances" field. "Defaults" stores none, so the place
 * kind and building use decide; "Explicit" stores the rows, and an empty list means the place offers nothing.
 */
export function AffordanceFields({ affordances }: { affordances: readonly PlaceAffordance[] | undefined }): React.JSX.Element {
  const [rows, setRows] = React.useState<PlaceAffordance[] | undefined>(affordances && [...affordances]);
  const update = (index: number, change: Partial<PlaceAffordance>): void =>
    setRows((rows ?? []).map((row, at) => (at === index ? { ...row, ...change } : row)));
  const hours = (row: PlaceAffordance, end: 0 | 1, value: string): Partial<PlaceAffordance> => {
    const both: [number, number] = [row.hours?.[0] ?? 0, row.hours?.[1] ?? 1440];
    both[end] = value ? minuteOf(value) : end ? 1440 : 0;
    return { hours: both };
  };
  return <fieldset className="world-fields affordance-fields" aria-label="Place affordances">
    <legend>Place affordances</legend>
    <input type="hidden" name="affordances" value={rows === undefined ? "" : JSON.stringify(rows)} />
    <Select title="Affordances" name="affordanceMode" value={rows === undefined ? "" : "explicit"}
      choices={[["", "Defaults from kind and building use"], ["explicit", "Explicit (only what is listed)"]]}
      onChange={(mode) => setRows(mode ? rows ?? [] : undefined)} />
    {rows?.map((row, index) => <div className="affordance-row" key={index} role="group" aria-label={"Affordance " + (index + 1)}>
      <Select title="Kind" name={"affordance-kind-" + index} value={row.kind} onChange={(kind) => update(index, { kind })}
        choices={[...new Set([row.kind, ...placeAffordanceKinds])].map((kind): [string, string] => [kind, kind])} />
      <label className="field"><span>Satisfies</span>
        <input aria-label="Satisfies" list="place-needs" value={row.satisfies.join(", ")}
          onChange={(event) => update(index, { satisfies: event.currentTarget.value.split(",").map((need) => need.trim()).filter(Boolean) })} />
      </label>
      <label className="field"><span>Opens</span>
        <input aria-label="Opens" type="time" value={row.hours ? clock(row.hours[0]) : ""} onChange={(event) => update(index, hours(row, 0, event.currentTarget.value))} />
      </label>
      <label className="field"><span>Closes</span>
        <input aria-label="Closes" type="time" value={row.hours ? clock(Math.min(row.hours[1], 1439)) : ""}
          onChange={(event) => update(index, hours(row, 1, event.currentTarget.value))} />
      </label>
      <Select title="Apparatus" name={"affordance-apparatus-" + index} value={row.apparatus ?? ""}
        choices={[["", "None"], ...placeApparatusKinds.map((kind): [string, string] => [kind, kind])]}
        onChange={(apparatus) => update(index, { apparatus: apparatus || undefined })} />
      <button type="button" className="button outline" onClick={() => setRows(rows.filter((_, at) => at !== index))}>Remove</button>
    </div>)}
    {rows !== undefined && <button type="button" className="button outline" onClick={() => setRows([...rows, blank])}>Add affordance</button>}
    {rows !== undefined && !rows.length && <p className="form-hint">This place offers nothing; no default is inferred.</p>}
    <datalist id="place-needs">{placeNeeds.map((need) => <option key={need} value={need} />)}</datalist>
  </fieldset>;
}
