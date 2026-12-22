import assert from "node:assert/strict";
import { test } from "vitest";
import { buildNightlyVitestArgs, parseNightlyFiles, parseShardSpec, selectShardFiles } from "./run-nightly-shard.ts";

test("parseNightlyFiles splits whitespace/commas, deduplicates, and sorts", () => {
  assert.deepEqual(
    parseNightlyFiles("b.test.ts, a.test.ts\n c.test.ts  a.test.ts"),
    ["a.test.ts", "b.test.ts", "c.test.ts"],
  );
  assert.deepEqual(parseNightlyFiles("  \n "), []);
});

test("buildNightlyVitestArgs uses full --shard when files are empty and deterministic slices when given", () => {
  assert.deepEqual(
    buildNightlyVitestArgs({ shard: "3/16", shardIndex: 2, filesRaw: "" }),
    ["test:browser", "--maxWorkers=1", "--reporter=default", "--reporter=json", "--outputFile=test-results/shard-2.json", "--shard=3/16"],
  );
  const files = ["a.test.ts", "b.test.ts", "c.test.ts"].join(" ");
  assert.deepEqual(
    buildNightlyVitestArgs({ shard: "1/4", shardIndex: 0, filesRaw: files }),
    ["test:browser", "--maxWorkers=1", "--reporter=default", "--reporter=json", "--outputFile=test-results/shard-0.json", "a.test.ts"],
  );
  assert.equal(buildNightlyVitestArgs({ shard: "4/4", shardIndex: 3, filesRaw: files }), null);
  assert.deepEqual(selectShardFiles(["a", "b", "c", "d"], 1, 2), ["b", "d"]);
  assert.deepEqual(parseShardSpec("2/8"), { index: 1, total: 8 });
});

test("software-GL timeout factor scales explicit test timeouts only when NOOPOLIS_SWIFTSHADER is set", { timeout: 10_000 }, (ctx) => {
  const expected = process.env.NOOPOLIS_SWIFTSHADER && !process.env.NOOPOLIS_GPU ? 30_000 : 10_000;
  assert.equal(ctx.task.timeout, expected);
});
