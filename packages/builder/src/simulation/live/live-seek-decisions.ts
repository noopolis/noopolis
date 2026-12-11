// A coarse seek moves the world on without asking the organization for its actions, so a decision scheduled inside
// the jump (a resident setting off for the cafe, say) would never be taken and its resident would stay at home. The
// jump stops at each such tick for one full step, so the organization takes the decision, and then goes on.

/** The ticks the organization's scheduled decisions (browser-agents.json) fall on, in order. */
export function decisionTicks(manifests: Readonly<Record<string, string>>): number[] {
  const text = manifests["browser-agents.json"];
  if (!text) return [];
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { return []; }
  const decisions = parsed && typeof parsed === "object" && "decisions" in parsed && Array.isArray(parsed.decisions) ? parsed.decisions : [];
  const ticks = new Set<number>();
  for (const decision of decisions) {
    const tick: unknown = decision && typeof decision === "object" && "tick" in decision ? decision.tick : undefined;
    if (typeof tick === "number" && Number.isSafeInteger(tick) && tick >= 0) ticks.add(tick);
  }
  return [...ticks].sort((a, b) => a - b);
}

/** The decision ticks a jump from `from` (the next tick to play) to `to` passes over: each needs a full step. */
export function decisionStops(ticks: readonly number[], from: number, to: number): number[] {
  return ticks.filter((tick) => tick >= from && tick < to);
}
