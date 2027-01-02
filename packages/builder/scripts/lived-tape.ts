// The minds' side of a reopened run. The world comes back from its recorded acts; the people come back by living the
// recorded steps again, each from what that person saw. What they do meanwhile is only compared with what they did then:
// it never reaches the world a second time.
import { sha256Hex, type LiveEdit } from "@noopolis/model";
import { readHoldings, saveHoldings, type LivedStore, type SavedHoldings } from "../src/simulation/live/index.ts";
import { PERSONAL_CHOICE_VERSION } from "./personal-choice.ts";
import { holdMemory } from "./society-memory.ts";
import type { WorldObservation } from "./society-observation.ts";
import { seenReader, seenWriter, type SeenDelta } from "./seen-delta.ts";

export interface PersonEdit { agent: string; edit: LiveEdit }
export interface LivedRow { seen: SeenDelta; did: string; edits?: PersonEdit[] }
/** Who lived it, by which rules, and what they owned and knew at the start. */
export interface LivedHead { stamp: string; seeds?: Record<string, string> | undefined; money?: SavedHoldings | undefined }
/** One relived step, as the page needs it to show that moment again. */
export interface PastStep { tick: number; simTimeSec?: number | undefined; events: object[] }

type Live = (seen: WorldObservation) => Promise<void>;
export interface LivedRun {
  /** Everything the people post goes through here. */
  post(event: object): void;
  /** Lives the recorded steps again and returns the last, -1 without any; the step shown now is left to the live run. */
  relive(live: Live, edit: (change: PersonEdit) => void): Promise<number>;
  /** The step the run stopped on, as it was seen then. */
  shown(): WorldObservation | undefined;
  lived(seen: WorldObservation): Promise<void>;
  edited(change: PersonEdit): void;
}

const PAST = new Set(["spot", "home-action", "gesture", "dish", "things", "sleep", "cognition", "worn"]), BATCH = 400;
const kindOf = (event: object): string => String(Reflect.get(event, "kind"));

/** The people a run is for and the rules they follow; any change in either starts them afresh. */
export const livedStamp = (request: object): string => sha256Hex(JSON.stringify([PERSONAL_CHOICE_VERSION, Object.fromEntries(
  Object.entries(request).filter(([key, value]) => !["type", "paused", "resumeAt", "seeds", "beatMs", "gate", "morning"].includes(key) && value !== undefined))]));

interface Opening { project: string; stamp: string; seeds?: Record<string, string> | undefined; resumeAt?: number | undefined; post: (event: object) => void; store: LivedStore<LivedHead, LivedRow> }

/** Opens the tape before the people start. Returns the starting memories to use, whether the same run goes on, and whether an earlier day is lost. */
export async function openLived({ project, stamp, seeds, resumeAt, post, store }: Opening): Promise<{ run: LivedRun; seeds: typeof seeds; again: boolean; lost: boolean }> {
  const head = resumeAt === undefined ? undefined : await store.head().catch(() => undefined);
  const again = head?.stamp === stamp;
  const now = await readHoldings(project).catch(() => undefined);
  // The same run from its own opening: the money moves again with the people, under the run's own id.
  if (again) await saveHoldings(project, { agents: new Map(), tills: new Map(), ...head.money, ...(now?.run && { run: now.run }) }).catch(() => {});
  else await store.begin({ stamp, seeds, money: now }).catch(() => {});

  let did: string[] = [], events: object[] | undefined, stopped: WorldObservation | undefined;
  let last: { tick: number; row: LivedRow } | undefined, write = seenWriter();
  const mark = (): string => { const text = did.join("\n"); did = []; return text && sha256Hex(text); };
  const run: LivedRun = {
    post(event) {
      const kind = kindOf(event);
      if (kind !== "state" && kind !== "typing") did.push(JSON.stringify(event));
      if (!events) post(event);
      else if (PAST.has(kind)) events.push(event);
    },
    async relive(live, edit) {
      if (!again || resumeAt === undefined) return -1;
      const read = seenReader();
      let tick = -1, differs: number | undefined, steps: PastStep[] = [];
      const show = (last = false): void => { post({ kind: "past", steps, last }); steps = []; };
      holdMemory(true);
      events = [];
      try {
        for await (const [at, row] of store.rows(resumeAt + 1)) {
          const seen = read(row.seen);
          if (at === resumeAt) { stopped = seen; break; }
          await live(seen);
          if (mark() !== row.did) differs ??= at;
          for (const change of row.edits ?? []) edit(change);
          if (events.length) steps.push({ tick: at, simTimeSec: seen.simTimeSec, events });
          events = [];
          tick = at;
          if (steps.length >= BATCH) show();
        }
      } finally { events = undefined; holdMemory(false); }
      show(true);
      // The live run writes its own next steps: a row it had got ahead of the saved moment must not stay behind a jump.
      await store.cut(resumeAt).catch(() => {});
      if (differs !== undefined) post({ kind: "state", phase: "running", note: "People remember step " + differs + " and later in another way than it was recorded." });
      return tick;
    },
    shown: () => stopped,
    async lived(seen) {
      const row: LivedRow = { seen: write(seen), did: mark() };
      last = { tick: seen.tick ?? 0, row };
      await store.put(last.tick, row).catch(() => { write = seenWriter(); });
    },
    edited(change) {
      if (!last) return;
      (last.row.edits ??= []).push(change);
      void store.put(last.tick, last.row).catch(() => {});
    },
  };
  return { run, seeds: again ? head.seeds : seeds, again, lost: resumeAt !== undefined && resumeAt > 0 && !again };
}
