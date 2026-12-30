import type { Item } from "@noopolis/model";
import type { AgentState, Offer } from "./society-world-types.ts";

/** A tool means one physical copy. Counted goods and money remain available
 * while the same pile covers the amount. Never substitute a different parcel. */
export function offerSource(items: readonly Item[], promised: Item) {
  return items.find(item => item.kind === promised.kind && item.label === promised.label &&
    item.count >= promised.count && item.delivery?.agent === promised.delivery?.agent &&
    (promised.kind !== "tool" || item.id === promised.id));
}

/** Filter on display and on inventory changes. Once a whole pile is gone,
 * acquiring another one later cannot silently create a fresh offer. */
export const supportedOffers = (offers: Offer[], state: ReadonlyMap<string, AgentState>) =>
  offers.filter(o => offerSource(state.get(o.from)?.items ?? [], o.item));
