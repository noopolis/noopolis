import { readFile } from "node:fs/promises";
import { writePayload } from "./write-payload.ts";

export async function buildHarness(): Promise<void> {
  const files: Record<string, string> = {};
  for (const name of ["adapter.mjs", "voice.mjs", "rehearse.mjs"])
    files[name] = await readFile(new URL("../../noopolis/exports/" + name, import.meta.url), "utf8");
  await writePayload(new URL("../src/export/voice-payload.json", import.meta.url), JSON.stringify(files, null, 2) + "\n");
}
