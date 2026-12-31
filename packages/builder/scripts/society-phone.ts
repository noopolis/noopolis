// A successful send puts text in the pair's mailbox. A device can buzz before the words are seen.
import type { createTasks } from "./society-tasks.ts";
import { phoneRoom, requiresBothHands } from "@noopolis/model";
import { hash } from "./society-bodies.ts";
import type { MoltnetTransport } from "./society-payload.ts";
import { holdPhone } from "./society-offers.ts";
import type { World, WorldEntry } from "./society-world.ts";

type Transport = Pick<MoltnetTransport, "roomMessages">;
export type TextObserver = (from: string, to: string, text: string) => void;
export const hasPhone = (world: World, id: string) =>
  world.of(id).items.some(item => item.count > 0 && /\b(?:cell|smart|i)?phone\b/i.test(item.label));

export const TEXT_ONLY = " (text only, no attachments)";
const sending = new WeakMap<World, Map<string, number>>();

/** A concurrent recipient must not read a transport write before its simulation event exists. */
export async function sendText(world: World, from: string, to: string, text: string, send: () => Promise<unknown>, draftId?: string) {
  const pending = sending.get(world) ?? new Map<string, number>();
  sending.set(world, pending);
  const key = phoneRoom(from, to);
  pending.set(key, (pending.get(key) ?? 0) + 1);
  try {
    await send();
    if (!draftId) holdPhone(world, from);
    world.log("phone", { agent: from, to, text, messageId: draftId ?? "sms-" + world.record.length, ...(draftId && { composed: true }) });
  } finally {
    const count = pending.get(key) ?? 0;
    if (count > 1) pending.set(key, count - 1);
    else pending.delete(key);
  }
}

interface ReadOptions {
  room?: (a: string, b: string) => string;
  onNew?: TextObserver | undefined;
  history?: number;
  readId?: string;
  via: "prompt" | "read";
  stage?: (present: () => void) => void;
}

export async function receiveTexts(world: World, transport: Transport, id: string, options: ReadOptions) {
  const lines: string[] = [];
  if (!hasPhone(world, id) || world.sleeping(id)) return lines;
  const blocked = (from: string) => {
    const tick = world.currentTick();
    if (sending.get(world)?.has(phoneRoom(from, id))) return true;
    if (tick === undefined) return false;
    for (let i = world.record.length - 1; i >= 0; i--) {
      const e = world.record[i];
      if (!e || e.tick !== tick || e.kind === "session") break;
      if (e.kind === "phone" && e.agent === from && e.to === id) return true;
    }
    return false;
  };
  for (const from of world.state.keys()) {
    if (from === id || blocked(from)) continue;
    const room = (options.room ?? phoneRoom)(id, from);
    const page = await transport.roomMessages(room, { limit: 200 }, { token: id + "-token" });
    if (blocked(from) || !hasPhone(world, id) || world.sleeping(id)) continue;
    // Each room was fetched across a separate asynchronous boundary.
    let pending: WorldEntry[] | undefined;
    const receipts: { index: number; show: () => void }[] = [];
    const cursor = world.cursor(id, room), through = page.messages.length;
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
        pending = world.record.filter(e => e.kind === "phone" && e.agent === from && e.to === id && e.messageId && !shown.has(e.messageId));
      }
      const match = pending.findIndex(e => e.text === text);
      const messageId = match >= 0 ? pending.splice(match, 1)[0]?.messageId : undefined;
      receipts.push({ index, show() {
        world.log("phone-presented", { agent: id, presentedSec: world.seconds(), from, sender: options.via === "read" ? name : sender,
          via: options.via, text, ...(options.readId && { readId: options.readId }), ...(messageId ? { messageId } : {}) });
        options.onNew?.(from, id, text);
      } });
    }
    if (through <= cursor) continue;
    const present = () => {
      const read = world.cursor(id, room);
      if (read >= through) return;
      world.setCursor(id, room, through);
      for (const receipt of receipts) if (receipt.index >= read) receipt.show();
    };
    if (options.stage) options.stage(present);
    else present();
  }
  return lines;
}

