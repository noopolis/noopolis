import * as React from "react";
import { sceneKind } from "@noopolis/model";
import { createFinderMap } from "../worlds/manifest.ts";
import { createPlaceIndex } from "../worlds/contract/index.ts";
import { streetSceneModel } from "../worlds/contract/index.ts";
import { WorldCover } from "../workbench/shared/index.ts";

const layers = [["all", "Places"], ["agent", "Agents"], ["transit", "Stops"]];

function StreetPlacement({ project, model }) {
  const host = React.useRef(null), atlas = React.useRef(null);
  const [layer, setLayer] = React.useState("all"), [selected, setSelected] = React.useState(null);
  const { city, entries } = React.useMemo(() => {
    const city = model(project);
    return { city, entries: createPlaceIndex(city, project).entries };
  }, [model, project]);
  React.useEffect(() => {
    const map = createFinderMap(host.current, city, entries, { onPick: setSelected });
    atlas.current = map;
    return () => { atlas.current = null; map.dispose(); };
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

export function WorldPlacement({ project }) {
  const kind = sceneKind(project), model = streetSceneModel(kind);
  if (!project.people.length && !project.teams.length) return <p className="placement-empty">Add houses or agents to see their placement.</p>;
  if (model) return <StreetPlacement project={project} model={model} />;
  return <WorldCover project={project} kind={kind} label={"Layout of " + project.name} />;
}
