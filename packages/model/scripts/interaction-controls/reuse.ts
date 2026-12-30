// An in-memory stress test. Retain neither human text nor individual exchanges.
import { parseArgs } from "node:util";
import { chime } from "./sources.ts";
import { replyControl, replyPairs } from "../../src/measure/reply-pairs.ts";

const { values } = parseArgs({ options: { reserved: { type: "boolean" } } });
const reports: { id: string; split: string; control: ReturnType<typeof replyControl> }[] = [];
for (const unlocated of [false, true]) {
  let index = 0;
  chime(Boolean(values.reserved), unlocated, (id, lines) => {
    const split = (unlocated ? "pooled" : "room") + (index++ < (unlocated ? 8 : 2) ? "-development" : "-check");
    const control = replyControl(replyPairs(lines, () => true));
    reports.push({ id, split, control });
  });
}
process.stdout.write(JSON.stringify({ source: "CHiME-6", reports }, null, 2) + "\n");
