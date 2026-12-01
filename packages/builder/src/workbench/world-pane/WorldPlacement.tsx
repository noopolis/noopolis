// The World builder's placement preview: a street map with places, agents and stops, or the world cover.
import * as React from "react";
import { sceneKind, type Society } from "@noopolis/model";
import { createPlaceIndex, streetSceneModel } from "../../worlds/contract/index.ts";
import type { FinderMap } from "../../worlds/manifest.ts";
import { WorldCover, withWorlds } from "../shared/index.ts";

type Layer = "all" | "agent" | "transit";
const layers: [Layer, string][] = [["all", "Places"], ["agent", "Agents"], ["transit", "Stops"]];
type SceneModel = NonNullable<ReturnType<typeof streetSceneModel>>;
type StreetScene = ReturnType<SceneModel>;
type PlaceCity = Parameters<typeof createPlaceIndex>[0];
// A street scene carries the districts, buildings and memberships the place index reads.
const isPlaceCity = (city: StreetScene): city is StreetScene & PlaceCity =>
  city["districts"] instanceof Map && city["buildings"] instanceof Map && city["memberships"] instanceof Map;

function StreetPlacement({ project, model }: { project: Society; model: SceneModel }): React.JSX.Element {
  const host = React.useRef<HTMLDivElement>(null), atlas = React.useRef<FinderMap | null>(null);
  const [layer, setLayer] = React.useState<Layer>("all"), [selected, setSelected] = React.useState<string | null>(null);
  const { city, entries } = React.useMemo(() => {
    const city = model(project);
    if (!isPlaceCity(city)) throw Error("This street scene has no place index.");
    return { city, entries: createPlaceIndex(city, project).entries };
  }, [model, project]);
  React.useEffect(() => {
    const target = host.current;
    if (!target) return;
    let map: FinderMap | null = null, open = true;
    withWorlds((worlds) => {
      if (!open) return;
      map = worlds.createFinderMap(target, city, entries, { onPick: setSelected });
      atlas.current = map;
    });
    return () => { open = false; atlas.current = null; map?.dispose(); };
  }, [city, entries]);
  const available = layers.filter(([id]) => id === "all" || entries.some(item => item.type === id));
  const type = available.some(([id]) => id === layer) ? layer : "all";
  const matches = React.useMemo(() => type === "all" ? entries : entries.filter(item => item.type === type), [entries, type]);
  const active = matches.find(item => item.id === selected);
  React.useEffect(() => { atlas.current?.update({ matches, type, activeId: active?.id }); }, [matches, type, active]);
  return <>
    <div className="placement-toolbar" role="group" aria-label="Map layers">
      {available.map(([id, label]) => <button key={id} type="button" aria-pressed={type === id}
        onClick={() => { setLayer(id); setSelected(null); }}>{label}</button>)}
    </div>
    <div className="placement-atlas" ref={host} />
    <p className="placement-caption">{active ? [active.name, active.detail].filter(Boolean).join(" · ")
      : type === "agent" ? "Agents are shown at their assigned buildings."
      : type === "transit" ? "Stops and terminals on the selected services." : "Select a building or station to see its name."}</p>
  </>;
}

export function WorldPlacement({ project }: { project: Society }): React.JSX.Element {
  const kind = sceneKind(project), model = streetSceneModel(kind);
  if (!project.people.length && !project.teams.length) return <p className="placement-empty">Add houses or agents to see their placement.</p>;
  if (model) return <StreetPlacement project={project} model={model} />;
  return <WorldCover project={project} kind={kind} label={"Layout of " + project.name} />;
}
