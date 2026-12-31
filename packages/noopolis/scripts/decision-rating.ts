import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { objectRow } from "./recorded-endpoint.ts";

export const digestOf = (data: string) => createHash("sha256").update(data).digest("hex");

export function ratePanel(data: unknown, sheets: [string, string], first: string, second: string) {
  if (!objectRow(data) || !Array.isArray(data.key) || data.first !== digestOf(sheets[0]) || data.second !== digestOf(sheets[1]))
    throw Error("This key does not match both reader sheets.");
  const key: unknown[] = data.key;
  if ([first, second].some(s => s.length !== key.length || !/^[ABTU]*$/u.test(s)))
    throw Error("Use one A, B, T or U per comparison, in displayed order.");
  const seen = new Set<number>();
  const rows = key.map((r, i) => {
    if (!objectRow(r) || typeof r.baselineFirst !== "boolean" || typeof r.group !== "string" ||
      typeof r.command !== "number" || !Number.isSafeInteger(r.command) || r.command < 1 || seen.has(r.command))
      throw Error("Invalid command key at position " + (i + 1));
    seen.add(r.command);
    const read = (s: string, baseline: boolean) => s === "T" ? "tie" : s === "U" ? "unclear" :
      (s === "A") === baseline ? "baseline" : "alternative";
    const a = read(first[i]!, r.baselineFirst), b = read(second[i]!, !r.baselineFirst);
    return { position: i + 1, command: r.command, group: r.group, first: a, second: b, agreed: a === b ? a : "split" };
  });
  const counts = (view: "first" | "second" | "agreed") =>
    Object.fromEntries(["baseline", "alternative", "tie", "unclear", "split"].map(k => [k, rows.filter(r => r[view] === k).length]));
  return { comparisons: rows.length, first: counts("first"), second: counts("second"), agreed: counts("agreed"), rows };
}

export async function readPanel(dir: string, first: string, second: string) {
  const load = (file: string) => readFile(join(dir, file), "utf8");
  const mapping = await load("key.json");
  const result: unknown = JSON.parse(await load("result.json"));
  if (!objectRow(result) || !objectRow(result.summary) || result.summary.panel !== digestOf(mapping))
    throw Error("This key does not match the completed trial.");
  const data: unknown = JSON.parse(mapping);
  return ratePanel(data, [await load("first.txt"), await load("second.txt")], first, second);
}
