// The saved worlds' links, kept in this browser beside the workspace and never in a design: which world sends its
// weather to which, how often, and which senders each receiver allows. A receiving world's session takes its link
// in before it starts (`withIncomingLink`); every other world compiles exactly as without links.
import * as React from "react";
import type { Society } from "@noopolis/model";
import {
  compileSession, deliverySteps, engineModule, incomingLink, linkedInputSteps, linkProblem, loadEngine, sessionKey,
  type LinkDelivery, type LinkEvery, type PreparedInput, type WeatherEngine, type WorldLink, type WorldLinks,
} from "../../simulation/live/index.ts";
import { linkWorlds } from "./link-worlds.ts";
import { runInSlices } from "./slices.ts";

const KEY = "noopolis.world-links.v1";
const CHANGED = "noopolis:world-links";
/** Window event that opens the Linked simulations sheet. */
export const OPEN_LINKS_EVENT = "noopolis:open-links";
const EMPTY: WorldLinks = { links: [], accepts: {} };
const EVERY: readonly LinkEvery[] = [15, 60, 360];


const isLink = (value: unknown): value is WorldLink => {
  const link = value as Partial<WorldLink> | null;
  return !!link && typeof link.id === "string" && /^[a-z0-9]+$/.test(link.id) && typeof link.source === "string" && typeof link.target === "string"
    && link.carries === "weather" && EVERY.includes(link.every as LinkEvery) && (link.state === "active" || link.state === "paused");
};

let cache: { text: string | null; value: WorldLinks } = { text: null, value: EMPTY };
/** The links as saved; anything unreadable reads as no links. */
export function readLinks(): WorldLinks {
  let text: string | null = null;
  try { text = localStorage.getItem(KEY); } catch { return EMPTY; }
  if (text === cache.text) return cache.value;
  let value = EMPTY;
  try {
    const parsed = JSON.parse(text ?? "null") as Partial<WorldLinks> | null;
    const accepts = Object.fromEntries(Object.entries(parsed?.accepts ?? {}).filter(([, list]) => Array.isArray(list))
      .map(([target, list]) => [target, list.filter((source): source is string => typeof source === "string")]));
    value = { links: (parsed?.links ?? []).filter(isLink), accepts };
  } catch { value = EMPTY; }
  cache = { text, value };
  return value;
}

function write(next: WorldLinks): void {
  localStorage.setItem(KEY, JSON.stringify(next));
  window.dispatchEvent(new Event(CHANGED));
}

/** Links `source` to send its weather to `target`, which allows it; or why it cannot. */
export function connectWeather(source: string, target: string, every: LinkEvery): WorldLink | string {
  const state = readLinks();
  const link: WorldLink = { id: "w" + Math.random().toString(36).slice(2, 8), source, target, carries: "weather", every, state: "active" };
  const problem = linkProblem(state.links, link);
  if (problem) return problem;
  const allowed = state.accepts[target] ?? [];
  write({ links: [...state.links, link], accepts: { ...state.accepts, [target]: allowed.includes(source) ? allowed : [...allowed, source] } });
  return link;
}

export function setLinkState(id: string, state: WorldLink["state"]): void {
  const links = readLinks();
  write({ ...links, links: links.links.map((link) => link.id === id ? { ...link, state } : link) });
}

/** Removes the link and the receiver's permission for its sender. */
export function disconnectLink(id: string): void {
  const links = readLinks(), gone = links.links.find((link) => link.id === id);
  if (!gone) return;
  const allowed = (links.accepts[gone.target] ?? []).filter((source) => source !== gone.source);
  const accepts = { ...links.accepts, [gone.target]: allowed };
  if (!allowed.length) delete accepts[gone.target];
  write({ links: links.links.filter((link) => link.id !== id), accepts });
}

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

/** `prepared` (the session of `project`) with the weather of the world it receives from, when it has an active,
 *  allowed link to a saved world; else `prepared` as it is. */
export async function withIncomingLink(project: Society, prepared: PreparedInput, open: () => boolean): Promise<PreparedInput> {
  const link = incomingLink(readLinks(), project.id), target = prepared.input;
  const source = link && linkWorlds().find((world) => world.id === link.source);
  if (!link || !target || !source) return prepared;
  const sender = (await compileSession(source)).input;
  if (!sender || !open()) return prepared;
  const input = await runInSlices(linkedInputSteps(await (engine ??= weatherEngine()), link, target, sender), open);
  return input ? { ...prepared, input, key: sessionKey(input) } : prepared;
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
