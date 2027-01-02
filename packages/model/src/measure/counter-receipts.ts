import type { BehaviorTrace } from "./behavior-types.ts";

/** Review opportunities to recall prior customers. Seeing a receipt does
 * not establish that an agent remembered it accurately when speaking. */
export function counterReceipts(trace: BehaviorTrace) {
  const results = [];
  const registered = trace.action.filter(s => s.checkout?.counter);
  for (const sale of registered) {
    const counter = sale.checkout?.counter;
    if (sale.verb !== "bank" || !sale.ok || !counter || sale.seq === undefined) continue;
    const payment = sale.checkout?.id;
    if (!payment) continue;
    const cue = sale.clock.slice(0, 5) + " at this till " + counter.customer + " paid";
    for (const agent of counter.staff) {
      const seq = sale.seq;
      const exit = trace.state.find(s => s.agent === agent && s.seq !== undefined && s.seq > seq
        && ["go", "arrive", "sleep"].includes(s.kind));
      const prompts = trace.sense.filter(w => w.agent === agent && w.place === sale.place && w.promptRecorded
        && w.seq !== undefined && w.seq > seq && w.seq < (exit?.seq ?? Infinity) && w.t >= sale.t
        && Math.floor(w.t / 60) - Math.floor(sale.t / 60) <= 30);
      const first = prompts.findIndex(w => w.tillNotices?.includes(payment) && w.text.includes(counter.notice));
      // The reminder includes the clock minute and name. Two sales can have
      // the same label even though the full notices have independent IDs.
      const ambiguous = registered.some(other => other !== sale && other.place === sale.place
        && Math.floor(other.t / 60) === Math.floor(sale.t / 60) && other.checkout?.counter?.customer === counter.customer
        && other.checkout.counter.staff.includes(agent));
      const recalled = ambiguous ? -1 : prompts.findIndex(w => w.text.includes(cue));
      const elapsed = (i: number) => {
        const prompt = prompts[i];
        return prompt ? prompt.t - sale.t : null;
      };
      results.push({ agent, buyer: sale.agent, place: sale.place, clock: sale.clock, t: sale.t, payment,
        seenSec: elapsed(first), nextSec: first >= 0 ? elapsed(first + 1) : null, recalledSec: elapsed(recalled),
        ambiguous, premature: recalled >= 0 && (first < 0 || recalled <= first) });
    }
  }
  return results;
}
