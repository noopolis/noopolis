import type { Account, Holding } from "@noopolis/model";
import { savedRunValue, putRunValue } from "./session-disk.ts";

export interface HeldAt { tick: number; holding: Holding }
export type HoldingHistory = Map<string, HeldAt[]>;
/** A saved run's money: each agent's holding history, each till, the run's money record (its `opening` entry, each
 * `session` boundary and every `bank` entry) so receipts come back with the balances they explain, and the run's logical
 * id (`run`), the same on every reload, and each agent's ongoing visit (`visits`). `bank` is an older form's receipts without an opening, kept as it was saved. */
export interface SavedHoldings { agents: HoldingHistory; tills: Map<string, Account>; ledger?: Record<string, unknown>[]; bank?: Record<string, unknown>[]; run?: string; visits?: Record<string, SavedVisit> }
/** Where an agent stood in a place when the run was saved, and its arrival there: the `arrive` entry and how many
 * money entries came before it (`at`), so a reload goes on with the same visit instead of starting a new one. */
export interface SavedVisit { place: string; spot?: string; outside: boolean; sitting: boolean; arrived?: { at: number; entry: Record<string, unknown> } }

export function noteHolding(history: HoldingHistory, id: string, tick: number, holding: Holding): void {
  const changes = history.get(id) ?? [];
  while (changes.length && changes.at(-1)!.tick >= tick) changes.pop();
  changes.push({ tick, holding });
  if (changes.length > 512) changes.splice(1, 1);
  history.set(id, changes);
}
export const readHoldings = (id: string) => savedRunValue<SavedHoldings>("holdings", id);
export const saveHoldings = (id: string, state: SavedHoldings) => putRunValue("holdings", id, state);
