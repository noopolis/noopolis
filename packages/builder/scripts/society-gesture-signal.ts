/** What a recorded act looks like for a moment, for the page: a sip, a nod, or a thing handed over or taken. */
export interface GestureSignal {
  kind: "gesture"; agent: string; act: "drink" | "give" | "take" | "nod" | "aside"; other?: string;
  /** The small act inside a longer one in the words of the record, and the clock then. */
  says?: string; time?: string;
  /** Seconds after this step, for who has to fill a glass first. */
  after?: number;
}

export function gestureSignal(kind: string, { agent, action, to, from, time }: Record<string, unknown>): GestureSignal | undefined {
  if (typeof agent !== "string") return undefined;
  if (kind === "used") return action === "drink" ? { kind: "gesture", agent, act: "drink" }
    : action === "drink water" ? { kind: "gesture", agent, act: "drink", after: 12 } : undefined;
  if (kind === "hand" && typeof to === "string") return { kind: "gesture", agent, act: "give", other: to };
  if (kind === "take" && typeof from === "string") return { kind: "gesture", agent, act: "take", other: from };
  if (kind === "aside" && typeof action === "string") return { kind: "gesture", agent, act: "aside", says: action, ...(typeof time === "string" && { time }), ...(typeof to === "string" && { other: to }) };
  return kind === "gesture" && action === "nod" ? { kind: "gesture", agent, act: "nod", ...(typeof to === "string" && { other: to }) } : undefined;
}
