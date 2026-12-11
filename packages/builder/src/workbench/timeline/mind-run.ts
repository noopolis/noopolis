// Each agent's mind, as its profile sets it, wakes when the session plays and holds still while it is paused.
// There is no run to start by hand: bodies, rules, models and narrator voices all come from the agents' profiles.
import * as React from "react";
import { readAgentModel, societyNetworks, type Society } from "@noopolis/model";
import { savedRunValue, putRunValue } from "../../simulation/live/index.ts";
import { liveWhereabouts, innerRunModel, onMindEvent, ownRunModel, pauseProfileRun, runsInWorld, startProfileRun, stopProfileRun, useConfiguredModels } from "../shared/index.ts";
import { applyMindEvent, NO_MINDS, wakeWarning, type MindRun } from "./mind-run-state.ts";

export type { MindLine, MindRun } from "./mind-run-state.ts";

// The settings each project's minds run on, kept past a remount of the clock (a view switch, a panel opening), so
// minds already awake go on instead of waking for the first time again.
const awake = new Map<string, { key: string; stop?: ReturnType<typeof setTimeout> }>();

/** Wakes the society's minds while `playing`. The city clock never waits for them. */
export function useProfileMinds(project: Society, playing: boolean, restored: boolean): MindRun {
  const minded = project.people.filter(runsInWorld(project));
  // A model picked or set up in Settings > Providers, or a profile's voice, starting memory or networks changed
  // while the session plays, wakes the minds again on it.
  const narrator = useConfiguredModels()[0]?.ref ?? "";
  const key = minded.length ? JSON.stringify([narrator, societyNetworks(project), minded.map((person) =>
    [person.id, person.mind, readAgentModel(person), ownRunModel(person)?.ref ?? "", innerRunModel(project, person)?.ref ?? "", person.soul ?? "", person.seed ?? ""])]) : "";
  const projectRef = React.useRef(project);
  projectRef.current = project;
  const [run, setRun] = React.useState<MindRun>(NO_MINDS);
  React.useEffect(() => {
    let open = true;
    void savedRunValue<MindRun["lines"]>("mindFeed", project.id).then((lines) => {
      if (open && lines) setRun(old => ({ ...old, phase: old.phase || "idle", lines: [...lines, ...old.lines].slice(-30) }));
    }).catch(() => {});
    return () => { open = false; };
  }, [project.id]);
  React.useEffect(() => {
    if (run.lines.length) void putRunValue("mindFeed", project.id, run.lines).catch(() => {});
  }, [project.id, run.lines]);
  React.useEffect(() => {
    const id = project.id, current = awake.get(id);
    if (!key) {
      if (current) { clearTimeout(current.stop); stopProfileRun(id); awake.delete(id); }
      return;
    }
    if (current?.stop !== undefined) { clearTimeout(current.stop); delete current.stop; }
    if ((playing || restored) && current?.key !== key) {
      const { started: count, missing, quiet } = startProfileRun(projectRef.current, !playing);
      awake.set(id, { key });
      const warning = wakeWarning(missing, quiet);
      setRun((old) => ({ ...old, phase: count ? "running" : "idle", note: count ? "started" : "", warning }));
    } else if (current) {
      pauseProfileRun(id, !playing);
      if (current.key === key) setRun((old) => (old.phase ? old : { ...old, phase: "running" }));
    }
  }, [key, playing, restored]);
  // Leaving the project stops its minds; a remount that follows at once keeps them.
  React.useEffect(() => () => {
    const current = awake.get(project.id);
    if (current) current.stop = setTimeout(() => { stopProfileRun(project.id); awake.delete(project.id); }, 0);
  }, [project.id]);
  React.useEffect(() => {
    const names = new Map(project.people.map((person) => [person.id, person.name]));
    return onMindEvent((id, event) => {
      if (id === project.id) setRun((old) => applyMindEvent(old, event, (agent) => names.get(agent) ?? agent, liveWhereabouts(id, event.agent ?? "")?.tick));
    });
  }, [project.id, project.people]);
  return key ? run : NO_MINDS;
}
