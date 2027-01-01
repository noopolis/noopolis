// Grammar target enums for small browser models (`DecisionTargets`), extracted from `society-world.ts`.
import { MEAL_LOT } from "./society-servings.ts";
import { actionChoices, findItem, itemText, packageLabel, type ActionSetup, type PlaceSetup } from "@noopolis/model";
import type { DecisionTargets } from "./chat-decision.ts";
import type { AgentMindSpec } from "./society-bodies.ts";
import { canSetDown, openHandChoices } from "./society-choice-history.ts";
import { workChoices } from "./society-work-progress.ts";
import { homeDropTargets, UNAVAILABLE_DURING_ROOM_WALK, withinReach } from "./society-home-rooms.ts";
import type { AgentState, HeldThing, Left, Offer } from "./society-world-types.ts";

/** A small model has a closed action vocabulary. Allow quoted amounts too,
 * without enumerating the entire wallet or revealing an unseen receipt. */
function amounts(agent: AgentState, balance: number) {
  const options = new Set(Array.from({ length: Math.min(balance, 20) }, (_, i) => i + 1));
  if (balance > 0) options.add(balance);
  const heard = agent.heard.filter(r => r.band === "clear" && r.called && r.read).slice(-6);
  for (const line of heard) {
    const money = /\$\s*(\d{1,9})(?!\d|[.,]\d)|(?<![\d.,])\b(\d{1,9})\s+pesos?\b|^\s*(\d{1,9})[.!]?\s*$/giu;
    for (const m of line.text.matchAll(money)) {
      const sum = Number(m[1] ?? m[2] ?? m[3]);
      if (sum > 0 && sum <= balance) options.add(sum);
    }
  }
  return [...options];
}

export interface TargetPlace { kind?: string; id: string; setup: PlaceSetup }

/** Where a fixed body stands in a place: at the things only staff use (the machine), else the first spot. */
export const postSpot = (place: TargetPlace | undefined): string | undefined =>
  place?.setup.things.find((thing) => thing.at && thing.actions.some((action) => action.who === "staff"))?.at ?? place?.setup.spots[0]?.name;

/** Seed physical stock once per world. Each copy has its own identity, even for identical labels. */
export function entranceItems(places: readonly (TargetPlace & { kind: string })[]): Left[] {
  return places.flatMap(place => {
    const stock = (id: string, label: string, spot?: string): Left => ({
      place: place.id, spot, openingItem: id, item: { id, label, kind: "tool", count: 1 },
    });
    const entry = (place.setup.entryItems ?? []).map((label, index) =>
      stock("entry/" + place.id + "/" + index, label, place.kind === "home" ? "doorway" : undefined));
    const work = place.setup.work;
    const supplies = work?.stock.map(({ label, count }, i): Left => ({ place: place.id, spot: work.at, pile: true,
      item: { id: "work/" + place.id + "/" + i, label, kind: "goods", count } })) ?? [];
    if (place.kind !== "home") return [...entry, ...supplies];
    return [...entry, ...place.setup.placedItems?.map(({ at, label }, i) => stock("placed/" + place.id + "/" + i, label, at)) ?? []];
  });
}

export interface TargetsInput {
  sent?: ReadonlyMap<string, ReadonlySet<number>>;
  approaching?: boolean;
  moved?: boolean;
  fresh?: readonly Offer[];
  shelf?: import("./society-pantry.ts").PantryShelf | undefined;
  id: string;
  place: TargetPlace | undefined;
  agent: AgentState;
  room?: string | undefined;
  go: { spots: string[]; places: string[]; lines: string[] };
  agents: readonly AgentMindSpec[];
  handles: ReadonlyMap<string, string>;
  isStaff: (id: string, place: TargetPlace) => boolean;
  heldThings: (id: string) => HeldThing[];
  nextTo: (a: string, b: string) => boolean;
  offers: readonly Offer[];
  left: readonly Left[];
  homeProps?: Readonly<Record<string, readonly string[]>> | undefined;
}

