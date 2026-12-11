import assert from "node:assert/strict";
import { afterEach, test, vi } from "vitest";
import { saveDownload } from "./io.ts";

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

test("a download's blob URL outlives the minutes a large file takes to write, until the next download", () => {
  vi.useFakeTimers();
  const revoked: string[] = [];
  let made = 0;
  vi.stubGlobal("document", { createElement: () => ({ click: () => undefined }) });
  vi.spyOn(URL, "createObjectURL").mockImplementation(() => "blob:" + ++made);
  vi.spyOn(URL, "revokeObjectURL").mockImplementation((url: string) => { revoked.push(url); });
  saveDownload("berlin-run.zip", "zip", "application/zip");
  vi.advanceTimersByTime(5 * 60_000);
  assert.deepEqual(revoked, [], "a multi-gigabyte zip is still being written");
  saveDownload("berlin-run-2.zip", "zip", "application/zip");
  assert.deepEqual(revoked, ["blob:1"]);
  vi.advanceTimersByTime(10 * 60_000);
  assert.deepEqual(revoked, ["blob:1", "blob:2"]);
});
