import assert from "node:assert/strict";
import { afterEach, test, vi } from "vitest";
import { HUB_OFFLINE, searchHub } from "./hub-api.ts";

afterEach(() => { vi.unstubAllGlobals(); });

test("offline, a Hub search says the Hub needs a network and sends no request", async () => {
  vi.stubGlobal("navigator", { onLine: false });
  const send = vi.fn<typeof fetch>();
  await assert.rejects(searchHub("", "chat", send), { message: HUB_OFFLINE });
  assert.equal(send.mock.calls.length, 0);
});
