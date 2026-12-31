import type { BehaviorTrace } from "./behavior-types.ts";

/** What the recipient's new observation explicitly showed. Many offers do
 * not imply many outstretched items. The giver may have changed the offer
 * between observations. An unchanged, omitted People line is no new view. */
export function offerDisplays(trace: BehaviorTrace) {
  const transfers = trace.transfers ?? [], rows = [];
  let observed = 0;
  for (const w of trace.sense) {
    const line = /^People: ([^\n]+)/m.exec(w.text)?.[1];
    if (!line?.includes("holds out ")) continue;
    const { seq, agent: to, place, t } = w;
    for (const m of line.matchAll(/@([\w-]+) \([^@\n]*?holds out ([^@\n]+?) to you\)/gu)) {
      observed++;
      const [, agent, text] = m;
      // Only accept a literal handle match. Do not infer a person from
      // a partial name, a role or a similar object shown by someone else.
      if (!agent || !text || !place || !to || to === agent || seq === undefined || !trace.simSecondsPerTick) continue;
      const prior = transfers.filter(r => r.kind === "hand" && r.agent === agent && r.to === to && r.place === place
        && r.seq < seq && r.t <= t && t - r.t < 180);
      const labels = text.split(" and ").map(name => name.replace(/ \(drink\)$/, ""));
      if (new Set(labels).size !== labels.length || prior.some(r => r.item.includes(" and ") && text.includes(r.item))) continue;
      const seen = labels.flatMap(label => {
        const offer = prior.findLast(r => r.item === label);
        if (!offer?.transferId || trace.sessionStarts?.some(n => n > offer.seq && n < seq)) return [];
        const between = (e: { seq?: number }) => e.seq !== undefined && offer.seq < e.seq && e.seq < seq;
        if (trace.state.some(e => (e.agent === agent || e.agent === to) && between(e)
          && ["go", "sleep", "spot", "arrive"].includes(e.kind))) return [];
        if (transfers.some(r => r.kind === "take" && r.transferId === offer.transferId && between(r))) return [];
        if (trace.action.some(a => a.agent === agent && a.to === to && a.withdrawnOffer === offer.transferId && between(a))) return [];
        const used = trace.action.some(a => a.verb === "use" && a.item === label && a.agent === agent
          && a.outcomeSource === "explicit" && a.ok && between(a));
        return [{ label, used, t: offer.t, seq: offer.seq }];
      });
      if (seen.length !== labels.length || seen.some((item, i) => item.seq <= (seen[i - 1]?.seq ?? -1))) continue;
      rows.push({ agent, to, place, seq, earlier: seen[0]?.t ?? t, t, labels, used: seen.filter(s => s.used).map(s => s.label) });
    }
  }
  return { observed, unmatched: observed - rows.length, rows };
}
