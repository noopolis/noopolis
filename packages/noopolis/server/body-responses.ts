/** Count the response the agent runtime received after parsing. A body
 * call is one model completion, not necessarily a whole decision. Closing
 * text can be legitimate and an explicit wait is a tool choice. Never
 * retain the actor, prompt, text, tool arguments or provider metadata. */
export function bodyResponses() {
  const counts = { total: 0, tools: 0, textOnly: 0, blank: 0, unknown: 0, emptySay: 0 };
  return {
    counts,
    observe(call: { purpose?: unknown; calls?: unknown; reply?: unknown }) {
      if (call.purpose !== "body") return;
      counts.total++;
      const calls: unknown = call.calls;
      if (!Array.isArray(calls)) {
        counts.unknown++;
      } else if (calls.length) {
        counts.tools++;
        if (calls.some((c: unknown) => {
          if (!c || typeof c !== "object" || !("name" in c) || c.name !== "say") return false;
          const a = "arguments" in c ? c.arguments : undefined;
          return !a || typeof a !== "object" || !("text" in a) || typeof a.text !== "string" || !a.text.trim();
        })) counts.emptySay++;
      } else if (typeof call.reply !== "string") counts.unknown++;
      else if (call.reply.trim()) counts.textOnly++;
      else counts.blank++;
    },
  };
}
