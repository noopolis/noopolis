// Browser loader for the committed mind payload. The Node loader uses zlib; this uses the web decompressor.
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
  const source = await new Response(stream).text();
  const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
  try {
    return await import(/* @vite-ignore */ url) as Record<string, unknown>;
  } finally {
    URL.revokeObjectURL(url);
  }
}
