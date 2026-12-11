// Notes the world puts over an agent's head: what just happened to them in plain words (home for quiet hours, off to
// their group's meeting, a card sale at a till). They share the speech bubbles' queue, drawn dashed and in italics.

/** Puts a short note over an agent in the world view. */
export function noteInWorld(agent: string, text: string): void {
  if (typeof window === "undefined" || !text.trim()) return;
  window.dispatchEvent(new CustomEvent("noopolis-mind-voice", { detail: { agent, text, note: true } }));
}

/** The note over a buyer for a sale the run reports ("pays 4 by debit card for the flat white at Corner Café (till
 * 504)"): "Paid 4 by debit card, till 504". Undefined for anything else. */
export function saleNote(text: string): string | undefined {
  const sale = /^pays (\d+) (by \w+ card|in cash)\b.* \(till (\d+)\)$/u.exec(text);
  return sale ? "Paid " + sale[1] + " " + sale[2] + ", till " + sale[3] : undefined;
}
