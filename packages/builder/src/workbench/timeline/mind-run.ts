// Each agent's mind, as its profile sets it, wakes when the session plays and holds still while it is paused.
// There is no run to start by hand: bodies, rules, models and narrator voices all come from the agents' profiles.
import * as React from "react";
import { readAgentModel, societyNetworks, type Society } from "@noopolis/model";
import { onMindEvent, ownRunModel, type MindEvent, pauseProfileRun, startProfileRun, stopProfileRun, useConfiguredModels } from "../shared/index.ts";

export interface MindLine {
  agent: string;
  text: string;
  kind: string;
  /** The sim time the mind saw when it acted or spoke, and the session tick the line arrived on. */
  time?: string;
  tick?: number;
}

export interface MindRun {
  /** "running" while minds are awake, "idle" otherwise; empty when no agent has a mind. */
  phase: "" | "running" | "idle";
  note: string;
  lines: readonly MindLine[];
  /** The names of the minds thinking now. */
  thinking: readonly string[];
}

const QUIET = { phase: "", note: "", lines: [], thinking: [] } as const satisfies MindRun;

/** The run after one event from the minds, arriving on session `tick`, each agent named by `nameOf` as it arrives. */
export function withMindEvent(run: MindRun, event: MindEvent, nameOf: (agent: string) => string, tick?: number): MindRun {
  if (event.kind === "state") {
    const phase = event.phase === "idle" ? "idle" : "running";
    if (event.note === "thinking" || event.note === "thought") {
      const who = nameOf(event.agent ?? ""), others = run.thinking.filter((name) => name !== who);
      return { ...run, phase, thinking: event.note === "thinking" && who ? [...others, who] : others };
    }
    return { ...run, phase, note: event.note ?? run.note, ...(phase === "idle" && { thinking: [] }) };
  }
  const line: MindLine = { agent: nameOf(event.agent ?? ""), text: feedLineText(event), kind: event.kind,
    ...(event.time && { time: event.time }), ...(tick !== undefined && { tick }) };
  return { ...run, lines: [...run.lines, line].slice(-30) };
}

/** The run after the session went back to `tick` (a reset, a jump into the past): lines from later ticks are gone. */
export function rewound(run: MindRun, tick: number): MindRun {
  return { ...run, lines: run.lines.filter((line) => line.tick !== undefined && line.tick <= tick) };
}

/** Who is thinking, in a few words, or nothing while no mind is. */
export function thinkingText(names: readonly string[]): string {
  if (!names.length) return "";
  const who = names.length > 2 ? names[0] + " and " + (names.length - 1) + " others" : names.join(" and ");
  return who + (names.length > 1 ? " are" : " is") + " thinking";
}

const quote = (text: string | undefined): string => "“" + (text ?? "") + "”";

/** A mind event as its one Feed line, after the agent's name. A line said aloud is one event, never also an act. */
export function feedLineText(event: MindEvent): string {
  const reason = event.reason ? " (" + event.reason + ")" : "";
  if (event.kind === "voice") return quote(event.text);
  if (event.kind === "say") return (event.verb ?? "says") + " at " + (event.spot ? "the " + event.spot : event.where ?? "") + ": " + quote(event.text) + reason;
  return (event.text ?? "") + reason;
}

// The settings each project's minds run on, kept past a remount of the clock (a view switch, a panel opening), so
// minds already awake go on instead of waking for the first time again.
const awake = new Map<string, { key: string; stop?: ReturnType<typeof setTimeout> }>();

/**
 * Wakes the society's minds while `playing`. The city clock never waits for them. Their lines clear when the session's
 * `tick` goes back (a reset or a jump into the past), as the Feed's own lines do.
 */
export function useProfileMinds(project: Society, playing: boolean, tick?: number): MindRun {
  const minded = project.people.filter((person) => person.mind);
  // A model picked or set up in Settings > Providers, or a profile's voice, starting memory or networks changed
  // while the session plays, wakes the minds again on it.
  const narrator = useConfiguredModels()[0]?.ref ?? "";
  const key = minded.length ? JSON.stringify([narrator, societyNetworks(project), minded.map((person) =>
    [person.id, person.mind, readAgentModel(person), ownRunModel(person)?.ref ?? "", person.soul ?? "", person.seed ?? ""])]) : "";
  const projectRef = React.useRef(project);
  projectRef.current = project;
  const [run, setRun] = React.useState<MindRun>(QUIET);
  const tickRef = React.useRef(tick);
  tickRef.current = tick;
  const lastTick = React.useRef(-1);
  React.useEffect(() => {
    if (tick === undefined) return;
    if (tick < lastTick.current) setRun((old) => rewound(old, tick));
    lastTick.current = tick;
  }, [tick]);
  React.useEffect(() => {
    const id = project.id, current = awake.get(id);
    if (!key) {
      if (current) { clearTimeout(current.stop); stopProfileRun(id); awake.delete(id); }
      return;
    }
    if (current?.stop !== undefined) { clearTimeout(current.stop); delete current.stop; }
    if (playing && current?.key !== key) {
      const { started: count, missing } = startProfileRun(projectRef.current);
      awake.set(id, { key });
      const note = missing.length ? "No model for " + missing.join(", ") + ". Pick one in each agent's Mind tab." : count ? "started" : "";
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
  React.useEffect(() => onMindEvent((id, event) => {
    if (id !== project.id) return;
    // People are looked up as each line arrives: one added or renamed since the minds woke is named, never its id.
    const nameOf = (agent: string): string => projectRef.current.people.find((person) => person.id === agent)?.name ?? agent;
    setRun((old) => withMindEvent(old, event, nameOf, tickRef.current));
  }), [project.id]);
  return key ? run : QUIET;
}
