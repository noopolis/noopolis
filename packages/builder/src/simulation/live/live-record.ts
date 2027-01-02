// A recording pass over the live session for download: the playback lines the timeline replays, and for each pass the
// Simfile run record the same world writes with `simfile run --local`, beside the inputs that command needs to write it
// again. The pass replays the body acts the live run applied at the ticks it applied them, so the record holds what
// happened, minds included. Everything is deflated into spools as it steps and zipped a file at a time, so memory
// holds the compressed run, never its text.
import type { RoadChange } from "@noopolis/model";
import { inputForPass, shiftStep } from "./live-passes.ts";
import { recordedTick } from "./live-recorded-tick.ts";
import { DeflateSpool, writeZip, type ZipEntry } from "./run-zip.ts";
import type { AppliedActs, BrowserWorld, LiveSession, RecordFileParts, RecordSink, RunFileText, SessionInput, SimfileEngine } from "./live-types.ts";

/** What the page asks the record worker for: the session as played so far, the acts minds applied and their files. */
export interface RecordRequest {
  input: SessionInput;
  roadChanges?: RoadChange[];
  acts?: readonly AppliedActs[];
  files?: RunFileText[];
}

export type OpenPass = (input: SessionInput, record: false | RecordSink, replay: readonly AppliedActs[]) => LiveSession;
export type Post = (message: object, transfer?: Transferable[]) => void;

export const RUN_PLAYBACK = "noopolis/session.jsonl";

/** Where pass `pass`'s record and its inputs go: `world/` and `world-input/` for the first, then numbered. */
export const passFolders = (pass: number): { record: string; inputs: string } =>
  pass === 0 ? { record: "world/", inputs: "world-input/" } : { record: "world-" + (pass + 1) + "/", inputs: "world-input-" + (pass + 1) + "/" };

/** A JSON array written an item at a time, as `JSON.stringify(items, null, 2)` writes the whole. */
export function jsonArraySpool(): { push(item: unknown): void; parts(): ZipEntry["parts"] } {
  const spool = new DeflateSpool();
  let count = 0;
  return {
    push(item) { spool.write((count++ ? ",\n" : "[\n") + JSON.stringify(item, null, 2).replace(/^/gm, "  ")); },
    parts: () => (count ? [spool, "\n]\n"] : ["[]\n"]),
  };
}

/** The pedestrian build returns text chunks at the end of a pass. Keep
 * those pieces separate. City runs can spool the record as they step. */
export function worldRecord(world: BrowserWorld, options: { sourcePath: string; engine?: SimfileEngine }): RecordFileParts[] {
  if (world.recordParts) return world.recordParts(options);
  if (world.record) return world.record(options).map(({ path, chunks }) => ({ path, parts: chunks }));
  throw Error("This engine does not provide a world record.");
}

/** The run record under `world/`, and under `world-input/` the Simfile, its files and the acts it was given. */
export function runRecordBundle<T extends RecordFileParts>(input: SessionInput, record: readonly T[], acts: T["parts"], pass = 0): { path: string; parts: T["parts"] }[] {
  if (!record.length) return [];
  const { record: folder, inputs } = passFolders(pass);
  const files = Object.entries(input.worldFiles ?? {}).map(([reference, text]) => ({ path: inputs + reference.replace(/^\.\//, ""), parts: [text] }));
  return [
    ...record.map((file) => ({ path: folder + file.path, parts: file.parts })),
    { path: inputs + "Simfile", parts: [input.world] },
    ...files,
    { path: inputs + "acts.json", parts: acts },
  ];
}

// The road edits a pass plays: each section as the passes before left it, from its first tick, then its own edits.
function passRoads(changes: readonly RoadChange[], base: number, ticks: number): RoadChange[] {
  const carried = new Map<string, RoadChange>();
  for (const change of changes) if (change.tick < base) carried.set(change.section, { ...change, tick: 0 });
  return [...carried.values(), ...changes.filter((change) => change.tick >= base && change.tick < base + ticks).map((change) => ({ ...change, tick: change.tick - base }))];
}

/**
 * Replays the session's `settings.ticks` ticks pass by pass (each `settings.passTicks`, or one pass), with the minds'
 * acts at their ticks, and posts the download, a zip of the playback, each pass's record and the run's files, as
 * `bytes` messages and a `complete`.
 */
export async function recordRun(request: RecordRequest, open: OpenPass, post: Post): Promise<void> {
  const { input } = request;
  const changes = request.roadChanges ?? [], acts = request.acts ?? [], runFiles = request.files ?? [];
  // A recorded world refuses road edits, which simfile run --local cannot replay: an edited run keeps its playback only.
  const edited = changes.length > 0;
  const total = input.settings.ticks, passTicks = input.settings.passTicks || total;
  const tickSeconds = (input.minutesPerTick ?? 1 / 60) * 60;
  const playback = new DeflateSpool();
  const world: ZipEntry[] = [];
  // The bulletin ids earlier passes wrote, so one carried over midnight plays on as live (live-passes.ts).
  const before: string[] = [];
  for (let pass = 0, base = 0; base < total; pass++, base += passTicks) {
    const ticks = Math.min(passTicks, total - base);
    const passInput = inputForPass(input, pass, ticks, before);
    const replay = acts.filter((entry) => entry.tick >= base && entry.tick < base + ticks).map((entry) => ({ ...entry, tick: entry.tick - base }));
    const take = open(passInput, edited ? false : { spool: () => new DeflateSpool() }, replay);
    if (edited) take.scheduleNavigation(passRoads(changes, base, ticks));
    const submitted = jsonArraySpool();
    for (let tick = 0; tick < ticks; tick++) {
      const step = take.step();
      if (tick === ticks - 1) before.push(...(step.frame.transmissions ?? []).flatMap((e) => e.event_id ?? []));
      for (const act of [...step.actions, ...(step.bodyActs ?? [])]) submitted.push(act);
      playback.write(recordedTick(shiftStep(step, base, tickSeconds)));
    }
    if (!edited) world.push(...runRecordBundle(passInput, take.runRecord(), submitted.parts(), pass));
  }
  await sendZip([{ path: RUN_PLAYBACK, parts: [playback] }, ...world], runFiles, post);
}

export async function sendZip(entries: ZipEntry[], runFiles: RunFileText[], post: Post): Promise<void> {
  const out = (bytes: Uint8Array): void => post({ type: "bytes", bytes }, [bytes.buffer]);
  await writeZip([...entries, ...runFiles.map((file) => ({ path: file.path, parts: [file.text] }))], out);
  post({ type: "complete" });
}
