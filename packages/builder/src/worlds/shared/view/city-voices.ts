// Narrator lines from the mind run, shown in an agent's bubble where its sentiment glyph would be.
const SHOWN_MS = 12000;
const lines = new Map<string, { text: string; at: number }>();
let listening = false;

function listen(): void {
  if (listening || typeof window === "undefined") return;
  listening = true;
  window.addEventListener("noopolis-mind-voice", (event: Event) => {
    const detail = (event as CustomEvent<{ agent?: string; text?: string }>).detail;
    if (detail.agent && detail.text) lines.set(detail.agent, { text: detail.text, at: performance.now() });
  });
}

/** The agent's narrator line while it is fresh. */
export function voiceOf(agentId: string): string | undefined {
  listen();
  const line = lines.get(agentId);
  if (!line) return undefined;
  if (performance.now() - line.at > SHOWN_MS) {
    lines.delete(agentId);
    return undefined;
  }
  return line.text;
}

export const hasVoices = (): boolean => {
  listen();
  return lines.size > 0;
};

const VOICE_MAX_W = 320, VOICE_LINE_H = 14;
const drawnWidth = (text: string): number => 20 + text.length * 5.6;

/** An estimate of the line's drawn width, for placing it clear of labels. */
export const voiceWidth = (text: string): number => Math.min(VOICE_MAX_W, Math.round(drawnWidth(text)));

/** The height a longer line adds when it wraps onto a second row. */
export const voiceExtraHeight = (text: string): number => drawnWidth(text) > VOICE_MAX_W ? VOICE_LINE_H : 0;
