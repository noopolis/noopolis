import { conversationEvidence, replyPairs, type BehaviorTrace, type ContextLine } from "@noopolis/model";

type Line = ContextLine & {
  clock: string; id: string | undefined; seq: number | undefined;
  heard: Record<string, string> | undefined; to: string | undefined; available: number;
};

interface ReplyAccess {
  lines: Line[];
  middle: ReturnType<typeof conversationEvidence>["middleTurns"];
  sample: ReturnType<typeof replyPairs<Line>>;
  audible: number;
  linked: (cue: Line, reply: Line) => boolean;
  known: (line: Line, reply: Line) => boolean;
}

/** Freeze the eligible set before drawing alternatives. Eventual acoustic access
 * does not show that the words were available when the reply was chosen. */
export function replyAccess(trace: BehaviorTrace): ReplyAccess {
  const { promptLinks, prompts, middleTurns } = conversationEvidence(trace);
  const input = new Map(promptLinks.map(row => [row.seq, row.inputs]));
  const once = new Set<string>(), duplicate = new Set<string>();
  const spoken = trace.speech.filter(s => s.kind === "say");
  for (const s of spoken) {
    if (!s.line) continue;
    if (once.has(s.line)) duplicate.add(s.line);
    once.add(s.line);
  }
  const lines = spoken.filter(s => s.place && (s.room || s.spot)).map(s => {
    return { speaker: s.agent, room: s.place + "/" + (s.room || s.spot), text: s.text, start: s.t,
      clock: s.clock, to: s.to, heard: s.heardBy, id: s.line, seq: s.seq,
      available: s.endSec ?? s.t + (s.estimatedSpeechSec ?? 0) };
  });
  const clear = (a: Line, b: Line) => b.to === a.speaker && a.heard?.[b.speaker] === "clear";
  const audible = replyPairs(lines, clear).eligible;
  const linked = (a: Line, b: Line) => clear(a, b) && !!a.id && !duplicate.has(a.id)
    && b.seq !== undefined && !!input.get(b.seq)?.includes(a.id);
  const sample = replyPairs(lines, linked);

  // Earlier dialogue may have been presented in a different decision. Keep
  // only verified words available by the time the alternative would be spoken.
  const known = (line: Line, reply: Line) =>
    !!line.id && !duplicate.has(line.id) && line.heard?.[reply.speaker] === "clear" && prompts.rows.some(p =>
      p.status === "verified" && p.agent === reply.speaker && p.line === line.id && p.t >= line.available
      && p.seq !== undefined && line.seq !== undefined && reply.seq !== undefined && p.seq > line.seq && p.seq < reply.seq);
  return { lines, sample, audible, known, linked, middle: middleTurns };
}
