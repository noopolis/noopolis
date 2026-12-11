// The one way to start a simulation: a name and where it starts, picked from pictures: an empty town (the
// default) or another blank world, a real city or a ready-made simulation. Teams and organizations without a world are a
// quiet link below.
import * as React from "react";
import { blueprintRegistry } from "@noopolis/model";
import {
  isPlaceStart, libraryKind, placeExample, placeStarts, presetCoverId, presetStats, projectFromTemplate, projectTemplates, type LibraryWorkspace,
} from "../../simulation/catalog/index.ts";
import { CoverPicker, Icon, LinkButton, type CoverPickerItem } from "@noopolis/ui/react";
import { blueprints, skins } from "../../worlds/contract/index.ts";
import { SkinPreview, WorldCover } from "../shared/index.ts";

// The world presets that are not a real city's map.
const madeUp = new Set(["city", "metropolis"]);
const TEMPLATE = "template:";

/** The picker's groups: blank worlds first (the empty town, then made-up places), real cities, ready-made simulations. */
function useChoices(data: LibraryWorkspace): { id: string; label: string; options: CoverPickerItem<string>[] }[] {
  return React.useMemo(() => {
    // A world preset previews as its skin on its layout, and a city only ever with its own picture.
    const world = (id: string): React.ReactNode => {
      const preset = blueprintRegistry.get(id);
      return <SkinPreview id={preset?.skin ?? id} layout={preset?.layout} findExample={placeExample} decorative />;
    };
    const presets = projectTemplates(data).filter((p) => !p.id.startsWith("project:") && libraryKind(p) === "society");
    return [
      { id: "blank", label: "Start blank", options: [
        { id: "", label: "Empty town", detail: "Add people and places as you go.", keywords: "new nothing scratch",
          cover: <span className="empty-town-art" /> },
        ...blueprints.all.filter((each) => madeUp.has(each.id) && each.id !== "city")
          .map((each) => ({ id: each.id, label: each.name, detail: each.description, keywords: "made-up", cover: world(each.id) })),
        ...skins.all.filter((each) => !blueprintRegistry.get(each.id))
          .map((each) => ({ id: each.id, label: each.name, keywords: "made-up", cover: world(each.id),
            detail: isPlaceStart(each.id) ? placeStarts[each.id].detail : each.description })),
      ] },
      { id: "cities", label: "Real cities", options: blueprints.all.filter((each) => !madeUp.has(each.id)).map((each) => ({
        id: each.id, label: each.name, detail: each.description, keywords: each.tags.join(" ") + " city map", cover: world(each.id),
      })) },
      { id: "presets", label: "Ready-made simulations", options: presets.map((p) => {
        const design = p.societyPreset ?? projectFromTemplate(p);
        const skin = skins.resolve(design);
        return {
          id: TEMPLATE + p.id, label: p.name, detail: presetStats(design, "society").text,
          keywords: ["preset example", design.description, ...design.teams.map((team) => team.name + " " + (team.description ?? ""))].join(" "),
          cover: <WorldCover project={design} kind={skin.id} coverId={presetCoverId(p)} label="" />,
        };
      }) },
    ];
  }, [data]);
}

/** Makes the project: its name, kind, world and, for a ready-made one, its template. */
export type CreateProject = (name: string, type: string, world: string, template?: string) => void;

export function NewSimulation({ data, onCreate }: { data: LibraryWorkspace; onCreate: CreateProject }): React.JSX.Element {
  const groups = useChoices(data);
  const [choice, setChoice] = React.useState("");
  const name = React.useRef<HTMLInputElement>(null);
  const chosen = groups.flatMap((group) => group.options).find((option) => option.id === choice);
  const placeholder = choice ? chosen?.label ?? "Untitled simulation" : "Untitled simulation";
  function create(value = choice): void {
    const typed = name.current?.value.trim() || "";
    const label = groups.flatMap((group) => group.options).find((option) => option.id === value)?.label;
    const title = typed || (value ? label ?? placeholder : "Untitled simulation");
    if (value.startsWith(TEMPLATE)) onCreate(title, "society", "", value.slice(TEMPLATE.length));
    else onCreate(title, "society", value);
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
        <CoverPicker label="Where it happens" name="world" value={choice} groups={groups} onChange={setChoice}
          onConfirm={create} searchLabel="Search cities and ready-made simulations"
          emptyText="No city or simulation matches. Try another name." />
      </fieldset>
      <footer className="create-actions">
        <p className="create-other">
          Only designing agents to export?
          <LinkButton data-action="starter" data-id="organization">Start an organization</LinkButton>
          <LinkButton data-action="starter" data-id="team">Start a team</LinkButton>
        </p>
        <button type="submit" className="button coral-action">
          <Icon name="plus" />
          Create simulation
        </button>
      </footer>
    </form>
  );
}
