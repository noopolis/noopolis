// Browser loader for the committed mind payload. The Node loader uses zlib; this uses the web decompressor.
import { importSource } from "../src/simulation/live/module-script.ts";
import payload from "./mind-payload.json" with { type: "json" };

const bytes = (gzip: string): ArrayBuffer => {
  const binary = atob(gzip);
  const buffer = new ArrayBuffer(binary.length);
  const out = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return buffer;
};

export async function loadMindModule(): Promise<Record<string, unknown>> {
  const stream = new Blob([bytes(payload.gzip)]).stream().pipeThrough(new DecompressionStream("gzip"));
  return importSource(await new Response(stream).text());
}
