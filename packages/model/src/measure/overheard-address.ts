import type { BehaviorTrace, SpeechEvent } from "./behavior-types.ts";
import type { promptEvidence } from "./hearing-evidence.ts";

/** A bystander may legitimately join a conversation. Link possible responses
 * only after that person saw the verified quote, and report who spoke first.
 * An earlier start by the intended recipient is not evidence of comprehension. */
export function overheardAddress(trace: BehaviorTrace, prompts: ReturnType<typeof promptEvidence>) {
  const speech = trace.speech.filter(s => s.kind === "say");
  const sources = new Map(speech.filter(s => s.line).map(s => [s.line, s]));
  const direct = new Set<string>();
  const byLine = new Map<string, typeof prompts.rows>();
  for (const p of prompts.rows) {
    if (p.status !== "verified") continue;
    const source = sources.get(p.line);
    if (source && source.to === p.agent) direct.add(JSON.stringify([source.agent, p.agent, p.t, p.seq]));
    const list = byLine.get(p.line) ?? [];
    list.push(p);
    byLine.set(p.line, list);
  }
  const after = (r: SpeechEvent, before: { t: number; seq?: number | undefined }) => r.t > before.t ||
    r.t === before.t && r.seq !== undefined && before.seq !== undefined && r.seq > before.seq;
  const entries = [];
  let clear = 0;
  for (const [i, line] of speech.entries()) {
    if (!line.to || !line.line || line.to === line.agent) continue;
    for (const [person, band] of Object.entries(line.heardBy ?? {})) {
      if (band !== "clear" || person === line.to || person === line.agent) continue;
      clear++;
      const shown = byLine.get(line.line)?.find(p => p.agent === person);
      if (!shown) continue;
      let next: SpeechEvent | undefined, target: SpeechEvent | undefined;
      for (let j = i + 1; j < speech.length; j++) {
        const other = speech[j];
        if (!other) break;
        if (other.t - shown.t > 10) break;
        if (other.to !== line.agent || other.place !== line.place) continue;
        if (other.agent === line.to) target ??= other;
        if (!next && other.agent === person && after(other, shown)) next = other;
      }
      entries.push({ line: line.line, speaker: line.agent, addressed: line.to, person, place: line.place,
        clock: line.clock, earlier: line.t, presented: shown.t, t: next?.t ?? shown.t, spokeBack: !!next,
        targetShown: line.receipts?.[person]?.toward === line.to,
        alsoAddressed: direct.has(JSON.stringify([line.agent, person, shown.t, shown.seq])),
        beforeTarget: !!next && (!target || after(target, next)), targetStart: target?.t ?? null });
    }
  }
  return { clear, presented: entries.length, entries };
}
