// The one way to start a simulation: a name and where it starts, picked from pictures. Our picks come first, as large
// cards, then real cities, one card each; a city with ready-made simulations on its map offers them as ways to start it, beside Empty. Then the
// empty town and the other made-up worlds, then the ready-made simulations on no city's map. The bar above Create
// always says what is chosen, even while a search hides its card. A city too large for one world (Buenos Aires) starts
// empty in the area picked under it, the whole city round its centre by default. Teams and organizations are a quiet
// link below.
import * as React from "react";
import { blueprintRegistry } from "@noopolis/model";
import { placeExample, type LibraryWorkspace } from "../../simulation/catalog/index.ts";
import { CoverPicker, Icon, LinkButton, Segmented, type CoverPickerItem } from "@noopolis/ui/react";
import { skins, startAreas } from "../../worlds/contract/index.ts";
import { WorldCover } from "../shared/index.ts";
import {
  cityLine, cityStarts, defaultName, peopleWord, startGroups, startLabel, TEMPLATE, worldLine, type PresetOption, type StartGroups, type WorldOption,
} from "./start-choices.ts";

const EMPTY_TOWN: WorldOption = { id: "", name: "Empty town", description: "A small made-up town. Add people and places as you go.", tags: [], layout: undefined };

// A world previews as its skin on its layout, and a city only ever with its own picture.
function worldCover(id: string, starts: readonly PresetOption[] = []): React.ReactNode {
  const preset = blueprintRegistry.get(id);
  const kind = preset?.skin ?? id;
  const example = placeExample(kind, preset?.layout);
  if (example) return <WorldCover project={example.project} kind={kind} coverId={example.coverId} label="" />;
  const cityStart = starts.find((start) => start.coverId && start.design);
  return cityStart ? presetCover(cityStart) : null;
}

function presetCover(preset: PresetOption): React.ReactNode {
  return preset.design ? <WorldCover project={preset.design} kind={skins.resolve(preset.design).id} coverId={preset.coverId} label="" /> : null;
}

function useGroups(starts: StartGroups): { id: string; label: string; large?: boolean; options: CoverPickerItem<string>[] }[] {
  return React.useMemo(() => [
    { id: "picks", label: "Our picks", large: true, options: starts.picks.map((pick) => ({
      id: pick.id, label: pick.name, detail: pick.description, keywords: "pick story " + (pick.design?.description ?? ""), cover: presetCover(pick),
    })) },
    { id: "cities", label: "Real cities", options: starts.cities.map((card) => ({
      id: card.id, label: card.name, detail: cityLine(card), cover: worldCover(card.id, cityStarts(card)),
      keywords: [card.description, card.tags.join(" "), "city map", ...cityStarts(card).map((start) => start.name + " " + start.description)].join(" "),
    })) },
    { id: "blank", label: "Made-up worlds", options: [
      { id: "", label: EMPTY_TOWN.name, detail: "Add people as you go", keywords: "new nothing scratch blank", cover: <span className="empty-town-art" /> },
      ...starts.blank.map((each) => ({ id: each.id, label: each.name, detail: worldLine(each.id), keywords: "made-up blank " + each.description, cover: worldCover(each.id) })),
    ] },
    { id: "presets", label: "Ready-made simulations", options: starts.rest.map((preset) => ({
      id: preset.id, label: preset.name, detail: peopleWord(preset.people), keywords: "preset example " + preset.description, cover: presetCover(preset),
    })) },
  ], [starts]);
}

/** Makes the project: its name, kind, world and, for a ready-made one, its template. */
export type CreateProject = (name: string, type: string, world: string, template?: string, area?: string) => void;