// Only the physical activity is public. A draft does not expose a
// recipient or the words being composed to the view.
export interface TypingEvent { kind: "typing"; agent: string; active: boolean }
type Dispatch = (id: string) => Promise<void>;
export type ComposeText = (from: string, to: string, text: string, send: Dispatch) => string;
type Draft = { from: string; to: string; due: number; at: number; id: string; send: Dispatch; sending: boolean; deferred: boolean };

/** A choice to text starts typing. The transport, notification, transcript and
 * recipient's memory cannot see the words before the sender finishes. This
 * uses simulation time and never locks the mind or stalls the engine. */
export function textComposer(world: World, seed: string, track: (p: Promise<void>) => Promise<void>, failed: (e: unknown) => void,
  tasks: Pick<ReturnType<typeof createTasks>, "interrupt" | "occupied">, pose?: (event: TypingEvent) => void) {
  const drafts = new Map<string, Draft>();
  const status = (from: string) => {
    const d = drafts.get(from);
    if (!d) return "";
    const name = world.nameOf(d.to);
    return d.sending ? "Your text to " + name + " is going out. Delivery is unconfirmed."
      : "You are typing a text to " + name + " (" + Math.max(0, Math.ceil(d.due - world.seconds())) + "s left). This text has not been sent yet.";
  };
  function occupied(agent: string, place: string, prop: string, action: string) {
    const draft = drafts.get(agent);
    if (draft && !draft.sending && world.seconds() < draft.due && requiresBothHands(prop, action)) {
      draft.deferred = true;
      return "You are already typing a text. You can use both hands in " + Math.ceil(draft.due - world.seconds()) + "s.";
    }
    return tasks.occupied(agent, place, prop, action);
  }
  const start: ComposeText = (from, to, text, send) => {
    if (drafts.has(from)) return status(from) + " Finish that one first.";
    // Five characters per word. The 24–48 wpm range and stable differences
    // between senders are modeling assumptions. See interaction-validation.md.
    const typingWpm = 24 + hash(seed + "/mobile/" + from) % 25;
    const characters = [...text].length, durationSec = Math.ceil(characters * 12 / typingWpm);
    holdPhone(world, from);
    const id = "sms-" + world.record.length, at = world.seconds();
    const task = world.activeTasks.get(from);
    const deferred = !!task && requiresBothHands(task.prop, task.action);
    if (deferred) tasks.interrupt(from, "typing a text");
    drafts.set(from, { deferred, from, to, send, id, at, due: at + durationSec, sending: false });
    pose?.({ kind: "typing", agent: from, active: true });
    world.log("phone-draft", { agent: from, to, messageId: id, characters, typingWpm, durationSec });
    const pause = task && deferred ? "You stop what you were doing at the " + task.prop + ". " : "";
    return pause + "You start typing to " + world.nameOf(to) + ". It has not been sent yet. It will send in " + durationSec + "s if you stay awake and keep your phone" + TEXT_ONLY + ".";
  };
  function cancel(d: Draft, reason: string) {
    drafts.delete(d.from);
    if (!d.sending) pose?.({ kind: "typing", agent: d.from, active: false });
    world.log("phone-cancel", { agent: d.from, to: d.to, messageId: d.id, reason });
    if (!world.sleeping(d.from)) world.notify(d.from, "Your text to " + world.nameOf(d.to) + " was not sent.");
  }
  async function finish(d: Draft) {
    d.sending = true;
    pose?.({ kind: "typing", agent: d.from, active: false });
    if (d.deferred) world.notify(d.from, "Finished typing.");
    try {
      await d.send(d.id);
    } catch (error) {
      // A notification hook can fail after the transport has committed the send.
      if (!world.record.some(e => e.kind === "phone" && e.messageId === d.id)) cancel(d, "send failed");
      failed(error);
    } finally {
      drafts.delete(d.from);
    }
  }
  let last = world.seconds();
  function advance() {
    const now = world.seconds();
    for (const d of drafts.values()) {
      if (d.sending) continue;
      if (now < last || now < d.at) cancel(d, "clock rewound");
      else if (world.sleeping(d.from) || !hasPhone(world, d.from)) cancel(d, "typing interrupted");
      else if (now >= d.due) void track(finish(d));
    }
    last = now;
  }
  return { start, advance, status, occupied };
}
