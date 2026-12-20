// The saved worlds' links, kept in this browser beside the workspace and never in a design: which world sends its
// weather to which, how often, and which senders each receiver allows. A receiving world's session takes its link
// in before it starts (`withIncomingLink`); every other world compiles exactly as without links.
import * as React from "react";
import type { Society } from "@noopolis/model";
import {
  allowLink, compileSession, declineLink, deliverySteps, engineModule, incomingLink, linkPlan, loadEngine, parseLinks, revokeLink, sessionKey,
  spannedInputSteps, withLink, withLinkState, type LinkDelivery, type LinkEvery, type LinkReceipt, type LinkSpan, type SessionInput, type PreparedInput, type WeatherEngine, type WorldLink, type WorldLinks,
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

// Each receiving world's minutes a tick and clock start, from the session that took its link in, so its receipts read
// off its own clock.
const receiverClock = new Map<string, { pace: number; start: number }>();

/** `prepared` (the session of `project`) with each span its run takes a saved world's weather in; else `prepared`
 *  as it is. A link that starts or stops on a session that already `played` pauses it and starts or ends its span at
 *  the tick it shows, so the weather it played stays as played and changes only with a receipt or a recorded hand
 *  back. The spans are saved, so a reload opens the same run and records nothing twice. */
export async function withIncomingLink(project: Society, prepared: PreparedInput, open: () => boolean, played = false): Promise<PreparedInput> {
  const target = prepared.input;
  if (!target) return prepared;
  const plan = linkPlan(readLinks(), project.id, played), pace = target.minutesPerTick ?? 1 / 60, moves = plan.changes && played;
  if (moves) window.dispatchEvent(new CustomEvent("noopolis:live-playback", { detail: { action: "pause-for-edit" } }));
  const known = plan.spans(0), sources: Record<string, SessionInput> = {};
  for (const id of new Set(known.map((span) => span.source))) {
    const world = linkWorlds().find((each) => each.id === id), input = world && (await compileSession(world)).input;
    if (input) sources[id] = input;
  }
  if (!open()) return prepared;
  let spans = known;
  // Read as late as the input allows, once the clock it paused has stopped.
  const minute = (): number => moves ? getSessionStats(project).tick * pace : 0;
  const input = known.length ? await runInSlices(spannedInputSteps(await (engine ??= weatherEngine()), target, (at) => (spans = plan.spans(at)), sources, minute), open) : target;
  if (!input || !open()) return prepared;
  receiverClock.set(project.id, { pace, start: target.settings.startMinute ?? 0 });
  if (plan.changes) {
    const kept = spans;
    edit((links) => {
      const runs = { ...links.runs, [project.id]: kept };
      if (!kept.length) delete runs[project.id];
      return { ...links, runs };
    });
  }
  return input === target ? prepared : { ...prepared, input, key: sessionKey(input) };
}

/** The receipt a receiver plays last in its open span by its clock's elapsed `minute`, on its clock from `start`. */
export function lastReceipt(span: LinkSpan, deliveries: readonly LinkDelivery[], minute: number, start: number): LinkReceipt | undefined {
  const last = deliveries.filter((delivery) => delivery.minute <= minute + 1e-6 && (span.from === undefined || delivery.minute > span.from)).at(-1);
  return last && { rule: `link_${span.link}_t${last.sourceTick}`, sourceTick: last.sourceTick, minute: last.minute, appliedAt: start + last.minute };
}

/** Keeps `project`'s last receipt in the saved links while it receives, so its sender's sheet tells what it got. */
export function usePublishReceipts(project: Society): void {
  const state = useWorldLinks(), link = incomingLink(state, project.id), source = link && linkWorlds().find((world) => world.id === link.source);
  const span = link && state.runs[project.id]?.find((each) => each.link === link.id && each.until === undefined);
  React.useEffect(() => {
    if (!link || !source || !span) return;
    let open = true, deliveries: readonly LinkDelivery[] | null = null;
    const publish = (): void => {
      const clock = receiverClock.get(project.id), stats = getSessionStats(project);
      if (!open || !deliveries || !clock || stats.projectId !== project.id) return;
      const receipt = lastReceipt(span, deliveries, stats.tick * clock.pace, clock.start), saved = readLinks().received[link.id];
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
  }, [link?.id, span?.from, link?.every, source, project]);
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
