// Read only the two observation streams used by the evaluator. Never follow paths supplied by a manifest.
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { bodyRecorder, observationRows } from "@noopolis/model";
import { WORLD_FRAMES_RELATIVE_PATH } from "./composed-staging.ts";

const WORLD = "organization/raw/noopolis/world.jsonl";
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** Check exactly the bytes consumed, including a final newline. This detects drift from the supplied manifest.
 * It does not authenticate the author of that manifest or check unrelated exports and private captures. */
function fileCheck(files: unknown[], path: string) {
  const matches = files.filter(v => obj(v) && v.path === path);
  const file = matches[0];
  if (matches.length !== 1 || !obj(file) || typeof file.sha256 !== "string" || !/^[a-f0-9]{64}$/u.test(file.sha256)
    || typeof file.bytes !== "number" || !Number.isSafeInteger(file.bytes) || file.bytes < 0) throw Error("Expected one file digest for " + path);
  const hash = createHash("sha256");
  let bytes = 0;
  return {
    update(chunk: Buffer | string) { hash.update(chunk); bytes += Buffer.byteLength(chunk); },
    verify() {
      if (file.bytes !== bytes || file.sha256 !== hash.digest("hex")) throw Error("Recording differs from the manifest for " + path);
    },
  };
}

async function recordedBodies(dir: string, files: unknown[] | undefined, passing?: Parameters<typeof bodyRecorder>[0], limit = Infinity, frame?: (line: string) => void) {
  const recorder = bodyRecorder(passing), tail = bodyRecorder();
  let count = 0;
  const check = files && fileCheck(files, WORLD_FRAMES_RELATIVE_PATH);
  const stream = createReadStream(join(dir, WORLD_FRAMES_RELATIVE_PATH));
  if (check) stream.on("data", check.update);
  try {
    for await (const line of createInterface({ input: stream, crlfDelay: Infinity })) {
      if (!line.trim()) continue;
      const row: unknown = JSON.parse(line);
      if (check && (!obj(row) || !obj(row.frame) || row.tick !== count || row.frame.tick !== row.tick)) {
        throw Error("Discontinuous or mismatched recorded ticks at frame " + count);
      }
      // Verify the entire recording, including the unused tail. Starting
      // another recorder prevents a continuing body span from leaking past the cut.
      if (count < limit) frame?.(line);
      (count < limit ? recorder : tail).ingest(row);
      count++;
    }
    check?.verify();
  } catch (error) {
    if (!check && obj(error) && error.code === "ENOENT") return undefined;
    throw error;
  } finally { stream.destroy(); }
  return { body: recorder.record, count };
}

export async function readObservations(dir: string, manifest: Record<string, unknown>, firstSec?: number, frame?: (line: string) => void) {
  const sealed = manifest.schema === "noopolis.headless-run.v1" || manifest.files !== undefined;
  const files: unknown[] | undefined = Array.isArray(manifest.files) ? manifest.files : undefined;
  if (sealed && !files) throw Error("Missing recording file digests");
  const check = files && fileCheck(files, WORLD);
  const events = await readFile(join(dir, WORLD));
  check?.update(events);
  check?.verify();
  let worldEvents = [...observationRows(events.toString("utf8"))];
  const openWords: number[] = [];
  let limit = Infinity;
  if (firstSec !== undefined) {
    const step = manifest.simSecondsPerTick, ticks = manifest.ticks;
    if (!sealed || typeof step !== "number" || !Number.isSafeInteger(step) || step < 1 || typeof ticks !== "number"
      || !Number.isSafeInteger(ticks) || !Number.isSafeInteger(firstSec) || firstSec <= 0 || firstSec % step || firstSec > ticks * step)
      throw Error("The first interval must fit a sealed recording and contain a positive whole number of ticks.");
    limit = firstSec / step;
    let lastTick = -1;
    worldEvents = worldEvents.filter(e => {
      if (typeof e.tick !== "number" || !Number.isSafeInteger(e.tick) || e.tick < 0 || e.tick < lastTick)
        throw Error("A fixed interval requires ordered, tick-stamped events.");
      lastTick = e.tick;
      // Preserve only the first request key crossing the cut. No future words or outcome enter the prefix.
      if (e.tick >= limit && e.kind === "personal-choice" && typeof e.askedTick === "number" && e.askedTick < limit
        && Array.isArray(e.words) && obj(e.words[0]) && typeof e.words[0].seed === "number") openWords.push(e.words[0].seed);
      return e.tick < limit;
    });
  }
  // Only headless frames have a documented scale of one unit per metre.
  const passing = manifest.schema === "noopolis.headless-run.v1" && typeof manifest.simSecondsPerTick === "number"
    ? { events: worldEvents, step: manifest.simSecondsPerTick } : undefined;
  const recorded = await recordedBodies(dir, files, passing, limit, frame);
  if (sealed && (!recorded || manifest.framesCount !== recorded.count || manifest.ticks !== recorded.count ||
    typeof manifest.simSecondsPerTick !== "number" || !Number.isSafeInteger(manifest.simSecondsPerTick) || manifest.simSecondsPerTick < 1)) {
    throw Error("Recording frame count or tick settings disagree with the manifest.");
  }
  return { worldEvents, openWords, body: recorded?.body, integrity: sealed ? "checked" as const : "unverified" as const };
}
