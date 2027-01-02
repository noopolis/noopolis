// The worker that lives the morning before a run's first step. It brings the street and the world's engine with it, so the
// minds' own worker stays small and the page stays free; the page ends it with its one answer (workbench/shared/morning-before.ts).
import { chooseCityData, provideStreetData } from "../src/worlds/contract/index.ts";
import type { MorningReply, MorningRequest } from "./lived-morning.ts";
import { loadMindModule } from "./mind-payload-browser.ts";
import { morningBefore } from "./society-mind.ts";
import { liveMorning } from "./society-morning-live.ts";
import { societyModule } from "./society-payload.ts";

interface MorningOrder { request: MorningRequest; detailed: boolean; map?: Parameters<typeof provideStreetData>[0] | undefined }

const post = (message: object): void => self.postMessage(message);
const answer = (reply: Omit<MorningReply, "type">): void => post({ type: "society-morning", ...reply } satisfies MorningReply);
self.onmessage = ({ data: { request, detailed, map } }: MessageEvent<MorningOrder>) => {
  if (map) provideStreetData(map);
  chooseCityData(detailed);
  void loadMindModule()
    .then(loaded => morningBefore(societyModule(loaded), { ...request, local: null, liveMorning,
      post: event => { if (event.kind === "state") post(event); } }))
    .then(morning => answer(morning ? { morning } : {}), (error: unknown) => answer({ error: error instanceof Error ? error.message : String(error) }));
};
