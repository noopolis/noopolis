// What the clock shows of a society's minds: whether they run, the run's own last note, a warning set when they
// woke (agents without a model, inner minds that stay quiet) and the last lines. The worker's notes never hide the
// warning: it holds until the minds wake again.
import { readAgentModel, societyNetworks, type Person, type Society } from "@noopolis/model";
import { innerRunModel, ownRunModel, type MindEvent } from "../shared/index.ts";

export interface MindLine { tick?: number | undefined; agent: string; text: string; kind: string }

export interface MindRun {
  /** "running" while minds are awake, "idle" otherwise; empty when no agent has a mind. */
  phase: "" | "running" | "idle";
  note: string;
  /** Set when the minds wake: who cannot think, and why. */
  warning: string;
  lines: readonly MindLine[];
}

export const NO_MINDS: MindRun = { phase: "", note: "", warning: "", lines: [] };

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
  if (event.kind === "state") return { ...run, phase: event.phase === "idle" ? "idle" : "running", note: event.note ?? run.note };
  const who = name(event.agent ?? "");
  const text = event.kind === "council" ? "inner council: followed " + (event.council?.winner || "no one") + " (" + (event.council?.pushes.map((push) => push.part).join(", ") ?? "") + " spoke)"
    : event.kind === "voice" ? quote(event.text)
      : event.kind === "say" ? "says at " + (event.where ?? "") + ": " + quote(event.text)
        : (event.text ?? "") + (event.reason ? " (" + event.reason + ")" : "");
  return { ...run, lines: [...run.lines, { agent: who, text, kind: event.kind, ...(tick !== undefined && { tick }) }].slice(-30) };
}

/** What the running minds were woken on; empty when nobody runs. A model picked or set up in Settings > Providers, a
 * profile's voice, starting memory, networks, items or bank, Banking itself or a place's bundles (how its counter takes
 * payment, its payroll) changed while the session plays wakes the minds again on it, so a till opened after Play still
 * takes the sales and pays the wages. */
export function mindRunKey(project: Society, minded: readonly Person[], narrator: string): string {
  return minded.length ? JSON.stringify([narrator, societyNetworks(project), project.liveSession?.banking ?? null,
    project.teams.map((team) => [team.id, team.bundles ?? null]), minded.map((person) =>
      [person.id, person.mind, readAgentModel(person), ownRunModel(person)?.ref ?? "", innerRunModel(project, person)?.ref ?? "", person.soul ?? "", person.seed ?? "",
        person.items ?? null, person.bank ?? null])]) : "";
}
