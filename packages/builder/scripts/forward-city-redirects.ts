// A one-time build step for the city package from 20420359b. Its world already supports
// rerouting. Only the bundled copy of Noopolis's live-acts.ts predates the flag.
// Retire this step on the next city build from source. Never rewrite a different input.
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { gunzipSync, gzipSync } from "node:zlib";
import { writePayload } from "./write-payload.ts";

const file = new URL("../src/simulation/live/browser-engine-payload.json", import.meta.url);
const bytes = await readFile(file);
const hash = (value: Uint8Array | string): string => createHash("sha256").update(value).digest("hex");
if (hash(bytes) !== "26b45aae011051bb55c0d839322455e975fdb82ae1bcba0382ba87beeed16f42") {
  throw Error("Expected the original city package from 20420359b. For newer engines build from source.");
}
const city = JSON.parse(bytes.toString("utf8")) as { gzip: string; moduleFooter: string };
const original = gunzipSync(Buffer.from(city.gzip, "base64")).toString("utf8");
const from = '{action:"affordance:go",input:{to:e.to}}';
const to = '{action:"affordance:go",input:{to:e.to,...e.replan===true&&{replan:true}}}';
if (original.split(from).length !== 2) throw Error("Expected one city go adapter.");
const worker = original.replace(from, to);
await writePayload(file, JSON.stringify({
  ...city,
  workerSha256: hash(worker),
  sha256: hash(worker + city.moduleFooter),
  gzip: gzipSync(worker, { level: 9 }).toString("base64"),
}) + "\n");
