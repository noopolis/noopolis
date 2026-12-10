// Each agent's mind, as its profile sets it, wakes when the session plays and holds still while it is paused.
// There is no run to start by hand: bodies, rules, models and narrator voices all come from the agents' profiles.
import * as React from "react";
import { readAgentModel, societyNetworks, type Society } from "@noopolis/model";
import { onMindEvent, pauseProfileRun, startProfileRun, stopProfileRun, useConfiguredModels } from "../shared/index.ts";

export interface MindLine { agent: string; text: string; kind: string }

export interface MindRun {
  /** "running" while minds are awake, "idle" otherwise; empty when no agent has a mind. */
  phase: "" | "running" | "idle";
  note: string;
  lines: readonly MindLine[];
}

const quote = (text: string | undefined): string => "“" + (text ?? "") + "”";

/** Wakes the society's minds while `playing`; `wait` holds the city clock until each mind answers. */
export function useProfileMinds(project: Society, playing: boolean, wait: boolean): MindRun {
  const minded = project.people.filter((person) => person.mind);
  // A model set up in Settings > Providers, or a profile's voice, starting memory or networks changed while the
  // session plays, wakes the minds again on it.
  const models = useConfiguredModels().map((model) => model.ref);
  const key = minded.length ? JSON.stringify([wait, models, societyNetworks(project),
    minded.map((person) => [person.id, person.mind, readAgentModel(person), person.soul ?? "", person.seed ?? ""])]) : "";
  const projectRef = React.useRef(project), started = React.useRef("");
  projectRef.current = project;
  const [run, setRun] = React.useState<MindRun>({ phase: "", note: "", lines: [] });
  React.useEffect(() => {
    if (!key) {
      if (started.current) stopProfileRun(project.id);
      started.current = "";
      return;
    }
    if (playing && started.current !== key) {
      const { started: count, missing } = startProfileRun(projectRef.current, { wait });
      started.current = key;
      const note = missing.length ? "No model for " + missing.join(", ") + ". Pick one in each agent's Mind tab." : count ? "started" : "";
      setRun((old) => ({ ...old, phase: count ? "running" : "idle", note }));
    } else if (started.current) pauseProfileRun(project.id, !playing);
  }, [key, playing]);
  React.useEffect(() => () => {
    if (started.current) stopProfileRun(project.id);
    started.current = "";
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
      const text = event.kind === "voice" ? quote(event.text)
        : event.kind === "say" ? "says at " + (event.where ?? "") + ": " + quote(event.text)
          : (event.text ?? "") + (event.reason ? " (" + event.reason + ")" : "");
      setRun((old) => ({ ...old, lines: [...old.lines, { agent: who, text, kind: event.kind }].slice(-30) }));
    });
  }, [project.id, project.people]);
  return key ? run : { phase: "", note: "", lines: [] };
}
