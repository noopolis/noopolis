import type { ActionEvent, BehaviorTrace } from "./behavior-types.ts";

const amount = (e: ActionEvent) => e.verb === "use" && e.requestedAction
  ? Number(/^transfer\s+(\d+)\s+to\s+\S/iu.exec(e.requestedAction.trim())?.[1] ?? 0) : 0;

/** Pair a posted transfer with its acknowledgement. The handle used in
 * the request can differ from both the name on the receipt and the id
 * of the credited account. Only the ledger identifies the recipient.
 * A second posting is evidence to inspect, never a claim about intent. */
export function personalTransfers(trace: BehaviorTrace) {
  const commands = trace.action.filter(a => a.outcomeSource === "explicit" && amount(a) > 0);
  const paired = new Set<ActionEvent>();
  const last = new Map<string, ActionEvent>();
  const rows = [];
  const posted = trace.action.filter(a => a.verb === "bank" && a.to === "person" && /^transfer\b/iu.test(a.result));
  const interrupted = (first: number, next: number, agent: string) =>
    trace.sense.some(w => w.agent === agent && w.seq !== undefined && w.seq > first && w.seq < next)
    || trace.mind.some(m => m.agent === agent && m.kind === "decision" && m.seq !== undefined && m.seq > first && m.seq < next);
  for (const bank of posted) {
    const { t, seq, agent, clock } = bank, party = bank.transfer?.party ?? "", device = bank.transfer?.device ?? "";
    const local = trace.action.filter(a => a.agent === agent && a.t === t && a.seq !== undefined && (a.outcomeSource || a.verb === "bank"));
    const index = local.indexOf(bank);
    const before = local[index - 1], after = index === -1 ? undefined : local[index + 1];
    const named = Number(/^transfer\s+(\d+)\s+to\s+\S/iu.exec(bank.result)?.[1] ?? 0);
    const valid = !!agent && !!party && party !== agent && Number.isSafeInteger(bank.amount) && bank.amount > 0 && named === bank.amount;
    const pairedCommand = valid && device && seq !== undefined && after?.seq !== undefined && after.seq > seq
      && after.outcomeSource === "explicit" && after.ok && amount(after) === bank.amount && after.item === device
      && after.result === "Done: " + bank.result + "." && !paired.has(after) && before?.verb !== "bank"
      && !interrupted(seq, after.seq, agent) ? after : undefined;
    if (pairedCommand) paired.add(pairedCommand);
    const afterCheck = !!pairedCommand && seq !== undefined && before?.seq !== undefined && before.seq < seq
      && before.outcomeSource === "explicit" && before.verb === "use" && before.item === device && before.ok
      && before.requestedAction?.trim().toLowerCase() === "check balance" && before.result.startsWith("Your account holds ")
      && !interrupted(before.seq, seq, agent);
    const key = JSON.stringify([agent, party, bank.amount]);
    const prior = last.get(key);
    const ordered = valid && seq !== undefined && prior?.seq !== undefined && prior.seq < seq;
    const previous = ordered && prior.t === t ? prior.seq : null;
    // Same sum and account at a later time can be deliberate. Show both moments to a reviewer, with
    // evidence of another input to the payer. Never fold these into same-tick duplicates.
    const laterMatch = ordered && t > prior.t ? { seq: prior.seq, t: prior.t, gapSec: t - prior.t,
      newInput: trace.sense.some(w => w.agent === agent && w.seq !== undefined && prior.seq !== undefined && w.seq > prior.seq && w.seq < seq) } : null;
    if (valid) last.set(key, bank);
    rows.push({ t, clock, seq: seq ?? null, agent, party, amount: bank.amount, command: pairedCommand?.seq ?? null,
      previous, laterMatch, afterCheck, valid });
  }
  const refused = commands.filter(a => !a.ok).length;
  return { rows, summary: { attempts: commands.length, refused, posted: posted.length, paired: paired.size,
    unmatched: posted.length - paired.size, unpairedCommands: commands.length - refused - paired.size,
    repeated: rows.filter(r => r.previous !== null).length, afterCheck: rows.filter(r => r.afterCheck).length,
    laterMatches: rows.filter(r => r.laterMatch).length, laterWithNewInput: rows.filter(r => r.laterMatch?.newInput).length,
    invalid: rows.filter(r => !r.valid).length, resolutionSec: trace.simSecondsPerTick ?? null } };
}
