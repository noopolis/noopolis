// The timeline playback a "Download session" click saved: the run zip's noopolis/session.jsonl, or the bare JSONL an
// edited run downloads. A leaf driver, so browser tests under src/ can read it (the app's reader is sessionPlayback).
import { unzipSync } from "fflate";

const PLAYBACK = "noopolis/session.jsonl";

export function sessionDownload(bytes: Uint8Array): Buffer {
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) return Buffer.from(bytes);
  const playback = unzipSync(bytes, { filter: (file) => file.name === PLAYBACK })[PLAYBACK];
  if (!playback) throw Error("The run zip holds no " + PLAYBACK + ".");
  return Buffer.from(playback);
}