export function NewSimulation({ data, onCreate }: { data: LibraryWorkspace; onCreate: CreateProject }): React.JSX.Element {
  const starts = React.useMemo(() => startGroups(data), [data]);
  const groups = useGroups(starts);
  const [choice, setChoice] = React.useState("");
  // How a city starts: "" empty, else a ready-made simulation on its map.
  const [start, setStart] = React.useState("");
  // Where an empty paged city starts: "" its centre, else one of its areas.
  const [area, setArea] = React.useState("");
  const name = React.useRef<HTMLInputElement>(null);
  const city = starts.cities.find((card) => card.id === choice);
  const cityOptions = city ? cityStarts(city) : [];
  const world: WorldOption | PresetOption | undefined = city ?? starts.blank.find((each) => each.id === choice)
    ?? [...starts.picks, ...starts.rest].find((each) => each.id === choice) ?? (choice ? undefined : EMPTY_TOWN);
  const preset = choice.startsWith(TEMPLATE) ? choice : cityOptions.some((each) => each.id === start) ? start : "";
  const presetName = [...starts.picks, ...starts.rest, ...cityOptions].find((each) => each.id === preset)?.name;
  const areas = React.useMemo(() => city ? startAreas(city.layout) : [], [city]);
  const areaName = areas.find((each) => each.id === area)?.name;
  const placeholder = defaultName(choice ? areaName ?? world?.name : undefined, presetName);
  function choose(next: string): void {
    const nextCity = starts.cities.find((card) => card.id === next);
    setChoice(next);
    setStart(nextCity?.defaultStart?.id ?? nextCity?.starts[0]?.id ?? "");
    setArea("");
  }
  function create(value = choice): void {
    const typed = name.current?.value.trim() || "";
    const directCity = value !== choice ? starts.cities.find((card) => card.id === value) : undefined;
    const template = value === choice
      ? preset
      : value.startsWith(TEMPLATE)
        ? value
        : directCity?.defaultStart?.id ?? directCity?.starts[0]?.id ?? "";
    const directPreset = directCity ? cityStarts(directCity).find((each) => each.id === template)?.name : undefined;
    const label = value === choice
      ? placeholder
      : defaultName(groups.flatMap((group) => group.options).find((option) => option.id === value)?.label, directPreset);
    const title = typed || label;
    if (template) onCreate(title, "society", "", template.slice(TEMPLATE.length));
    else onCreate(title, "society", value, undefined, value === choice && area ? area : undefined);
  }
  return (
    <form id="blank-project" className="new-simulation" data-kind="society"
      onSubmit={(event) => { event.preventDefault(); create(); }}>
      <label className="project-name">
        Name
        <input ref={name} name="name" autoComplete="off" placeholder={placeholder} maxLength={120} />
      </label>
      <fieldset className="new-simulation-world">
        <legend>Where it happens</legend>
        <CoverPicker label="Where it happens" name="world" value={choice} groups={groups} onChange={choose}
          onConfirm={create} searchLabel="Search cities and ready-made simulations"
          emptyText="No city or simulation matches. Try another name." />
        <p className="create-other">
          Only designing agents to export?
          <LinkButton data-action="starter" data-id="organization">Start an organization</LinkButton>
          <LinkButton data-action="starter" data-id="team">Start a team</LinkButton>
        </p>
      </fieldset>
      <footer className="create-actions">
        <div className="new-simulation-chosen" aria-live="polite">
          <p><span>Creating in</span> <strong>{world?.name ?? "Untitled simulation"}</strong></p>
          {city && cityOptions.length ? (
            <Segmented label={"How " + city.name + " starts"} value={preset} onChange={setStart} className="new-simulation-start"
              options={[...cityOptions.map((each) => ({ id: each.id, label: startLabel(each) })), { id: "", label: "Empty" }]} />
          ) : areas.length ? null : <p className="new-simulation-about">{world?.description}</p>}
          {areas.length && !preset ? (
            <label className="new-simulation-area">
              <span>Area</span>
              <select aria-label={"Where in " + (city?.name ?? "the city")} value={area} onChange={(event) => { setArea(event.currentTarget.value); }}>
                <option value="">Whole city, from the centre</option>
                {areas.map((each) => <option key={each.id} value={each.id}>{each.name}</option>)}
              </select>
            </label>
          ) : null}
        </div>
        <button type="submit" className="button coral-action">
          <Icon name="plus" />
          Create simulation
        </button>
      </footer>
    </form>
  );
}
