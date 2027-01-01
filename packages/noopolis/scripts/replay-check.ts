import { WORLD_RECORD } from "@noopolis/builder/society";
import { createReadStream } from "node:fs";
import { open, readFile } from "node:fs/promises";
import { join } from "node:path";
import { WORLD_FRAMES_RELATIVE_PATH } from "../server/composed-staging.ts";
import { matchedKey } from "../server/interaction-setting.ts";
import { readObservations } from "../server/recorded-observations.ts";
import { objectRow } from "./recorded-endpoint.ts";

export async function replaySource(dir: string, limit?: number, frame?: (line: string) => void) {
  const manifest: unknown = JSON.parse(await readFile(join(dir, "manifest.json"), "utf8"));
  if (!objectRow(manifest) || manifest.schema !== "noopolis.headless-run.v1" || typeof manifest.seed !== "string"
    || typeof manifest.simSecondsPerTick !== "number" || typeof manifest.ticks !== "number" || !objectRow(manifest.model)
    || (manifest.model.source !== "test" && (manifest.model.source !== "endpoint" || manifest.model.actionFormat !== "schema-v1")) || typeof manifest.model.model !== "string")
    throw Error("Replay needs a sealed headless recording of structured endpoint decisions, or one without a provider.");
  const key = matchedKey(manifest), ticks = limit ?? manifest.ticks, step = manifest.simSecondsPerTick;
  const { worldEvents, openWords } = await readObservations(dir, manifest, ticks * step, frame);
  const temperature = manifest.model.actionTemperature, policy = manifest.model.requestPolicy;
  if (policy !== undefined && policy !== "serial-seeded-v1") throw Error("Unknown request scheduling policy.");
  return { dir, key, openWords, offline: manifest.model.source === "test", ticks, step, ...(policy && { requestPolicy: "serial-seeded-v1" as const }), worldEvents, seed: manifest.seed, model: manifest.model.model,
    temperature: typeof temperature === "number" ? temperature : undefined, complete: ticks === manifest.ticks };
}

// The original and the replay must have independently passed manifest
// verification first. Compare unmodified bytes, including event order and
// newlines. Bound memory even for long recordings of body frames.
async function compareBytes(source: string, replay: string, complete: boolean, name: string) {
  const file = await open(source, "r");
  let row = 1, last = -1;
  try {
    for await (const bytes of createReadStream(replay)) {
      if (!Buffer.isBuffer(bytes)) throw Error("Expected raw replay bytes.");
      const original = Buffer.allocUnsafe(bytes.length);
      let offset = 0;
      while (offset < bytes.length) {
        const { bytesRead } = await file.read(original, offset, bytes.length - offset);
        if (!bytesRead) throw Error("Replay has extra data in " + name);
        offset += bytesRead;
      }
      for (let i = 0; i < bytes.length; i++) {
        if (bytes[i] !== original[i]) throw Error("Replay differs in " + name + " at row " + row);
        if (bytes[i] === 10) row++;
      }
      last = bytes.at(-1) ?? last;
    }
    if (complete && (await file.read(Buffer.alloc(1))).bytesRead) throw Error("Replay ended early in " + name);
    if (!complete && last !== 10) throw Error("Incomplete replay row in " + name);
  } finally { await file.close(); }
}

export async function checkReplay(source: Awaited<ReturnType<typeof replaySource>>, dir: string) {
  const actual = await replaySource(dir);
  if (source.key !== actual.key || source.step !== actual.step || source.ticks !== actual.ticks)
    throw Error("Replay changed the scene, settings, model, seed or time window.");
  if (actual.worldEvents.length !== source.worldEvents.length) throw Error("Replay changed the number of world events.");
  for (const name of [WORLD_RECORD, WORLD_FRAMES_RELATIVE_PATH])
    await compareBytes(join(source.dir, name), join(dir, name), source.complete, name);
  return { events: actual.worldEvents.length, frames: actual.ticks, complete: source.complete };
}
