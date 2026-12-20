// The public Hugging Face Hub API, read straight from the browser (it allows any origin): search Transformers.js
// models by task, list one repo's ONNX weights per quantization, and size a WebLLM repo. No key is sent.
import type { ModelKind } from "../shared/index.ts";

const HUB = "https://huggingface.co/api/models";
export const TASK: Readonly<Record<ModelKind, string>> = { chat: "text-generation", embedding: "feature-extraction" };

export interface HubModel { id: string; downloads: number; likes: number }
export interface Quantization { dtype: string; bytes: number }
type Fetch = typeof fetch;

// Offline, the Hub is not asked: the browser would only fail the request.
export const HUB_OFFLINE = "The Hugging Face Hub needs a network connection.";
async function json<T>(url: string, send: Fetch): Promise<T> {
  if (globalThis.navigator?.onLine === false) throw Error(HUB_OFFLINE);
  const response = await send(url);
  if (!response.ok) throw Error("The Hugging Face Hub answered " + response.status + ".");
  return await response.json() as T;
}

/** Transformers.js models for a task, most downloaded first. */
export async function searchHub(query: string, kind: ModelKind, send: Fetch = fetch): Promise<HubModel[]> {
  const params = new URLSearchParams({ filter: "transformers.js", pipeline_tag: TASK[kind], sort: "downloads", direction: "-1", limit: "20" });
  if (query.trim()) params.set("search", query.trim());
  const rows = await json<{ id?: string; downloads?: number; likes?: number }[]>(HUB + "?" + params.toString(), send);
  return rows.flatMap((row) => (row.id ? [{ id: row.id, downloads: row.downloads ?? 0, likes: row.likes ?? 0 }] : []));
}

// Transformers.js names its weight files <base>[_<suffix>].onnx; the suffix is the dtype it loads.
const SUFFIX: Readonly<Record<string, string>> = { "": "fp32", fp16: "fp16", q4: "q4", q4f16: "q4f16", int8: "int8", uint8: "uint8", quantized: "q8", bnb4: "bnb4" };
// Smallest download that runs well first.
const ORDER = ["q4f16", "q4", "q8", "int8", "uint8", "bnb4", "fp16", "fp32"];

/** The quantizations a repo ships in onnx/, each with its download size (weights plus external data). */
export function quantizations(files: readonly { path: string; size?: number }[]): Quantization[] {
  const sizes = new Map<string, Map<string, number>>();
  for (const file of files) {
    const match = /^onnx\/([a-z_]+?)(?:_(fp16|q4f16|q4|int8|uint8|quantized|bnb4))?\.onnx(?:_data(?:_\d+)?)?$/.exec(file.path);
    if (!match) continue;
    const [, base = "", suffix = ""] = match;
    const dtype = SUFFIX[suffix];
    if (!dtype) continue;
    const forBase = sizes.get(base) ?? new Map<string, number>();
    forBase.set(dtype, (forBase.get(dtype) ?? 0) + (file.size ?? 0));
    sizes.set(base, forBase);
  }
  // A chat model's weights are model.onnx (or the older decoder_model_merged.onnx); an embedding model's model.onnx.
  const main = sizes.get("model") ?? sizes.get("decoder_model_merged") ?? [...sizes.values()][0];
  if (!main) return [];
  return [...main].map(([dtype, bytes]) => ({ dtype, bytes })).sort((a, b) => ORDER.indexOf(a.dtype) - ORDER.indexOf(b.dtype));
}

/** A repo's ONNX weights by quantization. The root listing is read first, so a repo without an onnx folder costs no
 * failed request (the browser logs every 404 as an error). */
export async function repoQuantizations(repo: string, send: Fetch = fetch): Promise<Quantization[]> {
  const listing = await send(HUB + "/" + repo + "/tree/main");
  if (listing.status === 404) return [];
  if (!listing.ok) throw Error("Could not read the model files.");
  const root = await listing.json() as { type?: string; path: string }[];
  if (!root.some((entry) => entry.type === "directory" && entry.path === "onnx")) return [];
  return quantizations(await json<{ path: string; size?: number }[]>(HUB + "/" + repo + "/tree/main/onnx", send));
}

/** A WebLLM repo's download size: every file at its root. */
export async function repoBytes(repo: string, send: Fetch = fetch): Promise<number> {
  const files = await json<{ type?: string; size?: number }[]>(HUB + "/" + repo + "/tree/main", send);
  return files.reduce((sum, file) => sum + (file.type === "file" ? file.size ?? 0 : 0), 0);
}

/** "483 MB", "1.2 GB". */
export function sizeText(bytes: number | undefined): string {
  if (!bytes) return "";
  return bytes >= 1e9 ? (bytes / 1e9).toFixed(1) + " GB" : Math.max(1, Math.round(bytes / 1e6)) + " MB";
}
