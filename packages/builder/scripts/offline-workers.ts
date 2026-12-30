// The offline file's workers (vite-static.ts). A page opened from a file has an opaque origin, where Chrome starts no
// module worker from a blob and imports no blob module into a worker. Each worker therefore runs as a classic script:
// the chunks it imports are inlined as functions that return their exports, and its only module feature,
// import.meta.url, becomes its own (blob) location. A browser model engine stays an import of its pinned URL.
import { Script } from "node:vm";

// A rollup chunk ends in one export list: its body, and that list as an object literal.
function exportList(code: string): { body: string; exports: string } | null {
  const found = /export\s*\{([^}]*)\};?\s*$/.exec(code);
  if (!found) return null;
  const pairs = (found[1] ?? "").split(",").map((each) => each.trim()).filter(Boolean)
    .map((each) => { const [local = "", as = local] = each.split(/\s+as\s+/); return JSON.stringify(as) + ":" + local; });
  return { body: code.slice(0, found.index), exports: "{" + pairs.join(",") + "}" };
}

const chunkImport = /(?:globalThis\.__nImp\(|import\()"\.\/([^"/]+\.js)"(?:,import\.meta\.url(?:,\[[^\]]*\])?)?\)/g;
/** A chunk that imports nothing, as an expression that evaluates it once and gives its exports. */
export function chunkFactory(code: string, name: string): string {
  const split = exportList(code) ?? { body: code, exports: "{}" };
  if (/(?:globalThis\.__nImp\(|import\()"\.\//.test(split.body) || split.body.includes("import.meta")) throw Error("The offline worker chunk " + name + " imports more than itself.");
  return "(function(){" + split.body + "\nreturn" + split.exports + "})()";
}

/** The single file lays out the plain Doral only (city-data-choice.ts): its workers do without the measured one, which
 *  shares modules with the worker and so stands in no function of its own. */
const leftOut = /^doral-venue-/;

/** A module worker's code as a classic script, each chunk it imports inlined; throws when the result is no script. */
export async function classicWorker(source: string, name: string, read: (chunk: string) => string,
  engineUrl: (chunk: string) => Promise<string | null>): Promise<string> {
  const inlined = new Map<string, string>();
  for (const [, chunk = ""] of source.matchAll(chunkImport)) {
    if (inlined.has(chunk)) continue;
    if (leftOut.test(chunk)) {
      inlined.set(chunk, "Promise.reject(Error(\"" + chunk + " is not in the single file.\"))");
      continue;
    }
    const url = await engineUrl(chunk);
    inlined.set(chunk, url ? 'import("' + url + '")' : "Promise.resolve().then(()=>" + chunkFactory(read(chunk), chunk) + ")");
  }
  const classic = (exportList(source)?.body ?? source).replace(chunkImport, (_, chunk: string) => inlined.get(chunk)!).replaceAll("import.meta.url", "self.location.href");
  if (classic.includes("import.meta")) throw Error("The offline worker " + name + " reads import.meta beyond its URL.");
  new Script(classic, { filename: name });
  return classic;
}
