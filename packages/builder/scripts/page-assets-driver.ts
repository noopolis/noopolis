// How a browser test that bundles the page's own modules with esbuild reads the files they import: each one inline, since
// the test page has no server beside it. A new kind of file in the page is added here once, for every such test.
import type { Loader } from "esbuild";

export const pageAssets: Record<string, Loader> = {
  ".avif": "dataurl", ".webp": "dataurl", ".svg": "dataurl", ".woff2": "dataurl", ".woff": "dataurl", ".bin": "dataurl",
};
