import assert from "node:assert/strict";
import { test } from "vitest";
import { createFamilyWriter, FAMILY_MODEL } from "./family-writer.ts";
import type { LocalModel } from "./local-models.ts";

const ASK = { system: "You write one text message.", turns: ["Facts: ...", "Example reply", "Write Fatima's message."], maxTokens: 48 };
const settle = (): Promise<void> => new Promise(done => setTimeout(done, 0));

test("without WebGPU the writer never loads a model and never answers", async () => {
  let installs = 0;
  const writer = createFamilyWriter(async () => ({ webgpu: false, f16: false, reason: "none" }), async () => { installs++; });
  writer.warm();
  await settle();
  assert.deepEqual([writer.loading(), writer.ready(), installs], [false, false, 0]);
  assert.equal(await writer.tell(ASK, new AbortController().signal), null);
});

test("with WebGPU it loads the small model once, in the half precision the GPU has, and answers in chat turns", async () => {
  const installed: string[] = [], asked: (readonly { role: string; content: string }[])[] = [];
  const writer = createFamilyWriter(async () => ({ webgpu: true, f16: true, reason: "" }),
    async (model: LocalModel) => { installed.push(model.model); },
    async (_model, messages) => { asked.push(messages); return "On my way!"; });
  assert.equal(await writer.tell(ASK, new AbortController().signal), null);
  writer.warm();
  writer.warm();
  assert.equal(writer.loading(), true);
  await settle();
  assert.deepEqual(installed, [FAMILY_MODEL + "-q4f16_1-MLC"]);
  assert.equal(writer.ready(), true);
  assert.equal(await writer.tell(ASK, new AbortController().signal), "On my way!");
  assert.deepEqual(asked[0]!.map(m => m.role), ["system", "user", "assistant", "user"]);
});

test("a failed load, a failed or empty answer, or a cancelled ask all give no reply", async () => {
  const failing = createFamilyWriter(async () => ({ webgpu: true, f16: false, reason: "" }), async () => { throw Error("no space"); });
  failing.warm();
  await settle();
  assert.deepEqual([failing.loading(), failing.ready()], [false, false]);
  for (const chat of [async () => { throw Error("lost"); }, async () => "  "]) {
    const writer = createFamilyWriter(async () => ({ webgpu: true, f16: false, reason: "" }), async () => {}, chat);
    writer.warm();
    await settle();
    assert.equal(await writer.tell(ASK, new AbortController().signal), null);
  }
  const slow = createFamilyWriter(async () => ({ webgpu: true, f16: false, reason: "" }), async () => {}, () => new Promise(() => {}));
  slow.warm();
  await settle();
  const abort = new AbortController(), reply = slow.tell(ASK, abort.signal);
  abort.abort();
  assert.equal(await reply, null);
});
