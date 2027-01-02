import { qualityChoice } from "../../core/index.ts";
import { automaticPhone } from "./quality.ts";

export const treeAtlasUrl = (): string => new URL("./trees/crowns.ktx2", import.meta.url).href;

export function preferredTreeUrl(url: string): string {
  const small = url.endsWith(".ktx2") && import.meta.env?.PROD && automaticPhone() &&
    globalThis.navigator.maxTouchPoints > 0 && qualityChoice() === "auto";
  return small ? url.replace(/\.ktx2$/, ".small.ktx2") : url;
}

// The decoder transfers this buffer to its worker, so only one renderer takes it.
let warming: { url: string; buffer: Promise<ArrayBuffer | undefined> } | undefined;

export function warmTreeAtlasInput(signal: AbortSignal): boolean {
  const url = preferredTreeUrl(treeAtlasUrl());
  if (!import.meta.env?.PROD || !/^https?:/.test(url) || signal.aborted) return false;
  if (warming?.url === url) return true;
  const buffer = fetch(url, { signal, priority: "low" }).then((response) =>
    response.ok ? response.arrayBuffer() : undefined).catch(() => undefined);
  const request = warming = { url, buffer };
  signal.addEventListener("abort", () => { if (warming === request) warming = undefined; }, { once: true });
  return true;
}

export function takeTreeAtlasInput(url: string): Promise<ArrayBuffer | undefined> | undefined {
  if (warming?.url !== url) return undefined;
  const { buffer } = warming;
  warming = undefined;
  return buffer;
}
