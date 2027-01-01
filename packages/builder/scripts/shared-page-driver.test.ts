import assert from "node:assert/strict";
import { test } from "vitest";
import { sharedPage, type SharedPageRules } from "./shared-page-driver.ts";

interface Fake { id: number; closed: boolean; panel: boolean; design: string[]; lateReads?: number }
function fakes() {
  const opened: Fake[] = [];
  const rules: SharedPageRules<Fake, { panel: boolean; design: string[] }> = {
    open: async () => { const page = { id: opened.length + 1, closed: false, panel: false, design: ["bank"] }; opened.push(page); return page; },
    state: async (page) => {
      const { panel, design } = page, read = { panel, design: [...design] };
      if (page.lateReads && --page.lateReads === 0) design.pop();
      return read;
    },
    tidy: async (page) => { if (page.closed) throw Error("the page is gone"); page.panel = false; },
    close: async (page) => { page.closed = true; },
  };
  return { opened, rules };
}

/** Two tests in a row on one shared page: what the first does to it, and the page the second gets. */
async function pair(first: (page: Fake) => void, passed = true, key = "a") {
  const { opened, rules } = fakes(), said: string[] = [], shared = sharedPage((why) => said.push(why), 1);
  first(await shared.take("a", rules));
  await shared.give(passed);
  const next = await shared.take(key, rules);
  return { next: next.id, panel: next.panel, design: next.design, closed: opened.map((page) => page.closed), said };
}

test("a page that is as it opened serves the next test, and a panel left open is closed first", async () => {
  assert.deepEqual(await pair((page) => { page.panel = true; }), { next: 1, panel: false, design: ["bank"], closed: [false], said: [] });
});

test("what a test left in the design never reaches the next one", async () => {
  assert.deepEqual(await pair((page) => { page.design.push("lobby"); }),
    { next: 2, panel: false, design: ["bank"], closed: [true, false], said: ['its test left another design (["bank"] became ["bank","lobby"])'] });
});

test("a design that is put back a moment late is waited for", async () => {
  const late = await pair((page) => { page.design.push("lobby"); page.lateReads = 3; });
  assert.deepEqual([late.next, late.design, late.said], [1, ["bank"], []]);
});

test("the page of a failed test is closed even if it looks untouched", async () => {
  const failed = await pair(() => {}, false);
  assert.deepEqual([failed.next, failed.closed, failed.said], [2, [true, false], ["its test failed"]]);
});

test("a page that broke, or that was opened for something else, is not used again", async () => {
  const broke = await pair((page) => { page.closed = true; }), other = await pair(() => {}, true, "b");
  assert.match(broke.said[0] ?? "", /could not be tidied: Error: the page is gone/);
  assert.deepEqual([broke.next, other.next, other.closed, other.said], [2, 2, [true, false], []]);
});
