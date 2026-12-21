// The page's read of the run's settled payments (`noopolis.payment.v1`, docs/banking.md) for Spending and What if:
// pages of the world record's sale entries from the mind worker, each checked again on arrival. Nothing here infers a
// payment from presence, needs or budgets; with no run, or no sale yet, the list is empty.
import { parsePayment, type Payment } from "@noopolis/model";
import { askMind, hasMindWorker } from "./society-minds.ts";

/** A page of payments. `run` is the run's logical id: the same after a reload (a restored run brings its receipts back),
 * new after a confirmed reset. `next` is where the next read starts (a count of payments). `session` is the session the
 * run is in now, also when it has no sale yet. `banking` is false when the run has no Banking, so it can take no payment. */
export interface SessionPayments { run: string; banking: boolean; payments: Payment[]; next: number; session: number }

const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);

/** Parses the worker's reply, keeping only entries that are whole payments. */
export function paymentsReply(reply: unknown): SessionPayments | null {
  if (!isObject(reply) || typeof reply["run"] !== "string" || typeof reply["banking"] !== "boolean" || typeof reply["next"] !== "number" || typeof reply["session"] !== "number" || !Array.isArray(reply["payments"])) return null;
  const payments = reply["payments"].flatMap((row: unknown) => (isObject(row) ? parsePayment(row) ?? [] : []));
  return { run: reply["run"], banking: reply["banking"], payments, next: reply["next"], session: reply["session"] };
}

/** The run's payments from the `from`-th on; null when the project has no run. Start at 0, then pass `next`, and start
 * over at 0 when `run` changes. A payment's `session` tells a rewind apart: ticks repeat, ids do not. */
export async function readPayments(projectId: string, from = 0): Promise<SessionPayments | null> {
  if (!hasMindWorker(projectId)) return null;
  return paymentsReply(await askMind(projectId, { op: "payments", from }).catch(() => null));
}
