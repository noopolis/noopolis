import assert from "node:assert/strict";
import { test } from "vitest";
import { createFamilyWriter, FAMILY_MODEL, type WriterDeps } from "./family-writer.ts";
import type { TourCall } from "./tour-storyteller.ts";

const ASK = { system: "You write one text message.", turns: ["Facts: ...", "Example reply", "Write Fatima's message."], maxTokens: 48 };
const settle = (): Promise<void> => new Promise(done => setTimeout(done, 0));
const GPU: WriterDeps["gpu"] = async () => ({ webgpu: true, f16: true, reason: "" });
const quiet = { record: () => {} };

test("without WebGPU the writer never downloads or sets up a model and never answers", async () => {
  let work = 0;
  const writer = createFamilyWriter({ ...quiet, gpu: async () => ({ webgpu: false, f16: false, reason: "none" }), fetch: async () => { work++; }, install: async () => { work++; } });
  writer.warm();
  await settle();
  assert.deepEqual([writer.loading(), writer.fetched(), writer.ready(), await writer.setUp(), work], [false, false, false, false, 0]);
  assert.equal(await writer.tell(ASK, new AbortController().signal), null);
});

test("warming only downloads the model; it is set up on the GPU once, when asked, and then answers", async () => {
  const fetched: string[] = [], installed: string[] = [], asked: (readonly { role: string; content: string }[])[] = [];
  const writer = createFamilyWriter({ ...quiet, gpu: GPU, fetch: async model => { fetched.push(model.model); }, install: async model => { installed.push(model.model); },
    chat: async (_model, messages) => { asked.push(messages); return { text: "On my way!" }; } });
  writer.warm();
  writer.warm();
  assert.equal(writer.loading(), true);
  await settle();
  // Downloaded, never set up by itself: the GPU work waits for the film.
  assert.deepEqual([fetched, installed, writer.fetched(), writer.ready()], [[FAMILY_MODEL + "-q4f16_1-MLC"], [], true, false]);
  assert.equal(await writer.tell(ASK, new AbortController().signal), null);
  const [first, second] = [writer.setUp(), writer.setUp()];
  assert.equal(writer.loading(), true);
  assert.deepEqual([await first, await second, installed.length, writer.ready()], [true, true, 1, true]);
  assert.equal(await writer.tell(ASK, new AbortController().signal), "On my way!");
  assert.deepEqual(asked[0]!.map(m => m.role), ["system", "user", "assistant", "user"]);
});

test("every call is kept for the events console with its prompt, reply, tokens and time", async () => {
  const calls: TourCall[] = [];
  const writer = createFamilyWriter({ gpu: GPU, fetch: async () => {}, install: async () => {}, record: call => calls.push(call),
    chat: async () => ({ text: "Leaving now.", tokens: { input: 120, output: 4, total: 124 } }) });
  writer.warm();
  await settle();
  await writer.setUp();
  await writer.tell(ASK, new AbortController().signal);
  const [call] = calls;
  assert.deepEqual(call && [call.purpose, call.source, call.model, call.system, call.messages.length, call.reply, call.tokens?.total, call.stop, typeof call.ms],
    ["family", "browser", FAMILY_MODEL + "-q4f16_1-MLC", ASK.system, 3, "Leaving now.", 124, "stop", "number"]);
});

test("a failed download or setup, a failed or empty answer, or a cancelled ask all give no reply", async () => {
  const lost = createFamilyWriter({ ...quiet, gpu: GPU, fetch: async () => { throw Error("offline"); } });
  lost.warm();
  await settle();
  assert.deepEqual([lost.loading(), lost.fetched(), await lost.setUp()], [false, false, false]);
  const broken = createFamilyWriter({ ...quiet, gpu: GPU, fetch: async () => {}, install: async () => { throw Error("no space"); } });
  broken.warm();
  await settle();
  assert.deepEqual([await broken.setUp(), broken.ready(), broken.loading()], [false, false, false]);
  const calls: TourCall[] = [];
  for (const chat of [async () => { throw Error("lost"); }, async () => ({ text: "  " })] satisfies WriterDeps["chat"][]) {
    const writer = createFamilyWriter({ gpu: GPU, fetch: async () => {}, install: async () => {}, chat, record: call => calls.push(call) });
    writer.warm();
    await settle();
    await writer.setUp();
    assert.equal(await writer.tell(ASK, new AbortController().signal), null);
  }
  assert.deepEqual(calls.map(c => [c.stop, c.error ?? ""]), [["error", "lost"], ["stop", ""]]);
  const slow = createFamilyWriter({ ...quiet, gpu: GPU, fetch: async () => {}, install: async () => {}, chat: () => new Promise(() => {}) });
  slow.warm();
  await settle();
  await slow.setUp();
  const abort = new AbortController(), reply = slow.tell(ASK, abort.signal);
  abort.abort();
  assert.equal(await reply, null);
});
