// The build a browser test opens: dist/ beside this package, or the folder NOOPOLIS_DIST names, so a parallel
// checkout tests its own build (serveDist reads the same variable).
import path from "node:path";
import { pathToFileURL } from "node:url";

/** A file of the build as a file: URL. Add a query or hash with `new URL("?page=canvas#world", distFile(...))`. */
export function distFile(name: string): URL {
  const dist = process.env["NOOPOLIS_DIST"];
  return dist ? pathToFileURL(path.resolve(dist, name)) : new URL("../dist/" + name, import.meta.url);
}
