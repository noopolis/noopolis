// Money a thing's action moves, and what a sale handed over (docs/banking.md). Called by the one generic `use`.
import { sentThisDecision } from "./society-choice-history.ts";
import {
  balanceText, CASH, findItem, moveMoney, nextPaymentNumber, openAccount, paymentId, removeItem, tillOf,
  type Account, type ActionSetup, type ItemSpec, type PaymentFields, type ThingSetup,
} from "@noopolis/model";
import type { World, WorldPlace } from "./society-world.ts";
import type { Acted } from "./society-world-types.ts";

type Banked = { ok: boolean; text: string };
const refused = (text: string): Banked => ({ ok: false, text });

/** A money action: reads the account, or moves money between cash, the account, the card and the other side. */
export function bank(world: World, agentId: string, thing: ThingSetup, action: ActionSetup, match: { amount?: number; person?: string }, acted: Acted, placeId?: string): Banked {
  const me = world.of(agentId);
  const account = world.accounts.get(agentId);
  if (!account) return refused("You have no bank account here.");
  if (action.tells) {
    world.log("balance", { agent: agentId, thing: thing.label });
    return { ok: true, text: balanceText(account) };
  }
  const move = action.moves;
  if (!move) return refused("The " + thing.label + " does nothing with money.");
  const sum = move.sum === "amount" ? match.amount : move.sum;
  if (sum === undefined) return refused("Say how much: " + action.name.replace("{amount}", "20") + ".");
  let party: string | undefined;
  let other: Account | undefined;
  if (move.to === "person") {
    party = match.person ? world.who(match.person) : undefined;
    if (!party || party === agentId) return refused("Nobody called " + (match.person ?? "that") + " to pay in this city.");
    other = world.accounts.get(party);
    if (!other) return refused(world.nameOf(party) + " has no bank account.");
    if (move.from === "account" && action.name === "transfer {amount} to {person}"
      && sentThisDecision(world.record, agentId, world.currentTick() ?? 0).get(party)?.has(sum))
      return refused("You already sent " + sum + " to " + world.nameOf(party) + " in this decision. No second transfer was made.");
  } else if (move.to === "place") {
    if (!placeId) return refused("Pay at a place that takes cards.");
    party = tillOf(placeId);
    other = world.accounts.get(party) ?? openAccount();
  }
  const done = moveMoney({ from: move.from, to: move.to, sum, max: move.max }, { items: me.items, account }, other, world.newId("cash"));
  if (!done.ok) return refused(done.why);
  me.items = action.needs.reduce((items, need) => removeItem(items, need.label, need.count).items, done.items);
  world.pruneOffers();
  if (done.account) world.accounts.set(agentId, done.account);
  if (party && done.other) world.accounts.set(party, done.other);
  const text = action.name.replace("{amount}", String(sum)).replace("{person}", party && move.to === "person" ? world.nameOf(party) : "");
  const sold = move.to === "place" && placeId ? world.places.get(placeId) : undefined;
  const item = sold && soldItem(sold, action);
  const paid = sold && party ? settled(world, agentId, sold.id, party, move.from, item?.label) : undefined;
  world.log("bank", { agent: agentId, from: move.from, to: move.to, sum, ...(party && { party }), thing: thing.label, action: text, ...paid });
  const how = move.from === "cash" ? " in cash" : " by " + move.from + " card";
  // A sale names how it was paid and what the till holds after it, so the Feed shows the till at work.
  acted(agentId, sold && party
    ? "pays " + sum + how + (item ? " for the " + item.label : "") + " at " + sold.name + " (till " + (world.accounts.get(party)?.balance ?? sum) + ")"
    : text + " at the " + thing.label);
  if (move.to === "person" && party) world.notify(party, world.nameOf(agentId) + " sent you " + sum);
  const place = placeId && move.to === "place" ? world.placeOf(agentId) : undefined;
  for (const staff of place?.setup.staff ?? []) if (staff !== agentId) world.notify(staff, world.nameOf(agentId) + " paid " + sum + (move.from === "cash" ? " in cash" : " by card"));
  return { ok: true, text: "Done: " + text + "." + (move.to === "cash" || move.from === "cash" ? " You hold cash " + (findItem(me.items, "cash")?.count ?? 0) + "." : "") };
}

/** A sale's payment fields (`noopolis.payment.v1`): its run-wide id, the place, what it bought and both sides after it. */
function settled(world: World, buyer: string, place: string, till: string, from: string, item: string | undefined): PaymentFields {
  const account = world.accounts.get(buyer), cash = findItem(world.of(buyer).items, CASH)?.count ?? 0;
  return {
    payment: paymentId(nextPaymentNumber(world.record)), place, ...(item && { item }), sellerBalance: world.accounts.get(till)?.balance ?? 0,
    buyerBalance: from === "cash" ? cash : account?.balance ?? 0, ...(from === "credit" && { buyerOwed: account?.owed ?? 0 }),
  };
}

/** The item a card sale pays for: the one it hands over, else, at a counter whose staff make the order, the made item its
 * name names ("pay for espresso by debit card" pays for what "make espresso" gives). */
export function soldItem(place: WorldPlace, action: ActionSetup): ItemSpec | undefined {
  if (action.gives) return action.gives;
  const made = place.setup.things.flatMap((thing) => thing.actions.flatMap((entry) => (entry.who === "staff" && entry.gives && action.name.includes(entry.gives.label) ? [entry.gives] : [])));
  return made.sort((a, b) => b.label.length - a.label.length)[0];
}
