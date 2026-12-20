import type { Account, Holding } from "@noopolis/model";
import { savedRunValue, putRunValue } from "./session-disk.ts";

export interface HeldAt { tick: number; holding: Holding }
export type HoldingHistory = Map<string, HeldAt[]>;
/** A saved run's money: each agent's holding history, each till, and the run's `bank` record entries (payments, wages,
 * transfers) so the receipts come back with the balances they explain. */
export interface SavedHoldings { agents: HoldingHistory; tills: Map<string, Account>; bank?: Record<string, unknown>[] }

export function noteHolding(history: HoldingHistory, id: string, tick: number, holding: Holding): void {
  const changes = history.get(id) ?? [];
  while (changes.length && changes.at(-1)!.tick >= tick) changes.pop();
  changes.push({ tick, holding });
  if (changes.length > 512) changes.splice(1, 1);
  history.set(id, changes);
}
export const readHoldings = (id: string) => savedRunValue<SavedHoldings>("holdings", id);
export const saveHoldings = (id: string, state: SavedHoldings) => putRunValue("holdings", id, state);
