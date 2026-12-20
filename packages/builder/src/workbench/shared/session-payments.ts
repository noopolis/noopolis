// The page's read of the run's settled payments (`noopolis.payment.v1`, docs/banking.md) for Spending and What if:
// pages of the world record's sale entries from the mind worker, each checked again on arrival. Nothing here infers a
// payment from presence, needs or budgets; with no run, or no sale yet, the list is empty.
import { parsePayment, type Payment } from "@noopolis/model";
import { askMind, hasMindWorker } from "./society-minds.ts";

/** A page of payments: `run` changes when the worker starts the run again (a restored run brings its receipts back), and
 * `next` is where the next read starts. `banking` is false when the run has no Banking, so it can take no payment. */
export interface SessionPayments { run: string; banking: boolean; payments: Payment[]; next: number }

const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);

/** Parses the worker's reply, keeping only entries that are whole payments. */
export function paymentsReply(reply: unknown): SessionPayments | null {
  if (!isObject(reply) || typeof reply["run"] !== "string" || typeof reply["banking"] !== "boolean" || typeof reply["next"] !== "number" || !Array.isArray(reply["payments"])) return null;
  const payments = reply["payments"].flatMap((row: unknown) => (isObject(row) ? parsePayment(row) ?? [] : []));
  return { run: reply["run"], banking: reply["banking"], payments, next: reply["next"] };
}

/** The payments settled from record entry `from` on; null when the project has no run. Start at 0, then pass `next`,
 * and start over at 0 when `run` changes. A payment's `session` tells a session reset apart: ticks repeat, ids do not. */
export async function readPayments(projectId: string, from = 0): Promise<SessionPayments | null> {
  if (!hasMindWorker(projectId)) return null;
  return paymentsReply(await askMind(projectId, { op: "payments", from }).catch(() => null));
}
