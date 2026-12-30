import { formatClock, type BehaviorTrace } from "@noopolis/model";

/** A second reading that does not expose differences in task or listener telemetry between versions. */
export function spokenTranscript(trace: Pick<BehaviorTrace, "speech" | "startClock" | "durationSec">): string {
  const clean = (text: string) => text.replace(/\s+/gu, " ").trim();
  const events = trace.speech.filter(s => s.kind === "say");
  const lines = events.map(s => {
    const where = [s.place, s.room].filter(Boolean).map(clean).join("/") || "location unknown";
    const to = s.to ? " to " + clean(s.to) : "";
    const volume = s.volume && s.volume !== "normal" ? " (" + clean(s.volume) + ")" : "";
    return `${s.clock} [${where}] ${clean(s.agent)}${to}${volume}  “${clean(s.text)}”`;
  });
  return [
    `=== Speech starts · ${trace.startClock ?? "start unknown"} · ${trace.durationSec} seconds observed ===`,
    "Only speech is shown. Who caught the words, when they finished and what happened off mic are unknown here.",
    ...(lines.length ? lines : ["No speech starts recorded in this window."]),
  ].join("\n");
}

/** Sensitivity to one storyline. Keep or omit a whole local exchange, even
 * when the named person appears late in it. Do not stitch adjacent replies. */
export function withoutSpeakers(trace: BehaviorTrace, omit: readonly string[]) {
  const spoken = trace.speech.filter(s => s.kind === "say");
  const groups = new Map<string, typeof spoken>();
  const drop = new Set<typeof spoken[number]>();
  const finish = (group: typeof spoken) => {
    if (group.some(s => omit.includes(s.agent) || (s.to && omit.includes(s.to))
      || s.called?.some(id => omit.includes(id)))) for (const s of group) drop.add(s);
  };
  const known = new Set([...trace.state, ...trace.sense, ...spoken, ...trace.body?.spans ?? []].map(e => e.agent));
  if (!omit.length || omit.some(id => !id || !known.has(id))) throw Error("Name recorded participants to omit.");
  for (const s of spoken) {
    const group = groups.get(s.place) ?? [];
    const prior = group.at(-1);
    if (prior && s.t - prior.t > 30) { finish(group); group.length = 0; }
    group.push(s);
    groups.set(s.place, group);
  }
  for (const group of groups.values()) finish(group);
  const speech = spoken.filter(s => !drop.has(s));
  if (!speech.length) throw Error("No spoken exchange remains after filtering.");
  return { text: "Selected exchanges only. Entire conversations involving " + omit.join(", ")
      + " as a speaker or addressee are omitted. Gaps can include omitted talk.\n" + spokenTranscript({ ...trace, speech }),
    kept: speech.length, total: spoken.length };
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
