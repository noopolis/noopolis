import { auditBehavior, exchangesInvolving, observableRows, renderScreenplay, followedScreenplay, formatClock, type BehaviorTrace } from "@noopolis/model";

const clean = (text: string) => text.replace(/\s+/gu, " ").trim();
export function spokenLine(s: BehaviorTrace["speech"][number]) {
  const where = [s.place, s.room].filter(Boolean).map(clean).join("/") || "location unknown";
  const to = s.to ? " to " + clean(s.to) : "";
  const volume = s.volume && s.volume !== "normal" ? " (" + clean(s.volume) + ")" : "";
  return `${s.clock} [${where}] ${clean(s.agent)}${to}${volume}  “${clean(s.text)}”`;
}

/** A second reading that does not expose differences in task or listener telemetry between versions. */
export function spokenTranscript(trace: Pick<BehaviorTrace, "speech" | "startClock" | "durationSec">, empty = "No speech starts recorded in this window."): string {
  const events = trace.speech.filter(s => s.kind === "say");
  const lines = events.map(spokenLine);
  return [
    `=== Speech starts · ${trace.startClock ?? "start unknown"} · ${trace.durationSec} seconds observed ===`,
    "Only speech is shown. Who caught the words, when they finished and what happened off mic are unknown here.",
    ...(lines.length ? lines : [empty]),
  ].join("\n");
}

/** Hold the speech rendering fixed and add one source of evidence at a
 * time. Listener-only exchanges can include other voices in the group.
 * Phone traffic and posts stay out, including their contents. */
export function layeredReview(trace: BehaviorTrace, ids: readonly string[], layer: string) {
  if (!["speech", "actions", "listeners", "hearing"].includes(layer)) throw Error("Unknown evidence layer");
  const core = exchangesInvolving(trace, ids);
  const keep = layer === "speech" || layer === "actions" ? core : exchangesInvolving(trace, ids, true);
  const words = trace.speech.filter(s => keep.has(s)).map(s => {
    const bands = layer === "hearing" ? Object.entries(s.heardBy ?? {}).map(([id, band]) => clean(id) + " " + clean(band)) : [];
    const status = bands.length ? "\n    Hearing · " + bands.join(", ") : "";
    return { t: s.t, seq: s.seq ?? 0, text: spokenLine(s) + status };
  });
  const other = layer === "speech" ? [] : observableRows({ ...trace, speech: [], drafts: [], textPresentations: [],
    action: trace.action.filter(a => !["read", "say", "wait", "phone", "post"].includes(a.verb)) })
    .filter(r => r.participants.some(person => ids.includes(person)) || r.place === "street" && !r.participants.length)
    .map(r => ({ t: r.t, seq: r.seq, text: clean(r.text) }));
  const rows = [...words, ...other].sort((a, b) => a.t - b.t || a.seq - b.seq);
  const text = [
    "Following " + ids.map(clean).join(", ") + " · " + trace.startClock + " · " + trace.durationSec + " seconds observed",
    "Times mark speech starts. Groups may include bystanders. Other events may be omitted. An offer alone does not prove receipt.",
    ...(rows.length ? rows.map(r => r.text) : ["No matching events."]),
  ].join("\n");
  return { text, spoken: words.length, additional: words.length - core.size, actions: other.length };
}

/** Sensitivity to one storyline. Keep or omit a whole local exchange, even
 * when the named person appears late in it. Do not stitch adjacent replies. */
export function withoutSpeakers(trace: BehaviorTrace, omit: readonly string[]) {
  const spoken = trace.speech.filter(s => s.kind === "say");
  const drop = exchangesInvolving(trace, omit);
  const speech = spoken.filter(s => !drop.has(s));
  if (!speech.length) throw Error("No spoken exchange remains after filtering.");
  return { text: "Selected exchanges only. Entire conversations involving " + omit.join(", ")
      + " as a speaker or addressee are omitted. Gaps can include omitted talk.\n" + spokenTranscript({ ...trace, speech }),
    kept: speech.length, total: spoken.length };
}

/** Focus an observer on the people selected before reading the alternative.
 * A quiet selection is informative, even when other households talk throughout. */
