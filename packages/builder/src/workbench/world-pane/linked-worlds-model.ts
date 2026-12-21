// The Linked worlds panel as data (Design-Board v33 bridge), from this world's real link: who sends, who receives,
// the state and what each side may read and write. Nothing is shown as linked that the saved links do not hold.
import { linkAllowed, type WorldLink, type WorldLinks } from "../../simulation/live/index.ts";
import { EVERY_SHORT } from "./link-sheet-model.ts";

/** Window event that opens the Linked worlds panel, sent by the Systems overview's Linked simulations row. */
export const OPEN_BRIDGE_EVENT = "noopolis:open-bridge";

export interface BridgeSide { id: string | null; role: "Sender" | "Receiver"; name: string; detail: string; here: boolean }
export interface BridgeView {
  link: WorldLink | null;
  status: "Not linked" | "Active" | "Paused" | "Receiving" | "Waiting" | "Request";
  subtitle: string;
  sender: BridgeSide;
  receiver: BridgeSide;
  read: string;
  write: string;
}

/** The panel for world `here`, named by `name`, among the saved `links`. */
export function bridgeView(here: { id: string; name: string }, links: WorldLinks, name: (id: string) => string): BridgeView {
  const link = links.links.find((candidate) => candidate.source === here.id || candidate.target === here.id) ?? null;
  if (!link) {
    return {
      link, status: "Not linked", subtitle: "Shared weather · Set up a one-way link",
      sender: { id: here.id, role: "Sender", name: here.name, detail: "Not sending yet · Set up shared weather", here: true },
      receiver: { id: null, role: "Receiver", name: "None yet", detail: "Choose a saved city world", here: false },
      read: "None", write: "None",
    };
  }
  // Weather crosses only on a link its receiver itself allowed and its sender has not paused.
  const sending = link.source === here.id, paused = link.state === "paused", allowed = linkAllowed(links, link), crosses = allowed && !paused;
  return {
    link,
    status: paused ? "Paused" : !allowed ? (sending ? "Waiting" : "Request") : sending ? "Active" : "Receiving",
    subtitle: `Shared weather · Every ${EVERY_SHORT[link.every]} · One way`,
    sender: { id: link.source, role: "Sender", name: name(link.source), detail: paused ? "Paused · Sends nothing" : `Reads its own weather · Sends every ${EVERY_SHORT[link.every]}`, here: sending },
    receiver: { id: link.target, role: "Receiver", name: name(link.target), detail: allowed ? "Own clock, agents and memories" : "Not accepted yet · Keeps its own weather", here: !sending },
    read: crosses ? "Sender weather only" : "None",
    write: crosses ? "Weather values only" : "None",
  };
}
