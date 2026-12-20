// The Spread instrument's figures: message-spread.ts folds the run's transmission events, this narrows them to the people
// the instrument tracks (those the live frames carry) and, for a place, to receipts that happened there. Nothing here
// says anyone paid attention: a receipt is the world recording a TV on in a home or a chat read at a place.
import { messageSpread, type BulletinSpread, type LedgerEvent, type MessageRecord, type Repost, type Timed } from "./message-spread.ts";

/** `no-run`: no transmission was seen (nothing scheduled or no run), so nothing was measured. */
export type SpreadAvailability = "none" | "measured";

export interface SpreadRow {
  id: string; channel: "tv" | "chat"; sender: string; text: string; scheduledMinute: number; issuedMinute: number | undefined;
  /** People the bulletin can reach who are tracked, and the audience people no frame carries (not in any denominator). */
  tracked: number; untracked: number;
  /** Tracked residents with a receipt event, each once, and the distinct places those receipts happened in. */
  exposed: Timed[]; addresses: number;
  /** Tracked people it reached a phone of with no receipt yet. */
  queued: Timed[];
  /** Tracked people whose chat message expired after 24 hours with no receipt, each at its expiry time. */
  expired: Timed[];
  /** Receipts outside the audience or before it was due: shown, never counted. */
  excluded: number;
  /** Shares that name their source message. */
  reposts: Repost[];
  /** Shares with no source message id: provenance is missing, so they are not counted. */
  unproven: number;
  /** Shares whose message id no accepted message record backs: shown, never counted. */
  unverified: number;
  /** False when shares exist that cannot be checked because no message records were given: the repost count is then unknown, not zero. */
  repostsKnown: boolean;
  /** Shares the world denied, never counted. */
  denied: number;
}
export interface SpreadView {
  availability: SpreadAvailability;
  rows: SpreadRow[];
  /** Tracked residents exposed to any bulletin, each once. */
  residents: number;
  /** True while the run's ledger is still catching up to take over: every count here may still change and is not final. */
  provisional: boolean;
  /** Reposts that no receipt backs, so no origin can be named. */
  unmatched: Repost[];
}

/** The events a replay at `cursor` may show: those the run had written by that tick. No cursor means the live run. */
export const eventsUpTo = <E extends { payload: { tick?: number } }>(events: readonly E[], cursor: number | undefined): readonly E[] =>
  cursor === undefined ? events : events.filter((e) => (e.payload.tick ?? 0) <= cursor);

const EMPTY: SpreadView = { availability: "none", rows: [], residents: 0, provisional: false, unmatched: [] };

export function spreadView(events: readonly LedgerEvent[], tracked: ReadonlySet<string>, placeIds?: readonly string[], accepted?: ReadonlyMap<string, MessageRecord>): SpreadView {
  const report = messageSpread(events, accepted);
  if (report.bulletins.length === 0) return EMPTY;
  const text = new Map<string, string>();
  for (const e of events) if (e.kind === "transmission.origin" && e.payload.content !== undefined) text.set(e.payload.value.id, e.payload.content);
  const here = (t: Timed): boolean => !placeIds || placeIds.includes(t.place);
  const mine = (t: Timed): boolean => tracked.has(t.person);
  const rows = report.bulletins.map((b: BulletinSpread): SpreadRow => {
    const exposed = b.exposed.filter((t) => mine(t) && here(t));
    return {
      id: b.id, channel: b.channel, sender: b.sender, text: text.get(b.id) ?? "", scheduledMinute: b.scheduledMinute, issuedMinute: b.issuedMinute,
      tracked: b.audience.filter((p) => tracked.has(p)).length, untracked: b.audience.filter((p) => !tracked.has(p)).length,
      exposed, addresses: new Set(exposed.map((t) => t.place)).size,
      queued: b.queued.filter(mine), expired: b.expired.filter(mine), excluded: b.excluded.filter(mine).length,
      reposts: b.reposts.filter((r) => mine(r)), unproven: b.unproven.filter(mine).length, unverified: b.unverified.filter(mine).length, repostsKnown: accepted !== undefined || b.unverified.filter(mine).length === 0, denied: b.denied,
    };
  });
  const residents = new Set(rows.flatMap((r) => r.exposed.map((t) => t.person))).size;
  return { availability: "measured", rows, residents, provisional: false, unmatched: report.unmatchedReposts.filter(mine) };
}
