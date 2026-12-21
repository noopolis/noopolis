// What a What if setup asks one arm (B unless the user picks A) to change, and the sentence the setup shows for it. Times are clock times after the
// moment; a setting (a credit limit) or a bulletin may start later than the moment, by a delay the setup offers only
// inside the window.
import { clockTime, type Team } from "@noopolis/model";
import type { BranchChange } from "../../simulation/live/index.ts";

export type Kind = "staff" | "close" | "home" | "credit" | "message" | "weather" | "withhold";
export type Channel = "tv" | "chat";

/** A clock minute as the clock shows it: the minute it is in, never the next one. */
export const hhmm = (minute: number): string => clockTime(((Math.floor(minute) % 1440) + 1440) % 1440);
export const later = (minute: number, by: number): string => hhmm(Math.ceil((minute + by) / 5) * 5);

/** The delays a setting or bulletin may start after, in minutes, that fall inside a window of `window` minutes. */
export function delays(kind: Kind, window: number): number[] {
  const all = kind === "message" ? [5, 15, 30, 60] : kind === "credit" || kind === "weather" ? [0, 15, 30, 60] : [];
  return all.filter((after) => after < window);
}

export interface ChangeInput {
  kind: Kind; team: Team; person: string; minute: number; until: string; credit: number; after: number; text: string;
  /** For a message: City TV, or one household's building chat (`building`, named `buildingName`). */
  channel: Channel; building: string; buildingName: string;
  /** For a withheld message: the scheduled message's id, and how it reads ("11:09 · Building chat · I left a spare..."). */
  withheld?: string | undefined; withheldName?: string | undefined;
  /** The arm the change applies to; absent, B. The other arm runs the run as it is. */
  changed?: "A" | "B" | undefined;
}

export const BULLETIN_SENDER = "City newsroom";
export const BULLETIN_MINUTES = 5;

export function changeFor({ kind, team, person, minute, until, credit, after, text, channel, building, withheld }: ChangeInput): BranchChange {
  if (kind === "withhold") return { kind: "withhold", id: withheld ?? "" };
  if (kind === "credit") return { kind: "credit", limit: credit, ...(after > 0 && { after }) };
  if (kind === "weather") return { kind: "weather", sky: "rain", after };
  if (kind === "message") return { kind: "message", text: text.trim(), sender: BULLETIN_SENDER, after, minutes: BULLETIN_MINUTES, ...(channel === "chat" && { channel, building }) };
  if (kind === "staff") return { kind: "staff", person, place: team.id, start: later(minute, 5), end: until };
  const from = later(minute, 15);
  return kind === "close"
    ? { kind: "rule", rule: { id: "what-if-closed", title: team.name + " closes", attributes: [], deontic: "must-not", aim: "enter " + team.name,
      conditions: "from " + from + " to " + until, orElse: "", effect: { kind: "closed", place: team.id, days: [], from, to: until } } }
    : { kind: "rule", rule: { id: "what-if-home", title: "Everyone home", attributes: [], deontic: "must", aim: "stay home",
      conditions: "from " + from + " to " + until, orElse: "", effect: { kind: "home", from, to: until } } };
}

/** The short name of the arm's change, for the arm card and the summary. */
export function activeLabel(kind: Kind, team: Team, name: string, credit: number, after: number, channel: Channel = "tv", held = ""): string {
  const from = after > 0 ? " from " + after + " min on" : "";
  if (kind === "withhold") return held ? "Withholds " + held.split(" · ")[0] + " message" : "Withholds a message";
  if (kind === "weather") return "Rain" + (from || " from now");
  if (kind === "staff") return "+ " + (name || "a worker");
  if (kind === "close") return team.name + " closes";
  if (kind === "home") return "Everyone home";
  if (kind === "credit") return "Credit limit " + credit + from;
  return (channel === "chat" ? "Building chat" : "City TV bulletin") + " in " + after + " min";
}

/** What the changed arm does, in one sentence, and what both arms share. */
export function describe(input: ChangeInput, name: string, shared: number | null): string {
  const both = shared === null ? "" : " Both arms open with every credit limit at " + shared + ".";
  return arm(input, name) + both;
}

function arm({ kind, team, minute, until, credit, after, channel, buildingName, withheldName, changed = "B" }: ChangeInput, name: string): string {
  const on = "Arm " + changed, off = "Arm " + (changed === "A" ? "B" : "A");
  if (kind === "withhold") return on + " never sends the scheduled message " + (withheldName ? "(" + withheldName + ")" : "you pick") + ". " + off + " sends it as scheduled. "
    + "Each arm's receipts are measured: who it reached and where. Arms run no minds, so nobody acts on what they read.";
  if (kind === "weather") return on + ": it rains over the whole city from " + hhmm(minute + after) + " to the end of the window, with heavy cloud. "
    + off + " keeps the weather it had. Nothing before the moment changes.";
  if (kind === "message" && channel === "chat") return on + ": your message reaches every phone in the " + buildingName + " building chat at " + hhmm(Math.ceil(minute + after)) + ". "
    + "Who saw it at a place is measured. Arms run no minds, so nobody reposts it and reposts are not measured.";
  // The limit starts on the tick `after` minutes past the moment (armCredits), so the sentence names that very minute.
  if (kind === "credit") return on + ": every person's credit card limit is " + credit + (after > 0 ? " from " + hhmm(minute + after) + ", once, " + after + " minutes after the moment." : " from now on.");
  if (kind === "message") return on + ": City TV airs your bulletin at " + hhmm(Math.ceil(minute + after)) + " for " + BULLETIN_MINUTES + " minutes, to every home. "
    + "Who was home while it aired is measured. Arms run no minds, so nobody reposts it and reposts are not measured.";
  if (kind === "staff") return on + ": " + name + " walks to " + team.name + " at " + later(minute, 5) + " and works until " + until + ".";
  if (kind === "close") return on + ": a rule enacted now shuts " + team.name + " from " + later(minute, 15) + " to " + until + ". People get the rule's usual time to leave.";
  return on + ": a rule enacted now keeps everyone home from " + later(minute, 15) + " to " + until + ". People set off home before it starts.";
}
