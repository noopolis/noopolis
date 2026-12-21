// A bundled module that imports nothing (the engine, the mind module, an offline worker's chunk), as the record of its
// exports. A page or worker with an opaque origin (the offline file opened from disk) imports no blob module, so
// there the module runs as a function that returns its exports instead.

/** The module's body and its exports as an object literal; null when it does not end in one export statement. */
export function exportList(source: string): { body: string; exports: string } | null {
  const found = /export\s*(const\s*)?\{([^}]*)\}([^;]*);?\s*$/.exec(source);
  if (!found) return null;
  const names = (found[2] ?? "").split(",").map((each) => each.trim()).filter(Boolean);
  const body = source.slice(0, found.index);
  // `export const { a, b } = Bundle;` binds its names first.
  if (found[1]) return { body: body + "const{" + names.join(",") + "}" + found[3] + ";", exports: "{" + names.join(",") + "}" };
  const pairs = names.map((each) => { const [local = "", as = local] = each.split(/\s+as\s+/); return JSON.stringify(as) + ":" + local; });
  return { body, exports: "{" + pairs.join(",") + "}" };
}

/** The module run as a script: its exports, evaluated once. */
export function moduleAsScript(source: string): Record<string, unknown> {
  const split = exportList(source);
  if (!split) throw Error("The module has no export statement to return.");
  return (new Function(split.body + "\nreturn" + split.exports) as () => Record<string, unknown>)();
}

/** The module's exports: imported from a blob, or run as a script where the origin is opaque. */
export async function importSource(source: string): Promise<Record<string, unknown>> {
  if (globalThis.origin === "null") return moduleAsScript(source);
  const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
  try {
    return await import(/* @vite-ignore */ url) as Record<string, unknown>;
  } finally {
    URL.revokeObjectURL(url);
  }
}