/** The values a small model may pick for each verb field this turn: the decoding grammar's enums. */
export function decisionTargetsOf(input: TargetsInput): DecisionTargets {
  const { id, place, agent, go, agents, handles, isStaff, heldThings, nextTo, offers, left, homeProps } = input;
  const things = agent.outside && agent.spot === "outside" ? [] : place?.setup.things ?? [];
  const byThing: Record<string, string[]> = {};
  const contacts = agents.flatMap(other => {
    const handle = handles.get(other.id);
    return handle && other.id !== id ? ["@" + handle] : [];
  });
  // Reachability must not depend on project order. Use the same address
  // book as a phone message. The bank still checks the account on use.
  const sent = new Set<string>();
  for (const [party, amounts] of input.sent ?? []) {
    const name = handles.get(party);
    if (name) for (const amount of amounts) sent.add("transfer " + amount + " to @" + name);
  }
  // Keep read-only choices, even after a lookup. Removing one can leave
  // a device with only payment instructions in the structured grammar.
  const said = (actions: readonly ActionSetup[]): string[] => actions.flatMap(action =>
    actionChoices(action.name, contacts).filter(choice => !sent.has(choice)));
  for (const thing of things) {
    const open = said(thing.actions.filter((action) => action.who === "anyone" || isStaff(id, place as TargetPlace)));
    if (open.length) byThing[thing.label] = open;
  }
  for (const [label, actions] of Object.entries(homeProps ?? {})) if (!byThing[label] && actions.length) byThing[label] = actions.flatMap(workChoices);
  for (const item of agent.items) if (item.use) byThing[item.label] = [item.use];
  for (const thing of heldThings(id)) byThing[thing.label] = said(thing.actions);
  const near = agents.filter((other) => other.id !== id && nextTo(id, other.id)).map((other) => "@" + handles.get(other.id));
  // An invitation to travel together still goes through the companion
  // handshake. Only offer people within reach and actual open destinations.
  const companions = !place || place.setup.space === "vehicle" || !go.places.length ? [] : [
    ...near, ...(near.length > 1 ? [near.join(" and ")] : []),
  ];
  const together = companions.flatMap(names => ["with " + names, ...go.places.map(dest => dest + " with " + names)]);
  const cash = agent.items.find((item) => item.kind === "money");
  const handable = agent.items.filter(item => item.kind !== "money").map(packageLabel);
  const fresh = input.fresh ?? [], noDeposit = new Set<string>();
  if (fresh.length) for (const label of handable) {
    const held = findItem(agent.items, label);
    if (held && !canSetDown(held, 1, fresh)) noDeposit.add(label);
  }
  if (cash) for (const n of amounts(agent, cash.count)) {
    const label = cash.label + " " + n;
    handable.push(label);
    if (!canSetDown(cash, n, fresh)) noDeposit.add(label);
  }
  const takable = [
    ...offers.filter((offer) => offer.to === id && nextTo(offer.from, id)).map((offer) => (offer.item.kind === "money" ? offer.item.label + " " + offer.item.count : packageLabel(offer.item))),
    ...left.filter(entry => withinReach(entry, place?.id, agent.spot, input.room)).map(entry => entry.item.kind === "money" ? itemText(entry.item) : packageLabel(entry.item)),
    ...(input.room === "kitchen" && place?.kind === "home" && input.shelf
      ? input.shelf.available(place.id).map(p => packageLabel(p.item) + (p.taskId === MEAL_LOT ? "" : " from pantry")) : []),
  ];
  const none = (values: string[]): string[] => (values.length ? [...new Set(values)] : ["none"]);
  return openHandChoices({
    ...(input.approaching ? { unavailable: UNAVAILABLE_DURING_ROOM_WALK } : (input.moved || fresh.length > 0) && { unavailable: ["go", "leave"] }),
    // Contacts are the same address book already in the agent's prompt.
    // A single optional recipient does not imply anyone can hear the line.
    fields: { ...(contacts.length && { "say.to": contacts }), "go.to": none([...go.spots, ...go.lines, ...go.places, ...together]), "use.thing": none(Object.keys(byThing)), "hand.item": none(handable), "hand.to": none(homeProps ? [...near, ...homeDropTargets(input.room, homeProps)] : near), "take.item": none(takable) },
    dependent: { "use.action": { on: "thing", options: byThing } },
  }, offers, handles, id, noDeposit);
}

/** Short @names from first names, unique within the run. */
export function atNames(agents: readonly { id: string; name: string }[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const agent of agents) {
    const base = (agent.name.split(" ")[0] ?? agent.id).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "") || agent.id;
    let name = base;
    for (let n = 2; [...out.values()].includes(name); n += 1) name = base + n;
    out.set(agent.id, name);
  }
  return out;
}
