import { qualityChoice } from "../../core/index.ts";
import { automaticPhone } from "./quality.ts";

export const treeAtlasUrl = (): string => new URL("./trees/crowns.ktx2", import.meta.url).href;
export const foliageAtlasUrl = (): string => new URL("./trees/grown/foliage.ktx2", import.meta.url).href;

export function preferredTreeUrl(url: string): string {
  const small = url.endsWith(".ktx2") && import.meta.env?.PROD && automaticPhone() &&
    globalThis.navigator.maxTouchPoints > 0 && qualityChoice() === "auto";
  return small ? url.replace(/\.ktx2$/, ".small.ktx2") : url;
}

// The decoder transfers each buffer to its worker, so only one renderer takes it.
const warming = new Map<string, Promise<ArrayBuffer | undefined>>();

function warm(url: string, signal: AbortSignal): void {
  if (warming.has(url)) return;
  const buffer = fetch(url, { signal, priority: "low" }).then((response) =>
    response.ok ? response.arrayBuffer() : undefined).catch(() => undefined);
  warming.set(url, buffer);
  signal.addEventListener("abort", () => { if (warming.get(url) === buffer) warming.delete(url); }, { once: true });
}

export function warmTreeAtlasInput(signal: AbortSignal, foliage: boolean): boolean {
  const crowns = preferredTreeUrl(treeAtlasUrl());
  if (!import.meta.env?.PROD || !/^https?:/.test(crowns) || signal.aborted) return false;
  warm(crowns, signal);
  if (foliage) warm(preferredTreeUrl(foliageAtlasUrl()), signal);
  return true;
}

export function takeTreeAtlasInput(url: string): Promise<ArrayBuffer | undefined> | undefined {
  const buffer = warming.get(url);
  warming.delete(url);
  return buffer;
}
