// Each agent's mind, as its profile sets it, wakes when the session plays and holds still while it is paused.
// There is no run to start by hand: bodies, rules, models and narrator voices all come from the agents' profiles.
import * as React from "react";
import { readAgentModel, societyNetworks, type Society } from "@noopolis/model";
import { innerRunModel, onMindEvent, ownRunModel, pauseProfileRun, runsInWorld, startProfileRun, stopProfileRun, useConfiguredModels } from "../shared/index.ts";

export interface MindLine { agent: string; text: string; kind: string }

export interface MindRun {
  /** "running" while minds are awake, "idle" otherwise; empty when no agent has a mind. */
  phase: "" | "running" | "idle";
  note: string;
  lines: readonly MindLine[];
}

const quote = (text: string | undefined): string => "“" + (text ?? "") + "”";

// The settings each project's minds run on, kept past a remount of the clock (a view switch, a panel opening), so
// minds already awake go on instead of waking for the first time again.
const awake = new Map<string, { key: string; stop?: ReturnType<typeof setTimeout> }>();

/** Wakes the society's minds while `playing`. The city clock never waits for them. */
export function useProfileMinds(project: Society, playing: boolean): MindRun {
  const minded = project.people.filter(runsInWorld(project));
  // A model picked or set up in Settings > Providers, or a profile's voice, starting memory or networks changed
  // while the session plays, wakes the minds again on it.
  const narrator = useConfiguredModels()[0]?.ref ?? "";
  const key = minded.length ? JSON.stringify([narrator, societyNetworks(project), minded.map((person) =>
    [person.id, person.mind, readAgentModel(person), ownRunModel(person)?.ref ?? "", innerRunModel(project, person)?.ref ?? "", person.soul ?? "", person.seed ?? ""])]) : "";
  const projectRef = React.useRef(project);
  projectRef.current = project;
  const [run, setRun] = React.useState<MindRun>({ phase: "", note: "", lines: [] });
  React.useEffect(() => {
    const id = project.id, current = awake.get(id);
    if (!key) {
      if (current) { clearTimeout(current.stop); stopProfileRun(id); awake.delete(id); }
      return;
    }
    if (current?.stop !== undefined) { clearTimeout(current.stop); delete current.stop; }
    if (playing && current?.key !== key) {
      const { started: count, missing, quiet } = startProfileRun(projectRef.current);
      awake.set(id, { key });
      const note = [
        missing.length ? "No model for " + missing.join(", ") + ". Pick one in each agent's Mind tab." : "",
        quiet.length ? "No chat model, so the inner parts of " + quiet.join(", ") + " stay quiet and they follow their rules. Set one up in Settings > Providers." : "",
      ].filter(Boolean).join(" ") || (count ? "started" : "");
      setRun((old) => ({ ...old, phase: count ? "running" : "idle", note }));
    } else if (current) {
      pauseProfileRun(id, !playing);
      if (current.key === key) setRun((old) => (old.phase ? old : { ...old, phase: "running" }));
    }
  }, [key, playing]);
  // Leaving the project stops its minds; a remount that follows at once keeps them.
  React.useEffect(() => () => {
    const current = awake.get(project.id);
    if (current) current.stop = setTimeout(() => { stopProfileRun(project.id); awake.delete(project.id); }, 0);
  }, [project.id]);
  React.useEffect(() => {
    const names = new Map(project.people.map((person) => [person.id, person.name]));
    return onMindEvent((id, event) => {
      if (id !== project.id) return;
      if (event.kind === "state") {
        setRun((old) => ({ ...old, phase: event.phase === "idle" ? "idle" : "running", note: event.note ?? old.note }));
        return;
      }
      const who = names.get(event.agent ?? "") ?? event.agent ?? "";
      const text = event.kind === "council" ? "inner council: followed " + (event.council?.winner || "no one") + " (" + (event.council?.pushes.map((push) => push.part).join(", ") ?? "") + " spoke)"
        : event.kind === "voice" ? quote(event.text)
        : event.kind === "say" ? "says at " + (event.where ?? "") + ": " + quote(event.text)
          : (event.text ?? "") + (event.reason ? " (" + event.reason + ")" : "");
      setRun((old) => ({ ...old, lines: [...old.lines, { agent: who, text, kind: event.kind }].slice(-30) }));
    });
  }, [project.id, project.people]);
  return key ? run : { phase: "", note: "", lines: [] };
}
