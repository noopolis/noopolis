// What an agent holds while a run plays, as the Live tab shows and edits it (docs/clothing.md, docs/banking.md): read
// from the mind worker now, or at the tick a timeline replay shows, read back from the world record. Edits go to the
// running world, which records each one as an operator edit.
import { readHoldings } from "../../simulation/live/index.ts";
import { tillOf, type Holding, type LiveEdit } from "@noopolis/model";
import { askMind, mindRunning } from "./society-minds.ts";

export interface LiveHolding { holding: Holding; tick: number }

const isLiveHolding = (value: unknown): value is LiveHolding =>
  !!value && typeof value === "object" && "holding" in value && "tick" in value && typeof value.tick === "number";

/** What an agent holds now, or at `tick`; null when no run is live or the agent is not in it. */
export async function readLiveHolding(projectId: string, agentId: string, tick?: number): Promise<LiveHolding | null> {
  if (tick !== undefined || !mindRunning(projectId)) {
    const changes = (await readHoldings(projectId))?.agents.get(agentId);
    const saved = changes?.findLast((change) => tick === undefined || change.tick <= tick);
    if (saved || !mindRunning(projectId)) return saved ?? null;
  }
  const value = await askMind(projectId, { op: "holding", agent: agentId, ...(tick !== undefined && { tick }) });
  if (isLiveHolding(value)) return value;
  return tick === undefined ? (await readHoldings(projectId))?.agents.get(agentId)?.at(-1) ?? null : null;
}

/** What a place's till holds in the running world; null when no run is live or the till has not opened. */
export async function readLiveTill(projectId: string, placeId: string): Promise<number | null> {
  if (!mindRunning(projectId)) return (await readHoldings(projectId))?.tills.get(tillOf(placeId))?.balance ?? null;
  const value = await askMind(projectId, { op: "till", place: placeId });
  return typeof value === "number" ? value : null;
}

/** Changes what a running agent holds; the world records it as an operator edit. */
export async function editLiveHolding(projectId: string, agentId: string, edit: LiveEdit): Promise<void> {
  if (!mindRunning(projectId)) throw Error("Press Play to edit the running world.");
  await askMind(projectId, { op: "edit", agent: agentId, edit });
}
