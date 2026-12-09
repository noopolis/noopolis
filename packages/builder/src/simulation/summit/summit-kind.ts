// Whether a society carries the Évian replay, apart from the replay itself so the app shell can ask cheaply.
import type { NewsReplay, Society } from "@noopolis/model";
import { edition } from "./summit-archive.ts";

// A society that carries the Évian replay's archive, interests and forecasts.
export type SummitReplay = Society & { newsReplay: NewsReplay };
export function isSummitReplay(s: Society | null | undefined): s is SummitReplay {
  return s?.newsReplay?.edition === edition;
}
