// Each agent's mind, as its profile sets it, wakes when the session plays and holds still while it is paused.
// There is no run to start by hand: bodies, rules, models and narrator voices all come from the agents' profiles.
import * as React from "react";
import type { Society } from "@noopolis/model";
import { savedRunValue, putRunValue } from "../../simulation/live/index.ts";
import { onMindEvent, pauseProfileRun, runsInWorld, startProfileRun, stopProfileRun, useConfiguredModels } from "../shared/index.ts";
import { rewound, applyMindEvent, mindRunKey, NO_MINDS, wakeWarning, type MindRun } from "./mind-run-state.ts";

export type { MindLine, MindRun } from "./mind-run-state.ts";

// The settings each project's minds run on, kept past a remount of the clock (a view switch, a panel opening), so
// minds already awake go on instead of waking for the first time again.
const awake = new Map<string, { key: string; stop?: ReturnType<typeof setTimeout> }>();

/** Wakes the society's minds while `playing`. The city clock never waits for a model. */
export function useProfileMinds(project: Society, playing: boolean, restored: boolean, tick?: number): MindRun {
  const minded = project.people.filter(runsInWorld(project));
  const key = mindRunKey(project, minded, useConfiguredModels()[0]?.ref ?? "");
  const projectRef = React.useRef(project);
  projectRef.current = project;
  const [run, setRun] = React.useState<MindRun>(NO_MINDS);
  const tickRef = React.useRef(tick);
  tickRef.current = tick;
  const lastTick = React.useRef(-1);
  React.useEffect(() => {
    if (tick === undefined) return;
    if (tick < lastTick.current) setRun(old => rewound(old, tick));
    lastTick.current = tick;
  }, [tick]);
  React.useEffect(() => {
    let open = true;
    void savedRunValue<MindRun["lines"]>("mindFeed", project.id).then((lines) => {
      if (open && lines?.length) setRun(old => ({ ...old, phase: old.phase || "idle", lines: [...lines, ...old.lines].slice(-30) }));
    }).catch(() => {});
    return () => { open = false; };
  }, [project.id]);
  React.useEffect(() => {
    if (run.lines !== NO_MINDS.lines) void putRunValue("mindFeed", project.id, run.lines).catch(() => {});
  }, [project.id, run.lines]);
  React.useEffect(() => {
    const id = project.id, current = awake.get(id);
    if (!key) {
      if (current) { clearTimeout(current.stop); stopProfileRun(id); awake.delete(id); }
      return;
    }
    if (current?.stop !== undefined) { clearTimeout(current.stop); delete current.stop; }
    if ((playing || restored) && current?.key !== key) {
      // The first wake of a saved run goes on with the day its people lived; a later change wakes them anew.
      const { started: count, missing, quiet } = startProfileRun(projectRef.current, !playing, restored && !current ? tickRef.current : undefined);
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
  React.useEffect(() => onMindEvent((id, event) => {
    if (id !== project.id) return;
    // People are looked up as each line arrives: one added or renamed since the minds woke is named, never its id.
    const nameOf = (agent: string): string => projectRef.current.people.find((person) => person.id === agent)?.name ?? agent;
    setRun((old) => applyMindEvent(old, event, nameOf, tickRef.current));
  }), [project.id]);
  return key ? run : NO_MINDS;
}
