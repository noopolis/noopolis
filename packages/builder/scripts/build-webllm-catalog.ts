// Writes WebLLM's prebuilt model list (the installed @mlc-ai/web-llm) as the small catalog the Providers tab
// searches, so the page never loads WebLLM to list it. Run after changing the WebLLM version:
//   node scripts/build-webllm-catalog.ts
import { writeFile } from "node:fs/promises";
import type { ModelRecord } from "@mlc-ai/web-llm";

export interface WebllmEntry { id: string; repo: string; vramMB: number; lowResource: boolean; kind: "chat" | "embedding" }

export const CATALOG = new URL("../src/workbench/providers/webllm-catalog.json", import.meta.url);

/** The catalog rows from WebLLM's own prebuilt config. */
export async function webllmCatalog(): Promise<WebllmEntry[]> {
  const { prebuiltAppConfig, ModelType } = await import("@mlc-ai/web-llm");
  return prebuiltAppConfig.model_list.map((record: ModelRecord) => ({
    id: record.model_id,
    repo: record.model.replace(/^https:\/\/huggingface\.co\//, "").replace(/\/(resolve\/main\/?)?$/, ""),
    vramMB: Math.round(record.vram_required_MB ?? 0),
    lowResource: record.low_resource_required === true,
    kind: record.model_type === ModelType.embedding ? "embedding" as const : "chat" as const,
  }));
}

if (import.meta.url === new URL(process.argv[1] ?? "", "file:").href) {
  await writeFile(CATALOG, JSON.stringify(await webllmCatalog()) + "\n");
}
