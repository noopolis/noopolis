// One line as said aloud: a model reply cut to what a person would say, shared by room talk and the inner council.
const LONGEST = 160;
/** At most LONGEST characters, ending on a whole sentence when one fits, else on a whole word. */
const shortened = (line: string): string => {
  if (line.length <= LONGEST) return line;
  const head = line.slice(0, LONGEST);
  const sentence = Math.max(head.lastIndexOf(". "), head.lastIndexOf("! "), head.lastIndexOf("? "));
  return sentence > 40 ? head.slice(0, sentence + 1) : head.slice(0, head.lastIndexOf(" ")).replace(/[,;:]$/, "") + "...";
};

/** One line as said aloud: its first line, without a "Name:" lead or quotes, shortened to a whole sentence or word. */
export function spokenLine(text: string, name: string): string {
  const line = text.split("\n").map((part) => part.trim()).find(Boolean) ?? "";
  const own = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const spoken = line.replace(new RegExp("^\\**" + own + "\\**\\s*:\\s*", "i"), "")
    .replace(/^["“']+|["”']+$/g, "").trim()
    // A speaker never calls itself by name: "Mara, did you..." said by Mara is "Did you...".
    .replace(new RegExp("^" + own + "\\s*,\\s*(\\S)", "i"), (_all: string, first: string) => first.toUpperCase());
  return shortened(spoken);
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

/** The prompt rule that keeps a speaker off the lines it was just turned down for. */
export const avoidRule = (lines: readonly string[]): string =>
  lines.length ? " These would repeat what was said, so say something new instead: " + lines.map((line) => "\"" + line + "\"").join(", ") + "." : "";
