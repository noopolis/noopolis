// Decides when a resident with inner Jungian parts convenes its full 5-part private council vs. speaking directly in
// one fast in-character turn. In "selective" mode, emotionally charged beats, clinical events, scene openings, repeat
// rejections, approaching held-back breakthroughs, and periodic cadence beats still convene the full council while
// mundane small talk avoids 6x LLM overhead.
import { HELD_BACK } from "./society-council.ts";

export type CouncilMode = "always" | "selective";

/** Every Nth accepted spoken turn by a resident in selective mode convenes a full council even during calm banter. */
export const COUNCIL_CADENCE = 3;

/** Cues in recent room speech, live news, or active bodily health that warrant a full inner council deliberation. */
export const SALIENT_COUNCIL = /\b(cough|fever|sick|throat|virus|covid|mask|doctor|paramedic|ambulance|107|hospital|triage|isolat\w*|quarantin\w*|debt|rent|loan|borrow\w*|nico|money|secret|hide|hid|lie|lied|truth|sorry|scared|afraid|angry|cry|crying|asthma|mother|beatriz|rosa|applause|curfew|police|stuck|trapped|panic|worry|worried)\b/i;

export interface CouncilGateInput {
  mode: CouncilMode;
  parts: readonly string[];
  won: readonly string[];
  speakerTurns: number;
  saidCount: number;
  heard: readonly string[];
  news: readonly string[];
  health: string;
  avoidCount: number;
}

/** True when any inner part is within one council of reaching HELD_BACK so repressed breakthroughs stay on schedule. */
function nearBreakthrough(parts: readonly string[], won: readonly string[]): boolean {
  if (!parts.length || won.length < HELD_BACK - 1) return false;
  return parts.some((part) => won.length - 1 - won.lastIndexOf(part) >= HELD_BACK - 1);
}

/** Whether this speaker turn should convene the full inner council instead of a single fast in-character reply. */
export function shouldConveneCouncil(input: CouncilGateInput): boolean {
  if (input.mode !== "selective") return true;
  if (input.saidCount === 0 || input.heard.length === 0) return true;
  if (input.avoidCount > 0) return true;
  if (nearBreakthrough(input.parts, input.won)) return true;
  if (input.health.trim().length > 0) return true;
  if (input.news.some((item) => SALIENT_COUNCIL.test(item))) return true;
  if (input.heard.slice(-2).some((line) => SALIENT_COUNCIL.test(line))) return true;
  return input.speakerTurns % COUNCIL_CADENCE === 0;
}
