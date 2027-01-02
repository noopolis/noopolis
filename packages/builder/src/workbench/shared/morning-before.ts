// The page's part in the morning people live before a run's first step: it starts a worker for it when the minds' worker
// asks, passes its clock on as the run's own news, and ends it once it has answered or the run has stopped.
import type { Society } from "@noopolis/model";
import { detailedCityData, offlineStreetData } from "../../worlds/contract/index.ts";

// Both workers' own types are in scripts/lived-morning.ts; the page only passes their words on.
interface Request { morning: { project: Society } }
interface Reply { type: "society-morning"; error?: string }

const start = (): Worker => new Worker(new URL("../../../scripts/morning-session-worker.ts", import.meta.url), { type: "module", name: "Noopolis morning" });

export function serveMornings(minds: Worker, open: () => Worker = start): void {
  let living: Worker | undefined;
  const end = (): void => { living?.terminate(); living = undefined; };
  const answer = (reply: Reply): void => { end(); minds.postMessage(reply); };
  const failed = (error: unknown): void => answer({ type: "society-morning", error: error instanceof Error ? error.message : "The morning could not be lived." });
  minds.addEventListener("message", ({ data }: MessageEvent<{ kind?: string; request?: Request }>) => {
    if (data.kind !== "live-morning") return;
    end();
    const { request } = data;
    if (!request) return;
    try {
      const worker = living = open();
      worker.onerror = event => { event.preventDefault(); if (living === worker) failed(Error(event.message)); };
      worker.onmessage = ({ data: news }: MessageEvent<Reply | { kind: string }>) => {
        if (living !== worker) return;
        if ("kind" in news) minds.dispatchEvent(new MessageEvent("message", { data: news }));
        else answer(news);
      };
      worker.postMessage({ request, detailed: detailedCityData(), map: offlineStreetData(request.morning.project) ?? undefined });
    } catch (error) { failed(error); }
  });
}

/** The minds' worker of people who decide for themselves. It brings their code, which no other page loads. */
export function openOwnChoice(): Worker {
  const worker = new Worker(new URL("../../../scripts/own-choice-session-worker.ts", import.meta.url), { type: "module" });
  serveMornings(worker);
  return worker;
}
