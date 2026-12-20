// How far a scheduled TV bulletin or building chat message spread, read only from the run's `transmission.*` events
// (the ledger in .local-evidence/v33-fidelity/instruments/LEDGER.md). Nothing is estimated: a person is exposed once,
// when a receipt event names them and the bulletin's own audience; a message waiting on a phone is queued, not exposed.

export interface LedgerValue { id: string; channel: "tv" | "chat"; scheduledMinute: number; minute: number; audience?: readonly string[]; sender?: string; place?: string; issuedMinute?: number; /** The recorded message a share quotes, when the producer names it (a receipt id is not one). */ messageId?: string; status?: string }
export interface LedgerEvent { event_id: string; kind: string; actor?: string; cause_event_ids?: readonly string[]; payload: { tick: number; content?: string; value: LedgerValue } }

export interface Timed { person: string; tick: number; minute: number; /** Where it happened: the home a TV set is in, the place a chat was read, `phone` while queued. */ place: string }
export interface Repost extends Timed { eventId: string; /** The source message the share names, or undefined when the event records none: provenance is missing. */ messageId: string | undefined; /** The bulletin its cause chain ends at, or undefined when no receipt event backs it. */ originId: string | undefined }
export interface BulletinSpread {
  id: string; channel: "tv" | "chat"; sender: string; scheduledMinute: number; issuedMinute: number | undefined;
  /** The people the origin says it can reach. */
  audience: string[];
  /** Delivered to a phone and not yet received: waiting, not exposed. */
  queued: Timed[];
  /** Received by someone in the audience at or after the due minute: each person once, at their first receipt. */
  exposed: Timed[];
  /** Receipts the audience does not include, or dated before the bulletin was due: shown, never counted. */
  excluded: (Timed & { reason: "not in audience" | "before due" })[];
  /** The bulletin's own words, to check a share quotes them. */
  text: string;
  /** Reposts whose cause chain ends at this bulletin's receipt by that same person. */
  reposts: Repost[];
  /** Shares that quote this bulletin but name no source message: shown, never counted as reposts. */
  unproven: Repost[];
  /** Shares that name a message and pass every other check, but no accepted message record backs the id (or none was given): shown, never counted. */
  unverified: Repost[];
  /** Shares the world denied (never posted): never counted. */
  denied: number;
}
export interface SpreadReport {
  bulletins: BulletinSpread[];
  /** Residents exposed to at least one bulletin, each once however many bulletins or posts. */
  exposedResidents: string[];
  /** Reposts no receipt event backs, so they cannot be matched to an origin. */
  unmatchedReposts: Repost[];
}

const belongs = (record: MessageRecord | undefined, actor: string, content: string | undefined): boolean =>
  !!record && record.from === actor && content !== undefined && record.text.trim() === content.trim();

const timed = (e: LedgerEvent): Timed => ({ person: e.actor ?? "", tick: e.payload.tick, minute: e.payload.value.minute, place: e.payload.value.place ?? "" });

/** What the network recorded for one accepted message: who posted it and what it said. A share is tied to it by all three. */
export interface MessageRecord { from: string; text: string }

/**
 * Folds the run's events into per-bulletin spread. Duplicate event ids count once; other event kinds are ignored.
 * `accepted` is the network's accepted message records by id: a share counts as a repost only when a record with its message id
 * was posted by the sharer and says what the share says. Without records, or with a record that is someone else's or another
 * text, nothing is verified, so no share counts and each is listed as unverified.
 */
