// Decides when a resident with inner Jungian parts convenes its full 5-part private council vs. speaking directly in
// one fast in-character turn. In "selective" mode, emotionally charged beats, acute or changed clinical health, scene
// openings, approaching held-back breakthroughs, and periodic cadence beats still convene the full council while
// mundane small talk avoids 6x LLM overhead.
import { HELD_BACK, HELD_BACK_TEACHER } from "./society-council.ts";

export type CouncilMode = "always" | "selective";

/** Every Nth accepted spoken turn by a resident in selective mode convenes a full council even during calm banter. */
export const COUNCIL_CADENCE = 4;

/** Cues in recent room speech or live news that warrant a full inner council deliberation. */
export const SALIENT_COUNCIL = /\b(?:seba|cough(?:ing)?|fever(?:ish)?|sick|throat|virus|covid|masks?|doctor|paramedic|ambulance|107|hospital|triage|isolat\w*|quarantin\w*|debt|rent|loan|borrow\w*|owe[ds]?|money|secret|hide|hid|lied|truth|scared|afraid|angry|cry|crying|asthma|applause|curfew|police|trapped|panic|worry|worried|not telling me|on the phone|what['’]s wrong)\b/i;

/** Health status cues indicating acute distress or active examination that warrant convening even without a state transition. */
export const ACUTE_HEALTH = /\b(?:high fever|short of breath|urgently|examining)\b/i;

const stripSpeaker = (line: string): string => line.replace(/^[^:\n]{1,40}:\s+/, "");

export interface CouncilGateInput {
  mode: CouncilMode;
  parts: readonly string[];
  won: readonly string[];
  speakerTurns: number;
  saidCount: number;
  heard: readonly string[];
  news: readonly string[];
  health: string;
  /** True when the speaker's health description changed since their last accepted turn. */
  healthChanged?: boolean;
  avoidCount: number;
  /** When false (teacher mode), uses HELD_BACK_TEACHER for breakthrough proximity. */
  localModel?: boolean;
}

/** True when any inner part is within one council of reaching the breakthrough threshold. */
function nearBreakthrough(parts: readonly string[], won: readonly string[], heldBack: number): boolean {
  if (!parts.length || won.length < heldBack - 1) return false;
  return parts.some((part) => won.length - 1 - won.lastIndexOf(part) >= heldBack - 1);
}

/** Whether this speaker turn should convene the full inner council instead of a single fast in-character reply. */
export function shouldConveneCouncil(input: CouncilGateInput): boolean {
  if (input.mode !== "selective") return true;
  if (input.saidCount === 0 || input.heard.length === 0) return true;
  const heldBack = input.localModel === false ? HELD_BACK_TEACHER : HELD_BACK;
  if (nearBreakthrough(input.parts, input.won, heldBack)) return true;
  const health = input.health.trim();
  if (health.length > 0 && (input.healthChanged || ACUTE_HEALTH.test(health))) return true;
  if (input.news.some((item) => SALIENT_COUNCIL.test(item))) return true;
  if (input.heard.slice(-2).some((line) => SALIENT_COUNCIL.test(stripSpeaker(line)))) return true;
  return input.speakerTurns > 0 && input.speakerTurns % COUNCIL_CADENCE === 0;
}
