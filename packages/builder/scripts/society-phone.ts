// A successful send puts text in the pair's mailbox. A device can buzz before the words are seen.
import { phoneRoom } from "@noopolis/model";
import type { MoltnetTransport } from "./society-payload.ts";
import type { World, WorldEntry } from "./society-world.ts";

type Transport = Pick<MoltnetTransport, "roomMessages">;
export type TextObserver = (from: string, to: string, text: string) => void;
export const hasPhone = (world: World, id: string) =>
  world.of(id).items.some(item => item.count > 0 && /\b(?:cell|smart|i)?phone\b/i.test(item.label));

export const TEXT_ONLY = " (text only, no attachments)";
const sending = new WeakMap<World, Set<string>>();

/** A concurrent recipient must not read a transport write before its simulation event exists. */
export async function sendText(world: World, from: string, to: string, text: string, send: () => Promise<unknown>) {
  const pending = sending.get(world) ?? new Set<string>();
  sending.set(world, pending);
  const key = phoneRoom(from, to);
  pending.add(key);
  try {
    await send();
    world.log("phone", { agent: from, to, text, messageId: "sms-" + world.record.length });
  } finally {
    pending.delete(key);
  }
}

interface ReadOptions {
  room?: (a: string, b: string) => string;
  onNew?: TextObserver | undefined;
  history?: number;
  via: "prompt" | "read";
}

export async function receiveTexts(world: World, transport: Transport, id: string, options: ReadOptions) {
  const lines: string[] = [];
  if (!hasPhone(world, id) || world.sleeping(id)) return lines;
  const tick = world.currentTick();
  const blocked = (from: string) => {
    if (sending.get(world)?.has(phoneRoom(from, id))) return true;
    if (tick === undefined) return false;
    for (let i = world.record.length - 1; i >= 0; i--) {
      const e = world.record[i];
      if (!e || e.tick !== tick || e.kind === "session") break;
      if (e.kind === "phone" && e.agent === from && e.to === id) return true;
    }
    return false;
  };
  let pending: WorldEntry[] | undefined;
  for (const from of world.state.keys()) {
    if (from === id || blocked(from)) continue;
    const room = (options.room ?? phoneRoom)(id, from);
    const page = await transport.roomMessages(room, { limit: 200 }, { token: id + "-token" });
    if (blocked(from) || !hasPhone(world, id) || world.sleeping(id)) continue;
    const cursor = world.cursor(id, room);
    const start = Math.max(0, cursor - (options.history ?? 0));
    for (const [index, msg] of page.messages.entries()) {
      if (index < start || msg.from?.id !== from) continue;
      const text = msg.parts.map(p => p.text ?? "").join("").trim();
      if (!text) continue;
      const name = world.nameOf(from);
      const sender = name + " (@" + (world.handles.get(from) ?? from) + ")";
      const header = options.via === "read" ? name : "Text message from " + sender;
      lines.push(header + ": “" + text + "”" + TEXT_ONLY);
      if (index < cursor) continue;
      if (!pending) {
        const shown = new Set(world.record.filter(e => e.kind === "phone-presented" && e.agent === id).map(e => e.messageId));
        pending = world.record.filter(e => e.kind === "phone" && e.to === id && e.messageId && !shown.has(e.messageId));
      }
      const match = pending.findIndex(e => e.agent === from && e.text === text);
      const messageId = match >= 0 ? pending.splice(match, 1)[0]?.messageId : undefined;
      world.log("phone-presented", { agent: id, from, sender: options.via === "read" ? name : sender, via: options.via, text, ...(messageId ? { messageId } : {}) });
      options.onNew?.(from, id, text);
    }
    world.setCursor(id, room, page.messages.length);
  }
  return lines;
}
