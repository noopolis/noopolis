// The page's read of the run's settled payments (`noopolis.payment.v1`, docs/banking.md) for Spending and What if:
// pages of the world record's sale entries from the mind worker, each checked again on arrival. Nothing here infers a
// payment from presence, needs or budgets; with no run, or no sale yet, the list is empty.
import { parsePayment, type Payment } from "@noopolis/model";
import { askMind, hasMindWorker } from "./society-minds.ts";

/** A page of payments: `run` changes when the run is reset or restarted, and `next` is where the next read starts. */
export interface SessionPayments { run: string; payments: Payment[]; next: number }

const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);

/** Parses the worker's reply, keeping only entries that are whole payments. */
export function paymentsReply(reply: unknown): SessionPayments | null {
  if (!isObject(reply) || typeof reply["run"] !== "string" || typeof reply["next"] !== "number" || !Array.isArray(reply["payments"])) return null;
  const payments = reply["payments"].flatMap((row: unknown) => (isObject(row) ? parsePayment(row) ?? [] : []));
  return { run: reply["run"], payments, next: reply["next"] };
}

/** The payments settled from record entry `from` on; null when the project has no run. Start at 0, then pass `next`,
 * and start over at 0 when `run` changes. */
export async function readPayments(projectId: string, from = 0): Promise<SessionPayments | null> {
  if (!hasMindWorker(projectId)) return null;
  return paymentsReply(await askMind(projectId, { op: "payments", from }).catch(() => null));
}
