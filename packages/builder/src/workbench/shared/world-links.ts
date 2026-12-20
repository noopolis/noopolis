// The saved worlds' links, kept in this browser beside the workspace and never in a design: which world sends its
// weather to which, how often, and which senders each receiver allows. A receiving world's session takes its link
// in before it starts (`withIncomingLink`); every other world compiles exactly as without links.
import * as React from "react";
import type { Society } from "@noopolis/model";
import {
  allowLink, compileSession, declineLink, deliverySteps, engineModule, incomingLink, linkedInputSteps, loadEngine, parseLinks, revokeLink,
  sessionKey, withLink, withLinkState, type LinkDelivery, type LinkEvery, type LinkReceipt, type PreparedInput, type WeatherEngine, type WorldLink, type WorldLinks,
} from "../../simulation/live/index.ts";
import { linkWorlds } from "./link-worlds.ts";
import { getSessionStats, subscribeSessionStats } from "./live-session-stats.ts";
import { runInSlices } from "./slices.ts";

const KEY = "noopolis.world-links.v1";
const CHANGED = "noopolis:world-links";
/** Window event that opens the Linked simulations sheet. */
export const OPEN_LINKS_EVENT = "noopolis:open-links";
const EMPTY: WorldLinks = parseLinks(null);

let cache: { text: string | null; value: WorldLinks } = { text: null, value: EMPTY };
/** The links as saved. */
export function readLinks(): WorldLinks {
  let text: string | null = null;
  try { text = localStorage.getItem(KEY); } catch { return EMPTY; }
  if (text !== cache.text) cache = { text, value: parseLinks(text) };
  return cache.value;
}

function write(next: WorldLinks): void {
  localStorage.setItem(KEY, JSON.stringify(next));
  window.dispatchEvent(new Event(CHANGED));
}
const edit = (change: (state: WorldLinks) => WorldLinks): void => write(change(readLinks()));

/** Asks `target` to take `source`'s weather; nothing crosses until `target` allows it. Or why it cannot. */
export function connectWeather(source: string, target: string, every: LinkEvery): WorldLink | string {
  const link: WorldLink = { id: "w" + Math.random().toString(36).slice(2, 8), source, target, carries: "weather", every, state: "active" };
  const next = withLink(readLinks(), link);
  if (typeof next === "string") return next;
  write(next);
  return link;
}
/** The sender pauses or resumes its link. */
export const setLinkState = (id: string, state: WorldLink["state"]): void => edit((links) => withLinkState(links, id, state));
/** The receiver allows its link: weather crosses from its next update. */
export const acceptLink = (id: string): void => edit((links) => allowLink(links, id));
/** The receiver stops taking its link's weather; the request stays. */
export const stopReceiving = (id: string): void => edit((links) => revokeLink(links, id));
/** Removes the link and the receiver's permission for its sender, from either side. */
export const disconnectLink = (id: string): void => edit((links) => declineLink(links, id));

function subscribe(listener: () => void): () => void {
  window.addEventListener(CHANGED, listener);
  window.addEventListener("storage", listener);
  return () => { window.removeEventListener(CHANGED, listener); window.removeEventListener("storage", listener); };
}
export const useWorldLinks = (): WorldLinks => React.useSyncExternalStore(subscribe, readLinks, () => EMPTY);

/** What a world's session takes from its link, as a string that changes only when that does. */
export function useIncomingLink(target: string): string {
  const state = useWorldLinks();
  const link = incomingLink(state, target);
  return link ? [link.id, link.source, link.every].join(":") : "";
}

// The engine on this page, for the sender's weather; the session engines keep to their workers.
let engine: Promise<WeatherEngine> | undefined;
async function weatherEngine(): Promise<WeatherEngine> {
  await loadEngine();
  const url = URL.createObjectURL(new Blob([engineModule()], { type: "text/javascript" }));
  const loaded: WeatherEngine = await import(/* @vite-ignore */ url);
  return loaded;
}

// Each receiving world's minutes a tick, from the session that took its link in, so its receipts read off its clock.
const receiverPace = new Map<string, number>();

/** `prepared` (the session of `project`) with the weather of the world it receives from, when it has an active,
 *  allowed link to a saved world; else `prepared` as it is. A link that starts on a session that already `played`
 *  pauses it and starts after the tick it shows, so the weather it played stays as played and changes only with the
 *  next receipt; the link keeps that minute, so a reload opens the same run. */
