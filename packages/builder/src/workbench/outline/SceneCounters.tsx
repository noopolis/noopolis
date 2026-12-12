import * as React from "react";
import { nameFromId, type SceneDynamics, type Society } from "@noopolis/model";
import { getSessionStats, subscribeSessionStats } from "../shared/index.ts";

export function SceneCounters({ project, scene }: { project: Society; scene: SceneDynamics }): React.JSX.Element {
  const [stats, update] = React.useState(() => getSessionStats(project));
  React.useEffect(() => {
    const sync = () => update(getSessionStats(project));
    sync();
    return subscribeSessionStats(sync);
  }, [project]);
  const { counts, probes } = stats.scene ?? {};
  const places = new Set(Object.values(scene.queues).map(queue => queue.at));
  const place = places.size === 1 && project.teams.find(team => places.has(team.id));
  const counter = (id: string, label: string, initial = 0) => <div key={id}>
    <dt>{label}</dt><dd data-counter={id}>{counts?.[id] ?? initial}</dd>
  </div>;
  return <section className="scene-counters" aria-label="Scene counters" data-scene-tick={stats.scene && stats.tick}>
    <header><b>{place ? place.name : "Scene"}</b><time>{stats.simTime}</time></header>
    <dl>
      {Object.keys(scene.queues).map(id => counter(id, nameFromId(id) + " waiting"))}
      {Object.entries(scene.stocks).map(([id, n]) => counter(id, nameFromId(id), n))}
      {Object.keys(scene.sources).map(id => counter(id, nameFromId(id) + " arrivals"))}
    </dl>
    {Object.keys(scene.probes).length > 0 && <>
      <b>Probes</b>
      <dl>{Object.keys(scene.probes).map(id => {
        const result = probes?.find(p => p.probeId === "scene_" + id);
        return <div key={id} title={result?.evidence.join(", ")}>
          <dt>{nameFromId(id)}</dt>
          <dd data-probe={id} data-passed={result?.passed}>
            {result ? (result.passed ? "Pass" : "Fail") + " · " + result.count : "Pending"}
          </dd>
        </div>;
      })}</dl>
    </>}
  </section>;
}
