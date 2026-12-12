// A recording pass over the live session: the playback lines the timeline replays, and the Simfile run record the
// same run writes with `simfile run --local`, beside the inputs that command needs to write it again.
import type { LiveStep, RecordFile, SessionInput } from "./live-types.ts";

const CHUNK = 65536;

/** The run record under `world/`, and under `world-input/` the Simfile, its files and the acts it was given. */
export function runRecordBundle(input: SessionInput, record: readonly RecordFile[], acts: readonly unknown[]): RecordFile[] {
  if (!record.length) return [];
  const inputs = Object.entries(input.worldFiles ?? {}).map(([reference, text]) => ({ path: "world-input/" + reference.replace(/^\.\//, ""), chunks: [text] }));
  return [
    ...record.map((file) => ({ path: "world/" + file.path, chunks: file.chunks })),
    { path: "world-input/Simfile", chunks: [input.world] },
    ...inputs,
    { path: "world-input/acts.json", chunks: [JSON.stringify(acts, null, 2) + "\n"] },
  ];
}

/** Steps every tick, streaming playback lines in chunks, then sends the run record files (none for an edited run). */
export function recordRun<S extends { actions: unknown[] }>(
  input: SessionInput,
  take: { step(): S; runRecord(): RecordFile[] },
  line: (step: S) => string,
  post: (message: object) => void,
  edited: boolean,
): void {
  const acts: unknown[] = [];
  let chunk = "";
  for (let tick = 0; tick < input.settings.ticks; tick++) {
    const step = take.step();
    acts.push(...step.actions);
    chunk += line(step);
    if (chunk.length >= CHUNK) { post({ type: "chunk", chunk }); chunk = ""; }
  }
  if (chunk) post({ type: "chunk", chunk });
  post({ type: "complete", files: edited ? [] : runRecordBundle(input, take.runRecord(), acts) });
}

export function recordedTick({ frame, sample, events, actions, messages, actResults }: LiveStep): string {
  // A recording keeps where each vehicle is, not how it moved there.
  const vehicles = frame.vehicles?.map((car) => {
    const vehicle = { ...car };
    for (const key of ["at", "trail", "motion", "arrivalMotion"] as const) delete vehicle[key];
    return vehicle;
  });
  return JSON.stringify({ sample, events, actions, messages, actResults, ...(vehicles?.length && { vehicles }) }) + "\n";
}
