import path from "node:path";
import type { Plugin } from "vite";

const CALL_RE = /globalThis\.__nImp\(("[^"]+"),import\.meta\.url\)/g;

interface BundleChunk {
  readonly type: string;
  readonly fileName: string;
  readonly isEntry?: boolean;
  readonly imports?: readonly string[];
  code?: string;
}

function collectStatic(start: string, byFile: ReadonlyMap<string, BundleChunk>, skip: ReadonlySet<string>): string[] {
  const seen = new Set<string>(skip);
  const out: string[] = [];
  const stack = [...(byFile.get(start)?.imports ?? [])];
  while (stack.length) {
    const dep = stack.pop()!;
    if (dep === start || seen.has(dep)) continue;
    seen.add(dep);
    out.push(dep);
    const next = byFile.get(dep)?.imports;
    if (next) for (const child of next) if (!seen.has(child)) stack.push(child);
  }
  return out;
}

function relativeSpecifier(fromFile: string, toFile: string): string {
  const rel = path.posix.relative(path.posix.dirname(fromFile), toFile);
  return rel.startsWith(".") ? rel : "./" + rel;
}

// Routes every Rollup-emitted ES dynamic import() in the built app and workers through
// globalThis.__nImp (installed at boot by worlds/core/load-retry.ts) and attaches each target
// chunk's transitive static imports so __nImp warms the whole graph under its bare URL first.
export function retryDynamicImports(): Plugin {
  return {
    name: "noopolis-retry-dynamic-imports",
    apply: "build",
    renderDynamicImport({ format, moduleId, targetModuleId }) {
      if (format !== "es" || targetModuleId === null) return null;
      if (moduleId.endsWith("/load-retry.ts") || moduleId.endsWith("\\load-retry.ts")) return null;
      return { left: "globalThis.__nImp(", right: ",import.meta.url)" };
    },
    generateBundle(_options, bundle) {
      const byFile = new Map<string, BundleChunk>();
      for (const item of Object.values(bundle as Record<string, BundleChunk>)) {
        if (item.type === "chunk") byFile.set(item.fileName, item);
      }
      const entryStatic = new Set<string>();
      for (const chunk of byFile.values()) {
        if (!chunk.isEntry) continue;
        entryStatic.add(chunk.fileName);
        for (const dep of collectStatic(chunk.fileName, byFile, entryStatic)) entryStatic.add(dep);
      }
      for (const chunk of byFile.values()) {
        if (!chunk.code || !chunk.code.includes("globalThis.__nImp(")) continue;
        const alreadyLoaded = new Set<string>(entryStatic);
        alreadyLoaded.add(chunk.fileName);
        for (const dep of collectStatic(chunk.fileName, byFile, alreadyLoaded)) alreadyLoaded.add(dep);
        const dir = path.posix.dirname(chunk.fileName);
        chunk.code = chunk.code.replace(CALL_RE, (full, specLiteral: string) => {
          const spec = JSON.parse(specLiteral) as string;
          if (!spec.startsWith(".")) return full;
          const target = path.posix.normalize(path.posix.join(dir, spec));
          if (!byFile.has(target)) return full;
          const deps = collectStatic(target, byFile, alreadyLoaded).map((dep) => relativeSpecifier(chunk.fileName, dep));
          return deps.length ? `globalThis.__nImp(${specLiteral},import.meta.url,${JSON.stringify(deps)})` : full;
        });
      }
    },
  };
}
