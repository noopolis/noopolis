// What changed? for one person: the run's recorded facts about them up to a moment, as an observer reads them or as
// they could know them. Only recorded entries count: what they did and said, what reached them (heard, saw, earned)
// and the decisions their mind run logged. The live view's guessed feelings and thoughts never count as evidence,
// and anything the record does not hold is named as unknown.
import type { IconName } from "@noopolis/ui";
import type { SaidLine } from "../shared/index.ts";
import type { PovEntry } from "./pov-history.ts";

export type EvidenceView = "observer" | "own";

export interface EvidenceFact {
  id: string;
  tick: number;
  time: string;
  icon: IconName;
  title: string;
  body: string;
  /** Where the record came from: Activity log, Conversation, Mind run. */
  source: string;
  /** Mind decisions are visible to the observer only. */
  mind: boolean;
  /** For records of something said, who said it; otherwise the person. */
  speaker: string;
  text: string;
  note: string;
}

export interface EvidenceGap { title: string; body: string }

export interface DecisionEvidence {
  view: EvidenceView;
  verdict: string;
  note: string;
  facts: readonly EvidenceFact[];
  gaps: readonly EvidenceGap[];
  footnote: string;
  /** The tick the evidence holds through: the cutoff, else the clock's. */
  through: number;
}

export interface EvidenceInput {
  name: string;
  /** The live view's entries, newest first, as getAgentPov returns them. */
  feed: readonly PovEntry[];
  /** The mind run's logged deeds for this person, oldest first. */
  deeds: readonly SaidLine[];
  view: EvidenceView;
  /** The clock text of the moment read. */
  time: string;
  /** The tick the clock stands at. */
  tick: number;
  /** Only facts recorded at or before this tick count. */
  cutoff?: number | undefined;
}

/** How many facts the sheet lists, newest kept. */
export const EVIDENCE_ROWS = 6;

const firstOf = (name: string): string => name.trim().split(/\s+/u)[0] || name;
const clip = (text: string, size = 64): string => {
  const plain = text.replace(/\.$/u, "");
  return plain.length > size ? plain.slice(0, size - 1).trimEnd() + "…" : plain;
};

// "Sem: “Can you bring a key?”" → speaker and words.
function heardParts(text: string): { speaker: string; words: string } {
  const at = text.indexOf(": ");
  if (at < 0) return { speaker: "Someone", words: text };
  return { speaker: text.slice(0, at), words: text.slice(at + 2).replace(/^“|”$/gu, "") };
}

/** Whether a live view entry is a record of the run, rather than a guess at what they felt or thought. */
export function isRecorded(entry: PovEntry): boolean {
  if (entry.id.startsWith("init-")) return false;
  return entry.kind === "action" || entry.kind === "speech" || entry.kind === "perception";
}

function factOfEntry(entry: PovEntry, name: string): EvidenceFact {
  const first = firstOf(name);
  const base = { id: entry.id, tick: entry.tick, time: entry.time, mind: false };
  if (entry.kind === "speech") {
    const blocked = entry.detail ?? "";
    return {
      ...base, icon: "chat", title: "Said “" + clip(entry.text, 40) + "”", body: blocked || "Conversation · Delivered",
      source: "Conversation", speaker: name, text: entry.text,
      note: blocked ? "The message was not delivered. " + blocked + "." : "This records what " + first + " said. It does not confirm a later plan.",
    };
  }
  if (entry.kind === "action") {
    return {
      ...base, icon: entry.label === "Spent" ? "coin" : "footsteps", title: clip(entry.text), body: "Activity log · " + entry.label,
      source: "Activity log", speaker: name, text: entry.text,
      note: "The run logged this step. Its reason is unknown unless the mind run recorded a decision.",
    };
  }
  if (entry.label === "Heard") {
    const { speaker, words } = heardParts(entry.text);
    return {
      ...base, icon: "eye", title: "Heard " + speaker, body: clip(words, 48) + " · Same place",
      source: "Delivered message", speaker, text: words,
      note: first + " was in the same place when it was delivered. It records no reply or change of plan.",
    };
  }
  return {
    ...base, icon: entry.label === "Earned" ? "coin" : "eye", title: clip(entry.text), body: "Observation · " + entry.label,
    source: "Observation", speaker: name, text: entry.text,
    note: "The run recorded this where " + first + " could notice it. It records no response.",
  };
}

function factOfDeed(line: SaidLine, name: string): EvidenceFact {
  return {
    id: "deed-" + line.id, tick: line.tick, time: line.time ?? "", icon: "split", mind: true,
    title: clip(line.text.charAt(0).toUpperCase() + line.text.slice(1)), body: ["Mind run · Decision", line.where].filter(Boolean).join(" · "),
    source: "Mind run", speaker: name, text: line.text,
    note: "The mind run logged this decision. The prompt behind it stays out of the record.",
  };
}

/** The evidence for one person at one moment, oldest fact first. */
export function decisionEvidence({ name, feed, deeds, view, time, tick, cutoff }: EvidenceInput): DecisionEvidence {
  const first = firstOf(name);
  const within = (tick: number): boolean => cutoff === undefined || tick <= cutoff;
  const own = view === "own";
  const entries = feed.filter((entry) => isRecorded(entry) && within(entry.tick))
    // Her view holds what reached her and what she said; the observer reads every record, her moves included.
    .filter((entry) => !own || entry.kind !== "action")
    .map((entry) => factOfEntry(entry, name));
  const decisions = own ? [] : deeds.filter((line) => within(line.tick)).map((line) => factOfDeed(line, name));
  const facts = [...entries, ...decisions].sort((a, b) => a.tick - b.tick).slice(-EVIDENCE_ROWS);
  const through = cutoff ?? tick;
  const lastDecision = decisions.at(-1);
  if (own) {
    return {
      view, facts, gaps: [], through,
      verdict: "Known at " + time,
      note: facts.length ? "Recorded facts available to " + first : "Nothing recorded reached " + first + " yet",
      footnote: "Only what " + first + " could see or hear by this moment.",
    };
  }
  const gaps: EvidenceGap[] = lastDecision ? [] : [{ title: "Reason for the next step", body: "No mind decision recorded" }];
  return {
    view, facts, gaps, through,
    verdict: lastDecision ? "Decision on record" : facts.length ? "Plan change unknown" : "Nothing recorded yet",
    note: "Through " + time + " · " + (lastDecision ? lastDecision.title : "No reason on record"),
    footnote: "Later actions unknown · Records from this browser's run",
  };
}
