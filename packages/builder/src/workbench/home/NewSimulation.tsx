// Where a new society happens, picked from pictures: our picks first, then real cities, one card each; a city with
// ready-made simulations on its map offers them as ways to start it, beside Empty. Then the empty town and the other
// made-up worlds, then the ready-made simulations on no city's map. A city too large for one world (Buenos Aires)
// starts empty in the area picked under it, the whole city round its centre by default. The setup step
// (ProjectSetup.tsx) shows the choice on its card and this picker behind its world button.
import * as React from "react";
import { blueprintRegistry } from "@noopolis/model";
import { placeExample, startSimulation, type LibraryWorkspace } from "../../simulation/catalog/index.ts";
import { CoverPicker, Segmented, type CoverPickerItem } from "@noopolis/ui/react";
import { skins, startAreas } from "../../worlds/contract/index.ts";
import { WorldCover } from "../shared/index.ts";
import { KindArt } from "./home-parts.tsx";
import {
  cityLine, cityStarts, defaultName, peopleWord, startGroups, startLabel, TEMPLATE, worldLine, type PresetOption, type StartGroups, type WorldOption,
} from "./start-choices.ts";
import type { SetupStart } from "./setup-start.ts";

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

/** A new society's start: where it happens, how a city starts and in which area, and how to create it. */
export function useSocietyStart(data: LibraryWorkspace, onCreate: CreateProject): SetupStart {
  const starts = React.useMemo(() => startGroups(data), [data]);
  const groups = useGroups(starts);
  const [choice, setChoice] = React.useState(() => starts.picks[0]?.id ?? "");
  // How a city starts: "" empty, else a ready-made simulation on its map.
  const [start, setStart] = React.useState("");
  // Where an empty paged city starts: "" its centre, else one of its areas.
  const [area, setArea] = React.useState("");
  const city = starts.cities.find((card) => card.id === choice);
  const cityOptions = city ? cityStarts(city) : [];
  const world: WorldOption | PresetOption | undefined = city ?? starts.blank.find((each) => each.id === choice)
    ?? [...starts.picks, ...starts.rest].find((each) => each.id === choice) ?? (choice ? undefined : EMPTY_TOWN);
  const preset = choice.startsWith(TEMPLATE) ? choice : cityOptions.some((each) => each.id === start) ? start : "";
  const presetOption = [...starts.picks, ...starts.rest, ...cityOptions].find((each) => each.id === preset);
  const areas = React.useMemo(() => city ? startAreas(city.layout) : [], [city]);
  const areaName = areas.find((each) => each.id === area)?.name;
  function choose(next: string): void {
    const nextCity = starts.cities.find((card) => card.id === next);
    setChoice(next);
    setStart(nextCity?.defaultStart?.id ?? nextCity?.starts[0]?.id ?? "");
    setArea("");
  }
  const design = React.useMemo(() => presetOption?.design ?? startSimulation("Untitled simulation", "society", choice, area || undefined),
    [presetOption, choice, area]);
  // The whole of Amsterdam shows the board's labelled map; Empty town shows its own town illustration; every other world shows its own picture.
  const boardMap = (presetOption?.layout ?? world?.layout) === "amsterdam";
  const cover = boardMap
    ? null
    : !choice
      ? <span className="empty-town-art" />
      : presetOption
        ? presetCover(presetOption)
        : city
          ? worldCover(city.id, cityOptions)
          : worldCover(choice);
  return {
    world: areaName ?? world?.name ?? "Untitled simulation",
    design,
    sample: !!preset,
    cover: cover ?? <KindArt kind="society" />,
    defaultName: defaultName(choice ? areaName ?? world?.name : undefined, presetOption?.name),
    create: (name) => {
      if (preset) onCreate(name, "society", "", preset.slice(TEMPLATE.length));
      else onCreate(name, "society", choice, undefined, area || undefined);
    },
    picker: (
      <div className="new-simulation" data-kind="society">
        <CoverPicker label="Where it happens" name="world" value={choice} groups={groups} onChange={choose}
          searchLabel="Search cities and ready-made simulations" emptyText="No city or simulation matches. Try another name." />
        {city && cityOptions.length ? (
          <Segmented label={"How " + city.name + " starts"} value={preset} onChange={setStart} className="new-simulation-start"
            options={[...cityOptions.map((each) => ({ id: each.id, label: startLabel(each) })), { id: "", label: "Empty" }]} />
        ) : null}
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
    ),
  };
}
