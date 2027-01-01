import assert from "node:assert/strict";
import { test } from "vitest";
import { sharedPage, type SharedPageRules } from "./shared-page-driver.ts";

interface Fake { id: number; closed: boolean; panel: boolean; design: string[] }
function fakes() {
  const opened: Fake[] = [];
  const rules: SharedPageRules<Fake, { panel: boolean; design: string[] }> = {
    open: async () => { const page = { id: opened.length + 1, closed: false, panel: false, design: ["bank"] }; opened.push(page); return page; },
    state: async ({ panel, design }) => ({ panel, design: [...design] }),
    tidy: async (page) => { if (page.closed) throw Error("the page is gone"); page.panel = false; },
    close: async (page) => { page.closed = true; },
  };
  return { opened, rules };
}

test("a page that is as it opened serves the next test, and a panel left open is closed first", async () => {
  const { opened, rules } = fakes(), shared = sharedPage(1);
  (await shared.take("a", rules)).panel = true;
  assert.equal(await shared.give(true), undefined);
  const next = await shared.take("a", rules);
  assert.deepEqual([next.id, next.panel, opened.length], [1, false, 1]);
});

test("what a test left in the design never reaches the next one", async () => {
  const { opened, rules } = fakes(), shared = sharedPage(1);
  (await shared.take("a", rules)).design.push("lobby");
  assert.equal(await shared.give(true), 'its test left another design (["bank"] became ["bank","lobby"])');
  assert.deepEqual([opened[0]?.closed, (await shared.take("a", rules)).id], [true, 2]);
});

test("the page of a failed test is closed even if it looks untouched", async () => {
  const { opened, rules } = fakes(), shared = sharedPage(1);
  await shared.take("a", rules);
  assert.equal(await shared.give(false), "its test failed");
  assert.deepEqual([opened[0]?.closed, (await shared.take("a", rules)).id], [true, 2]);
});

test("a page that broke, or that was opened for something else, is not used again", async () => {
  const { opened, rules } = fakes(), shared = sharedPage(1);
  (await shared.take("a", rules)).closed = true;
  assert.match(await shared.give(true) ?? "", /could not be tidied: Error: the page is gone/);
  await shared.take("a", rules);
  await shared.give(true);
  assert.equal((await shared.take("b", rules)).id, 3);
  assert.equal(opened[1]?.closed, true);
});
