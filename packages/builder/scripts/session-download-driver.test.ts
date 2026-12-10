import assert from "node:assert/strict";
import { strToU8, zipSync } from "fflate";
import { test } from "vitest";
import { sessionDownload } from "./session-download-driver.ts";

test("a session download reads back as its playback, from a run zip or bare JSONL", () => {
  const playback = "{\"tick\":0}\n";
  const zip = zipSync({ "noopolis/session.jsonl": strToU8(playback), "world/ledger.jsonl": strToU8("a\n") });
  assert.equal(sessionDownload(zip).toString(), playback);
  assert.equal(sessionDownload(strToU8(playback)).toString(), playback);
  assert.throws(() => sessionDownload(zipSync({ "world/ledger.jsonl": strToU8("a\n") })), /no noopolis\/session\.jsonl/);
});
