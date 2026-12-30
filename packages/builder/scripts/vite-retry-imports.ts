import type { Plugin } from "vite";

// Routes every Rollup-emitted ES dynamic import() in the built app and workers through
// globalThis.__nImp (installed at boot by worlds/core/load-retry.ts) so transient 503/network
// failures retry centrally with backoff and a changed query string.
export function retryDynamicImports(): Plugin {
  return {
    name: "noopolis-retry-dynamic-imports",
    apply: "build",
    renderDynamicImport({ format, moduleId, targetModuleId }) {
      if (format !== "es" || targetModuleId === null) return null;
      if (moduleId.endsWith("/load-retry.ts") || moduleId.endsWith("\\load-retry.ts")) return null;
      return { left: "globalThis.__nImp(", right: ",import.meta.url)" };
    },
  };
}
