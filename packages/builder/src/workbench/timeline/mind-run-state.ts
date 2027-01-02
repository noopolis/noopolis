// What the clock shows of a society's minds: whether they run, the run's own last note, a warning set when they
// woke (agents without a model, inner minds that stay quiet) and the last lines. The worker's notes never hide the
// warning: it holds until the minds wake again.
import { ownChoice, readAgentModel, societyNetworks, type Person, type Society } from "@noopolis/model";
import { innerRunModel, ownRunModel, type MindEvent } from "../shared/index.ts";

export interface MindLine { time?: string; tick?: number | undefined; agent: string; text: string; kind: string }

export interface MindRun {
  /** "running" while minds are awake, "idle" otherwise; empty when no agent has a mind. */
  phase: "" | "running" | "idle";
  note: string;
  /** The clock of the morning people live before the first step; undefined once they are through. */
  morning?: string | undefined;
  /** Set when the minds wake: who cannot think, and why. */
  warning: string;
  thinking: readonly string[];
  lines: readonly MindLine[];
}

export const NO_MINDS: MindRun = { phase: "", note: "", warning: "", thinking: [], lines: [] };

/** The warning for a wake: LLM agents without a model, and inner minds with no chat model at all. */
export function wakeWarning(missing: readonly string[], quiet: readonly string[]): string {
  return [
    missing.length ? "No model for " + missing.join(", ") + ". Pick one in each agent's Mind tab." : "",
    quiet.length ? "No chat model, so the inner parts of " + quiet.join(", ") + " stay quiet and they follow their rules. Set one up in Settings > Providers." : "",
  ].filter(Boolean).join(" ");
}

const quote = (text: string | undefined): string => "“" + (text ?? "") + "”";

/** The run after one event from the mind worker; `name` turns an agent id into its name. */
export function applyMindEvent(run: MindRun, event: MindEvent, name: (id: string) => string, tick?: number): MindRun {
  if (event.kind === "inner" || event.kind === "heard") return run;
  if (event.kind === "state") {
    const phase = event.phase === "idle" ? "idle" : "running";
    let thinking = run.thinking;
    const thinker = event.note === "thinking" || event.note === "thought" ? event.agent : undefined;
    if (thinker) {
      const who = name(thinker);
      thinking = thinking.filter(person => person !== who);
      if (event.note === "thinking") thinking = [...thinking, who];
    }
    const note = thinker ? run.note : event.note ?? run.note;
    return { ...run, phase, note, morning: event.morning, thinking: phase === "idle" ? [] : thinking };
  }
  const who = name(event.agent ?? "");
  const reason = event.reason ? " (" + event.reason + ")" : "";
  const text = event.kind === "council" ? "inner council: followed " + (event.council?.winner || "no one") + " (" + (event.council?.pushes.map((push) => push.part).join(", ") ?? "") + " spoke)"
    : event.kind === "voice" ? quote(event.text)
      : event.kind === "say" ? (event.verb ?? "says") + " at " + (event.spot ? "the " + event.spot : event.where ?? "") + ": " + quote(event.text) + reason
        : (event.text ?? "") + reason;
  // A reopened run does the acts of its saved step once more.
  if (tick !== undefined && run.lines.some((line) => line.tick === tick && line.agent === who && line.text === text && line.kind === event.kind)) return run;
  return { ...run, lines: [...run.lines, { agent: who, text, kind: event.kind, ...(event.time && { time: event.time }), ...(tick !== undefined && { tick }) }].slice(-30) };
}

/** What the running minds were woken on; empty when nobody runs. A model picked or set up in Settings > Providers, a
 * profile's voice, starting memory, networks, items or bank, Banking itself or a place's bundles (how its counter takes
 * payment, its payroll) changed while the session plays wakes the minds again on it, so a till opened after Play still
 * takes the sales and pays the wages. */
export function mindRunKey(project: Society, minded: readonly Person[], narrator: string): string {
  return minded.length ? JSON.stringify([ownChoice(project) || narrator, societyNetworks(project), project.liveSession?.banking ?? null,
    project.teams.map((team) => [team.id, team.bundles ?? null]), minded.map((person) =>
      [person.id, person.mind, readAgentModel(person), ownRunModel(person)?.ref ?? "", innerRunModel(project, person)?.ref ?? "", person.soul ?? "", person.seed ?? "",
        person.items ?? null, person.bank ?? null])]) : "";
}

/** The run after the session went back to `tick` (a reset, a jump into the past): lines from later ticks are gone. */
export function rewound(run: MindRun, tick: number): MindRun {
  return { ...run, thinking: [], lines: tick === 0 ? [] : run.lines.filter((line) => line.tick !== undefined && line.tick <= tick) };
}

/** Who is thinking, in a few words, or nothing while no mind is. */
export function thinkingText(names: readonly string[]): string {
  if (!names.length) return "";
  const who = names.length > 2 ? names[0] + " and " + (names.length - 1) + " others" : names.join(" and ");
  return who + (names.length > 1 ? " are" : " is") + " thinking";
}
