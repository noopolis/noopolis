// Every message a society's run put in its Moltnet rooms, oldest first: lines said aloud (each place's room), posts on
// its networks and phone messages. The mind run reports each one as its room takes it; this keeps them per project,
// saves them with the run and reads them at the moment the timeline shows.
import { chatRoomKey, type ChatMessage } from "@noopolis/model";
import { putRunValue, savedRunValue } from "../../simulation/live/index.ts";
import { replayTick } from "./replay-tick.ts";

const KEPT = 2000, SAVE_MS = 1000;
const logs = new Map<string, ChatMessage[]>();
const listeners = new Set<(projectId: string) => void>();
const saving = new Map<string, ReturnType<typeof setTimeout>>();
let next = 1;

const save = (projectId: string): void => {
  if (saving.has(projectId)) return;
  saving.set(projectId, setTimeout(() => {
    saving.delete(projectId);
    void putRunValue("mindFeed", [projectId, "chat", "messages"], logs.get(projectId) ?? []).catch(() => {});
  }, SAVE_MS));
};
const changed = (projectId: string): void => { for (const listener of listeners) listener(projectId); };

/** Notes a message one of the run's rooms took. A message from an earlier tick than the last means the run went on
 * from that moment again: what the log held after it is dropped, as the timeline drops it. */
export function noteMessage(projectId: string, message: Omit<ChatMessage, "id">): void {
  const log = logs.get(projectId) ?? [];
  const kept = (log.at(-1)?.tick ?? -1) > message.tick ? log.filter((line) => line.tick <= message.tick) : log;
  const room = chatRoomKey(message.room);
  // A reopened run says the lines of its saved step once more.
  if (kept.some((line) => line.tick === message.tick && line.agent === message.agent && line.room === room && line.text === message.text)) return;
  kept.push({ ...message, id: next++, room });
  if (kept.length > KEPT) kept.splice(0, kept.length - KEPT);
  logs.set(projectId, kept);
  save(projectId);
  changed(projectId);
}

/** The messages as they stood at the moment the timeline shows: all of them live, up to its tick in a replay. */
export function chatMessages(projectId: string): readonly ChatMessage[] {
  const log = logs.get(projectId) ?? [];
  const tick = replayTick(projectId);
  return tick === undefined ? log : log.filter((line) => line.tick <= tick);
}

export async function restoreChat(projectId: string): Promise<void> {
  const saved = await savedRunValue<ChatMessage[]>("mindFeed", [projectId, "chat", "messages"]);
  if (!saved?.length || logs.get(projectId)?.length) return;
  for (const line of saved) next = Math.max(next, line.id + 1);
  logs.set(projectId, saved);
  changed(projectId);
}

export function onChat(listener: (projectId: string) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
