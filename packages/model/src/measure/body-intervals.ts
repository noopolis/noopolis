import type { BehaviorTrace, BodySpan } from "./behavior-types.ts";

export const showsActivity = (s: Pick<BodySpan, "taskId" | "activity">) =>
  !!s.taskId || (!!s.activity && !/^(?:idle|wait|waiting|standing|none)$/iu.test(s.activity));

/** Only one sample can own a person's position at a given tick. Never
 * choose between conflicting frames or bill a duplicate against a hole. */
function singleOwner(rows: BodySpan[], ticks: number) {
  const boundaries: { t: number; index: number; begin: boolean }[] = [];
  for (const [index, row] of rows.entries()) {
    if (!Number.isSafeInteger(row.begin) || !Number.isSafeInteger(row.end)
      || row.begin < 0 || row.end <= row.begin || row.end > ticks) continue;
    boundaries.push({ t: row.begin, index, begin: true }, { t: row.end, index, begin: false });
  }
  const active = new Map<number, BodySpan>(), known: BodySpan[] = [];
  let since = 0;
  for (const b of boundaries.sort((a, b) => a.t - b.t)) {
    if (b.t > since && active.size === 1) {
      const span = active.values().next().value;
      if (span) known.push({ ...span, begin: since, end: b.t });
    }
    const span = rows[b.index];
    if (span && b.begin) active.set(b.index, span);
    else active.delete(b.index);
    since = b.t;
  }
  return known;
}

/** Count all people observed acting or receiving, including people missing
 * from every frame. A message addressed to a phone implies no such receipt. */
export function bodyCoverage(input: BehaviorTrace) {
  const ticks = input.simSecondsPerTick ? Math.ceil(input.durationSec / input.simSecondsPerTick) : null;
  const people = new Map<string, BodySpan[]>();
  for (const stream of [input.state, input.sense, input.action, input.speech, input.tasks ?? [], input.transfers ?? [],
    input.drafts ?? [], input.textPresentations ?? []]) {
    for (const row of stream) if (row.agent) people.set(row.agent, []);
  }
  for (const event of input.mind) {
    if (event.agent && (event.kind !== "pantry" || event.agent !== event.place)) people.set(event.agent, []);
  }
  for (const line of input.speech) for (const listener of Object.keys(line.heardBy ?? {})) if (listener) people.set(listener, []);
  for (const e of input.transfers ?? []) {
    const other = e.kind === "hand" ? e.to : e.kind === "take" ? e.from : "";
    if (other) people.set(other, []);
  }
  for (const span of input.body?.spans ?? []) {
    const rows = people.get(span.agent) ?? [];
    rows.push(span);
    people.set(span.agent, rows);
  }
  let changed = false;
  const incomplete: { agent: string; frames: number }[] = [];
  if (ticks !== null) for (const [agent, rows] of people) {
    let end = 0, unordered = false;
    for (const row of rows) {
      if (row.begin < end) unordered = true;
      end = row.end;
    }
    if (unordered) { rows.sort((a, b) => a.begin - b.begin); changed = true; }
    const ambiguous = rows.some((r, i) => !Number.isSafeInteger(r.begin) || !Number.isSafeInteger(r.end)
      || r.begin < (rows[i - 1]?.end ?? 0) || r.end <= r.begin || r.end > ticks);
    const valid: BodySpan[] = ambiguous ? singleOwner(rows, ticks) : rows;
    if (ambiguous) { people.set(agent, valid); changed = true; }
    const frames: number = valid.reduce((count, span) => count + span.end - span.begin, 0);
    if (ambiguous || frames !== ticks) incomplete.push({ agent, frames });
  }
  const trace = changed && input.body ? { ...input, body: { ...input.body,
    spans: [...people.values()].flat().sort((a, b) => a.begin - b.begin) } } : input;
  return { ticks, cast: people.size, incomplete, trace, agents: [...people.keys()] };
}
