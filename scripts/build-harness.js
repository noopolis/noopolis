import { readFile, writeFile } from "node:fs/promises";

export async function buildHarness() {
  const files = {};
  for (const name of ["adapter.mjs", "voice.mjs", "rehearse.mjs"])
    files[name] = await readFile(new URL("../harness/" + name, import.meta.url), "utf8");
  await writeFile(new URL("../src/voice-payload.json", import.meta.url), JSON.stringify(files, null, 2) + "\n");
}
