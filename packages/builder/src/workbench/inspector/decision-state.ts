// Which piece of What changed? the person sheet shows: the open fact, the view it came from and the tick the evidence
// is cut at (a saved moment, or a fact's own time when "their view at this fact" is opened). A saved moment's address
// is read once, when the page opens it.
import { readMoment, type SavedMoment } from "../shared/index.ts";
import type { EvidenceFact, EvidenceView } from "./decision-evidence.ts";

interface DecisionState {
  person: string;
  origin: EvidenceView;
  fact: EvidenceFact | null;
  cutoff: number | undefined;
  saved: SavedMoment | null;
}

const state: DecisionState = { person: "", origin: "observer", fact: null, cutoff: undefined, saved: null };
let opened: SavedMoment | null | undefined;

/** The state for `person`, reset when another person's evidence opens. */
export function decisionState(person: string): Readonly<DecisionState> {
  if (state.person !== person) Object.assign(state, { person, origin: "observer", fact: null, cutoff: undefined, saved: null });
  return state;
}

export function setDecisionState(person: string, next: Partial<Omit<DecisionState, "person">>): void {
  decisionState(person);
  Object.assign(state, next);
}

/** The moment the page's address saved, taken once so later selections open as usual. */
export function takeOpenedMoment(person: string, href: string = location.href): SavedMoment | null {
  if (opened === undefined) opened = readMoment(href);
  if (!opened || opened.person !== person) return null;
  const moment = opened;
  opened = null;
  setDecisionState(person, { origin: moment.view, fact: null, cutoff: moment.tick, saved: null });
  return moment;
}