export async function withIncomingLink(project: Society, prepared: PreparedInput, open: () => boolean, played = false): Promise<PreparedInput> {
  const link = incomingLink(readLinks(), project.id), target = prepared.input;
  const source = link && linkWorlds().find((world) => world.id === link.source);
  if (!link || !target || !source) return prepared;
  const starting = played && link.from === undefined, pace = target.minutesPerTick ?? 1 / 60;
  if (starting) window.dispatchEvent(new CustomEvent("noopolis:live-playback", { detail: { action: "pause-for-edit" } }));
  const sender = (await compileSession(source)).input;
  if (!sender || !open()) return prepared;
  let from = link.from;
  // Read as late as the input allows, once the clock it paused has stopped.
  const start = (): number | undefined => starting ? (from = getSessionStats(project).tick * pace) : from;
  const input = await runInSlices(linkedInputSteps(await (engine ??= weatherEngine()), link, target, sender, start), open);
  if (!input || !open()) return prepared;
  receiverPace.set(project.id, pace);
  if (starting && from !== undefined) {
    const at = from;
    edit((links) => ({ ...links, links: links.links.map((each) => each.id === link.id ? { ...each, from: at } : each) }));
  }
  return { ...prepared, input, key: sessionKey(input) };
}

/** The receipt a receiver plays last by its clock's `minute`: the last update after its link started. */
export function lastReceipt(link: WorldLink, deliveries: readonly LinkDelivery[], minute: number): LinkReceipt | undefined {
  const last = deliveries.filter((delivery) => delivery.minute <= minute + 1e-6 && (link.from === undefined || delivery.minute > link.from)).at(-1);
  return last && { rule: `link_${link.id}_t${last.sourceTick}`, sourceTick: last.sourceTick, minute: last.minute };
}

/** Keeps `project`'s last receipt in the saved links while it receives, so its sender's sheet tells what it got. */
export function usePublishReceipts(project: Society): void {
  const link = incomingLink(useWorldLinks(), project.id), source = link && linkWorlds().find((world) => world.id === link.source);
  React.useEffect(() => {
    if (!link || !source) return;
    let open = true, deliveries: readonly LinkDelivery[] | null = null;
    const publish = (): void => {
      const pace = receiverPace.get(project.id), stats = getSessionStats(project);
      if (!open || !deliveries || pace === undefined || stats.projectId !== project.id) return;
      const receipt = lastReceipt(link, deliveries, stats.tick * pace), saved = readLinks().received[link.id];
      if (receipt?.rule === saved?.rule) return;
      edit((links) => {
        const received = { ...links.received };
        if (receipt) received[link.id] = receipt;
        else delete received[link.id];
        return { ...links, received };
      });
    };
    void linkSchedule(source, link.every).then((schedule) => { deliveries = schedule?.deliveries ?? null; publish(); }, () => {});
    const stop = subscribeSessionStats(publish);
    return () => { open = false; stop(); };
  }, [link?.id, link?.from, link?.every, source, project]);
}

/** What a sender sends at each update, and the clock minute its session starts on. */
export interface LinkSchedule { deliveries: LinkDelivery[]; start: number }
const schedules = new Map<string, Promise<LinkSchedule | null>>();
/** `source`'s deliveries at an update every `every` minutes: the very values a receiver gets, read in slices. */
export async function linkSchedule(source: Society, every: LinkEvery): Promise<LinkSchedule | null> {
  const prepared = await compileSession(source), input = prepared.input;
  if (!input) return null;
  const key = every + ":" + (prepared.key ?? source.id);
  let schedule = schedules.get(key);
  if (!schedule) {
    const draft: WorldLink = { id: "draft", source: source.id, target: "", carries: "weather", every, state: "active" };
    schedule = (engine ??= weatherEngine()).then((loaded) => runInSlices(deliverySteps(loaded, draft, input), () => true))
      .then((deliveries) => deliveries ? { deliveries, start: input.settings.startMinute ?? 0 } : null);
    schedules.set(key, schedule);
    for (const old of schedules.keys()) if (schedules.size > 6) schedules.delete(old);
  }
  return schedule;
}
