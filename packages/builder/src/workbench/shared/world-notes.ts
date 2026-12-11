// Notes the world puts over an agent's head: what just happened to them in plain words (home for quiet hours, off to
// their group's meeting, a card sale at a till). They share the speech bubbles' queue, drawn dashed and in italics.

/** Puts a short note over an agent in the world view. */
export function noteInWorld(agent: string, text: string): void {
  if (typeof window === "undefined" || !text.trim()) return;
  window.dispatchEvent(new CustomEvent("noopolis-mind-voice", { detail: { agent, text, note: true } }));
}