export function followPeople(trace: BehaviorTrace, ids: readonly string[], speechOnly: boolean) {
  if (!speechOnly) return followedScreenplay(trace, ids);
  const keep = exchangesInvolving(trace, ids);
  const speech = trace.speech.filter(s => keep.has(s));
  return "Only exchanges involving " + ids.join(", ") + " as speakers or addressees. Other talk may occur in gaps.\n"
    + spokenTranscript({ ...trace, speech }, "No matching spoken exchange in this window.");
}

/** A reviewer control. Cluster interior speech starts on the original tick grid. Never write
 * altered events into a recording, move words across minute boundaries or expose other channels. */
export function clusteredTranscript(trace: BehaviorTrace): string {
  const step = trace.simSecondsPerTick ?? 1;
  const lines = trace.speech.filter(s => s.kind === "say");
  const bounds = new Map<number, { first: number; last: number }>();
  for (const s of lines) {
    const key = Math.floor(s.t / 60);
    bounds.set(key, { first: bounds.get(key)?.first ?? s.t, last: s.t });
  }
  const speech = lines.map(s => {
    const range = bounds.get(Math.floor(s.t / 60));
    if (!range || range.last === s.t) return s;
    const t = range.first + step * Math.floor((s.t - range.first) / (3 * step));
    return { ...s, clock: formatClock(t), t };
  });
  if (!speech.some((s, i) => s.clock !== lines[i]?.clock)) {
    throw Error("No interior speech starts can be moved within a minute in this recording.");
  }
  return spokenTranscript({ ...trace, speech });
}

/** Swap only the names on two matched receipts. Keep the original offers,
 * times, action counts and overall item frequencies, including the words
 * people used. Require comparable objects and different households/places. */
export function handoffProbe(trace: BehaviorTrace) {
  const audit = auditBehavior(trace).transfers;
  if (audit.inconsistent.length) throw Error("Cannot plant a discrepancy beside an inconsistent receipt.");
  const ids = new Set(audit.records.filter(r => r.kind === "hand" && r.status === "received" && r.transferId)
    .map(r => r.receiptSeq));
  const takes = trace.transfers?.filter(r => r.kind === "take" && ids.has(r.seq) && r.place && r.from &&
    !r.itemId && !r.forAgent && (r.count ?? 1) === 1) ?? [];
  for (const a of takes) for (const b of takes) {
    if (a.place === b.place || a.item === b.item || a.seq >= b.seq || a.agent === b.agent || a.from === b.from) continue;
    const noun = a.item.toLowerCase().match(/^\p{L}{3,}(?=\s)/u)?.[0];
    if (!noun || !b.item.toLowerCase().startsWith(noun + " ")) continue;
    const transfers = (trace.transfers ?? []).map(r => r === a ? { ...r, item: b.item } : r === b ? { ...r, item: a.item } : r);
    const altered = { ...trace, transfers };
    const wrong = auditBehavior(altered).transfers.inconsistent;
    if (wrong.length !== 2 || ![a, b].every(r => wrong.some(e => e.seq === r.seq))) continue;
    return { text: renderScreenplay(altered, { observableOnly: true }), clocks: [a.clock, b.clock] };
  }
  throw Error("Need two direct receipts of different, similarly named items in different places.");
}

interface Entry { source: string; text: string }

/** Input order has already been randomized. Each reviewer gets one directory and no answer key. */
export function blindFiles(entries: readonly Entry[], counterbalance: boolean) {
  if (counterbalance && entries.length !== 2) throw Error("Counterbalancing requires exactly two recordings.");
  const order = (prefix: string, values: readonly Entry[]) =>
    values.map(({ source, text }, i) => ({ source, text, name: prefix + String.fromCharCode(65 + i) + ".txt" }));
  return counterbalance
    ? [...order("first/", entries), ...order("second/", [...entries].reverse())]
    : order("", entries);
}

/** Each person reviews just one performance. Two copies per performance
 * allow agreement to be checked without showing another version to a reader. */
export function individualFiles(entries: readonly Entry[], pick: (count: number) => number) {
  const copies = entries.flatMap(e => [e, e]);
  if (!copies.length) throw Error("Missing performance.");
  return Array.from({ length: copies.length }, (_, i) => {
    const j = pick(copies.length);
    if (!Number.isInteger(j) || j < 0 || j >= copies.length) throw Error("Invalid draw.");
    const entry = copies.splice(j, 1)[0];
    if (!entry) throw Error("Missing performance.");
    return { ...entry, name: "reader-" + (i + 1) + "/record.txt" };
  });
}
