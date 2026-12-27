// One line as said aloud: a model reply cut to what a person would say, shared by room talk and the inner council.
/** Character cap for compact 0.6B browser-model replies. */
export const LONGEST = 160;
/** Character cap for frontier/endpoint teacher-model multi-sentence replies (2–4 natural sentences). */
export const LONGEST_TEACHER = 560;

export interface SpokenLineOptions {
  /** Custom character ceiling (defaults to LONGEST_TEACHER when `rich` is true, else LONGEST). */
  maxLength?: number;
  /** When true, preserves multi-sentence replies across line breaks while still stripping thinking tags and stage directions. */
  rich?: boolean;
}

/** At most `maxLength` characters, ending on a whole sentence when one fits, else on a whole word. */
const shortened = (line: string, maxLength = LONGEST): string => {
  if (line.length <= maxLength) return line;
  const head = line.slice(0, maxLength);
  if (/[.!?]$/.test(head) && (!line[maxLength] || /\s/.test(line[maxLength]))) return head;
  const sentence = Math.max(head.lastIndexOf(". "), head.lastIndexOf("! "), head.lastIndexOf("? "));
  return sentence > 40 ? head.slice(0, sentence + 1) : head.slice(0, head.lastIndexOf(" ")).replace(/[,;:]$/, "") + "...";
};

/** Drops Qwen/reasoning `<think>...</think>` scratchpads (closed or truncated at max tokens). */
export const stripThinking = (text: string): string =>
  text.replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, "").trim();

const PARTS = /^(?:persona|ego|shadow|self|anima|animus)\s*:\s*/i;
const META_FOOTER = /^(?:notes?|follow|reasoning|explanation|analysis|---)\b/i;

/** One line (or multi-sentence teacher utterance) as said aloud: without thinking tags, emojis, markdown, stage directions or a "Name:" lead. */
export function spokenLine(text: string, name: string, options?: SpokenLineOptions): string {
  const cleaned = stripThinking(text);
  const rich = options?.rich === true;
  const maxLength = options?.maxLength ?? (rich ? LONGEST_TEACHER : LONGEST);
  let line: string;
  if (rich) {
    const kept: string[] = [];
    for (const part of cleaned.split("\n").map((segment) => segment.trim()).filter(Boolean)) {
      if (kept.length > 0 && META_FOOTER.test(part)) break;
      kept.push(part);
    }
    line = kept.join(" ");
  } else {
    line = cleaned.split("\n").map((part) => part.trim()).find(Boolean) ?? "";
  }
  const own = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const spoken = line
    // Strip single-asterisk narrator stage directions (`*sighs*`, `*(wiping counter)*`) while keeping `**bold**` words.
    .replace(/(^|[^*])\*([^*\n]{2,80})\*(?!\*)/g, "$1 ")
    .replace(/[*_`]+/g, "")
    .replace(/\p{Extended_Pictographic}|\uFE0F/gu, "")
    .replace(/\[[^\]]{2,50}\]/g, " ")
    .replace(/^\s*\([^)]{2,60}\)\s*/g, "")
    .replace(/\s*\([^)]{2,60}\)\s*$/g, "")
    .replace(new RegExp("^" + own + "\\s*:\\s*", "i"), "")
    .replace(PARTS, "")
    .replace(/^["“']+|["”']+$/g, "")
    .replace(/\s+/g, " ")
    .trim()
    // A speaker never calls itself by name: "Mara, did you..." said by Mara is "Did you...".
    .replace(new RegExp("^" + own + "\\s*,\\s*(\\S)", "i"), (_all: string, first: string) => first.toUpperCase());
  return shortened(spoken, maxLength);
}

interface Spoken { line: string; place: string; text: string }
/** One line of a conversation: who said it (an agent id, or the name heard), where, and the words as this agent got them. */
export interface TalkLine { from: string; place: string; text: string; heard: boolean }
const order = (line: string): number => Number(line.replace(/\D+/g, "")) || 0;

/** Everything an agent said aloud and heard, oldest first, in the order it was said. Heard lines keep what the hearing
 * rule let through: a partly heard line is marked, a gist is in brackets. */
export function talkOf(me: { said: readonly Spoken[]; heard: readonly (Spoken & { band: string; speaker?: string | null | undefined; who: string })[] }, self: string): TalkLine[] {
  return [
    ...me.said.map((line) => ({ at: order(line.line), from: self, place: line.place, text: line.text, heard: false })),
    ...me.heard.map((line) => ({
      at: order(line.line), from: line.speaker ?? line.who, place: line.place, heard: true,
      text: line.band === "gist" ? "(" + line.text + ")" : line.band === "partial" ? line.text + " (partly heard)" : line.text,
    })),
  ].sort((a, b) => a.at - b.at).map((line) => ({ from: line.from, place: line.place, text: line.text, heard: line.heard }));
}