export function messageSpread(events: readonly LedgerEvent[], accepted?: ReadonlyMap<string, MessageRecord>): SpreadReport {
  const byId = new Map<string, LedgerEvent>();
  for (const e of events) if (e.kind.startsWith("transmission.") && !byId.has(e.event_id)) byId.set(e.event_id, e);
  const all = [...byId.values()];
  const bulletins = new Map<string, BulletinSpread>();
  for (const e of all) {
    if (e.kind !== "transmission.origin") continue;
    const v = e.payload.value;
    bulletins.set(v.id, { id: v.id, channel: v.channel, sender: v.sender ?? e.actor ?? "", scheduledMinute: v.scheduledMinute, issuedMinute: v.issuedMinute, text: e.payload.content ?? "", audience: [...(v.audience ?? [])], queued: [], exposed: [], excluded: [], reposts: [], unproven: [], unverified: [], denied: 0 });
  }
  const received = new Map<string, { id: string; person: string; receipt: string }>();
  const exposedBy = new Map<string, Set<string>>();
  /** Receipts that exposed someone: the only ones a repost may be linked to. */
  const eligible = new Set<string>();
  for (const e of all.filter((x) => x.kind === "transmission.received").sort((a, b) => a.payload.value.minute - b.payload.value.minute)) {
    const b = bulletins.get(e.payload.value.id);
    if (!b) continue;
    const t = timed(e);
    received.set(e.event_id, { id: b.id, person: t.person, receipt: e.event_id });
    if (!b.audience.includes(t.person)) b.excluded.push({ ...t, reason: "not in audience" });
    else if (t.minute < b.scheduledMinute) b.excluded.push({ ...t, reason: "before due" });
    else if (!exposedBy.get(b.id)?.has(t.person)) {
      exposedBy.set(b.id, (exposedBy.get(b.id) ?? new Set()).add(t.person));
      b.exposed.push(t);
      eligible.add(e.event_id);
    }
  }
  for (const e of all.filter((x) => x.kind === "transmission.delivered")) {
    const b = bulletins.get(e.payload.value.id);
    if (b && !exposedBy.get(b.id)?.has(e.actor ?? "")) b.queued.push(timed(e));
  }
  const unmatchedReposts: Repost[] = [];
  const everyId = new Set(all.map((x) => x.event_id));
  const counted = new Set<string>();
  const byEvent = new Map(all.map((x) => [x.event_id, x]));
  /** The receipt must be caused by this person's own delivery of this bulletin, which the bulletin's origin caused. */
  const chained = (receiptId: string, person: string, bulletin: string): boolean => {
    const delivery = (byEvent.get(receiptId)?.cause_event_ids ?? []).map((id) => byEvent.get(id)).find((d) => d?.kind === "transmission.delivered" && d.actor === person && d.payload.value.id === bulletin);
    return !!delivery && (delivery.cause_event_ids ?? []).some((id) => byEvent.get(id)?.kind === "transmission.origin" && byEvent.get(id)?.payload.value.id === bulletin);
  };
  for (const e of all.filter((x) => x.kind === "transmission.shared")) {
    const receipt = (e.cause_event_ids ?? []).find((id) => received.has(id));
    const cause = receipt ? received.get(receipt) : undefined;
    const b = cause && cause.person === e.actor ? bulletins.get(cause.id) : undefined;
    const value = e.payload.value, messageId = value.messageId?.trim() || undefined;
    const repost: Repost = { ...timed(e), eventId: e.event_id, messageId, originId: b?.id };
    if (!b || b.id !== value.id) { unmatchedReposts.push(repost); continue; }
    if (value.status === "denied") { b.denied += 1; continue; }
    // A repost is proven by a real source message: a non blank id that is not any ledger event's id (a receipt id is not a message),
    // a delivered status, a receipt that exposed this person, and the bulletin's own words. Each message counts once.
    const proven = messageId !== undefined && !everyId.has(messageId) && value.status === "delivered" && !!receipt && eligible.has(receipt) && chained(receipt, e.actor ?? "", b.id)
      && (b.text === "" || (e.payload.content ?? "").includes(b.text));
    if (!proven) b.unproven.push(repost);
    else if (!belongs(accepted?.get(messageId), e.actor ?? "", e.payload.content)) b.unverified.push(repost);
    else if (!counted.has(messageId)) { counted.add(messageId); b.reposts.push(repost); }
  }
  const list = [...bulletins.values()].sort((a, b) => a.scheduledMinute - b.scheduledMinute || a.id.localeCompare(b.id));
  const sortTimed = (xs: Timed[]): void => void xs.sort((a, b) => a.minute - b.minute || a.person.localeCompare(b.person));
  for (const b of list) { sortTimed(b.queued); sortTimed(b.exposed); sortTimed(b.excluded); sortTimed(b.reposts); sortTimed(b.unproven); sortTimed(b.unverified); }
  return { bulletins: list, exposedResidents: [...new Set(list.flatMap((b) => b.exposed.map((x) => x.person)))].sort(), unmatchedReposts };
}
