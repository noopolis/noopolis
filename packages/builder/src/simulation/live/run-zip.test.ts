import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { strFromU8, unzipSync } from "fflate";
import { test } from "vitest";
import { crcCombine, DeflateSpool, writeZip } from "./run-zip.ts";

async function zipped(entries: Parameters<typeof writeZip>[0]): Promise<{ bytes: Uint8Array; pieces: number }> {
  const pieces: Uint8Array[] = [];
  await writeZip(entries, (bytes) => pieces.push(bytes));
  const bytes = new Uint8Array(pieces.reduce((size, piece) => size + piece.length, 0));
  pieces.reduce((at, piece) => (bytes.set(piece, at), at + piece.length), 0);
  return { bytes, pieces: pieces.length };
}

test("a streamed ZIP64 archive reads back file for file, from text and from deflating spools longer than a piece", async () => {
  const spool = new DeflateSpool(), lines: string[] = [];
  for (let tick = 0; tick < 100_000; tick++) {
    const line = JSON.stringify({ tick, said: "café " + "ü".repeat(tick % 50) + "🙂", seed: (tick * 2654435761) % 997 }) + "\n";
    lines.push(line);
    spool.write(line);
  }
  const { bytes, pieces } = await zipped([
    { path: "noopolis/session.jsonl", parts: ["{\"head\":true}\n", spool, "{\"tail\":true}\n"] },
    { path: "world/empty.json", parts: [] },
    { path: "world-input/Simfile", parts: ["name: tiny\n"] },
  ]);
  assert.ok(lines.join("").length > 1 << 22 && pieces >= 1, "the spool spans more than a piece");
  // The end of central directory points to its ZIP64 record and locator.
  const view = new DataView(bytes.buffer, bytes.byteOffset);
  assert.equal(view.getUint32(bytes.length - 22, true), 0x06054b50);
  assert.equal(view.getUint32(bytes.length - 42, true), 0x07064b50);
  const files = unzipSync(bytes);
  assert.deepEqual(Object.keys(files), ["noopolis/session.jsonl", "world/empty.json", "world-input/Simfile"]);
  assert.equal(strFromU8(files["noopolis/session.jsonl"]!), "{\"head\":true}\n" + lines.join("") + "{\"tail\":true}\n");
  assert.equal(strFromU8(files["world/empty.json"]!), "");
  assert.equal(strFromU8(files["world-input/Simfile"]!), "name: tiny\n");
});

test("sealing across 4 MiB preserves the final deflate bytes with and without a following part", async () => {
  // Deterministic noise compresses to just under 4 MiB until seal flushes the last 8,000 bytes.
  const text = createHash("shake256", { outputLength: 4_070_000 }).digest("base64");
  for (const tail of ["", "next part"]) {
    const spool = new DeflateSpool();
    spool.write(text.slice(0, -8000));
    spool.write(text.slice(-8000));
    const { bytes, pieces } = await zipped([{ path: "record", parts: tail ? [spool, tail] : [spool] }]);
    assert.ok(pieces > 1, "compressed data crosses the piece boundary");
    assert.ok(Buffer.from(text + tail).equals(unzipSync(bytes).record!));
  }
});

test("checksums of two pieces combine into the checksum of both", async () => {
  const { bytes } = await zipped([{ path: "a", parts: ["hello, ", "world"] }, { path: "b", parts: ["hello, world"] }]);
  const files = unzipSync(bytes);
  assert.equal(strFromU8(files.a!), "hello, world");
  // CRC-32 of "hello, " and of "world", combined, is the CRC-32 of "hello, world".
  assert.equal(crcCombine(0x11ea5699, 0x3a771143, 5), 0xffab723a);
});

test("the writer refuses a spool it cannot read back", async () => {
  await assert.rejects(writeZip([{ path: "a", parts: [{ write: () => {} }] }], () => {}), /cannot read a spool of a/);
});
