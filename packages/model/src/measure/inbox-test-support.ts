/** Older tests supplied bare first-display events. Include what the reader was actually shown. */
export function withInboxResult(e: Record<string, unknown>) {
  if (e.kind !== "phone-presented" || e.via !== "read") return [e];
  const sender = String(e.sender || e.from), readId = "read-" + String(e.messageId);
  return [{ ...e, sender, readId }, {
    kind: "verb", tick: e.tick, agent: e.agent, verb: "read", ok: true, params: { from: "phone" }, readId, readStatus: "content",
    result: "To your phone, on Moltnet:\n- " + sender + ": “" + String(e.text) + "” (text only, no attachments)",
  }];
}
