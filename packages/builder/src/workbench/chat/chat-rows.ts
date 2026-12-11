// The chat window's list: a place's messages in the order its rooms took them, newest last, with a room's name heading
// each run of messages from it, so talk in several rooms reads grouped without losing its order.
import type { ChatMessage } from "@noopolis/model";

export type ChatRow =
  | { kind: "room"; key: string; room: string }
  | { kind: "message"; key: string; message: ChatMessage };

// The newest messages the window lists; older ones stay in the run's record.
export const SHOWN = 300;

/** The rows for `messages` (oldest first), limited to `room` when one is chosen: a heading wherever the room changes,
 * then the messages in the order they came. */
export function chatRows(messages: readonly ChatMessage[], room?: string, limit = SHOWN): ChatRow[] {
  const rows: ChatRow[] = [];
  let last = "";
  for (const message of (room ? messages.filter((m) => m.room === room) : messages).slice(-limit)) {
    if (message.room !== last) rows.push({ kind: "room", key: "room-" + message.id, room: message.room });
    last = message.room;
    rows.push({ kind: "message", key: "message-" + message.id, message });
  }
  return rows;
}
