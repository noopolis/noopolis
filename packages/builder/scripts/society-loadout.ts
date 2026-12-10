// Live edits in a mind run (docs/clothing.md, docs/banking.md): an operator changes what an agent holds, wears and
// carries in cards while the run plays. Each edit is an `edit` entry in the world record with the holding it leaves,
// and each change the run makes by itself (use, hand, take, a bank move, a change of clothes) a `holding` entry, so a
// replay reads what an agent held at any tick from the record alone. Every body reads the same world state, so an edit
// reaches fixed, seeded and model bodies alike.
import { applyLiveEdit, clothingPackage, editEntry, holdingAt, wornChanges, type Clothes, type Holding, type LiveEdit, type WornChange } from "@noopolis/model";
import type { World } from "./society-world.ts";

export function trackHoldings(world: World, clothing: boolean) {
  const packages = [...world.packages, ...(clothing ? [clothingPackage.id] : [])];
  const ids = [...world.state.keys()];
  const now = (id: string): Holding => {
    const agent = world.of(id), account = world.accounts.get(id);
    return { items: agent.items.map((item) => ({ ...item })), ...(clothing && { clothes: { ...agent.clothes } }), ...(account && { account: { ...account } }) };
  };
  const opening = new Map(ids.map((id) => [id, now(id)]));
  const last = new Map([...opening].map(([id, holding]) => [id, JSON.stringify(holding)]));
  // What each agent wears as the record last showed it, and how far the record has been read for changes of clothes.
  const wearing = new Map<string, Clothes>(clothing ? [...opening].map(([id, holding]) => [id, holding.clothes ?? {}]) : []);
  let read = 0;
  /** Logs a holding entry for each agent whose holding changed since the record last showed it. */
  const note = (): void => {
    for (const id of ids) {
      const holding = now(id), text = JSON.stringify(holding);
      if (text === last.get(id)) continue;
      last.set(id, text);
      world.log("holding", { agent: id, holding });
    }
  };
  return {
    packages, note,
    /** Whether the agent runs in this world. */
    has: (id: string): boolean => world.state.has(id),
    /** What the agent holds now. */
    now,
    /** Applies an operator edit to the running world and records it with the holding it leaves. */
    edit(id: string, edit: LiveEdit): Holding {
      note();
      const next = applyLiveEdit(now(id), edit, packages);
      const agent = world.of(id);
      agent.items = next.items;
      if (clothing && next.clothes) agent.clothes = next.clothes;
      const holding = now(id);
      last.set(id, JSON.stringify(holding));
      const { kind, ...fields } = editEntry(id, edit, holding);
      world.log(kind, fields);
      return holding;
    },
    /** The changes of clothes the record gained since the last call, each at its own tick; none without Clothing. */
    worn(): WornChange[] {
      if (!clothing) return [];
      const fresh = world.record.slice(read);
      read = world.record.length;
      return wornChanges(wearing, fresh);
    },
    /** What the agent held at `tick`, from the record alone. */
    at: (id: string, tick: number): Holding | undefined => holdingAt(opening.get(id), world.record, id, tick),
  };
}

export type Holdings = ReturnType<typeof trackHoldings>;
