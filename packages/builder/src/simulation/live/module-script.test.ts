import assert from "node:assert/strict";
import { afterEach, test, vi } from "vitest";
import { exportList, importSource, moduleAsScript } from "./module-script.ts";

afterEach(() => { vi.unstubAllGlobals(); });

test("a bundled module's export list or destructured exports become the object a script returns", () => {
  assert.deepEqual(exportList("const a=1,b=()=>2;export{a as one,b};"), { body: "const a=1,b=()=>2;", exports: '{"one":a,"b":b}' });
  assert.equal(exportList("const a=1;"), null);
  const mind = moduleAsScript("const t=7,s=()=>t+1;\nexport { t as seven, s as eight };\n");
  assert.deepEqual([mind["seven"], (mind["eight"] as () => number)()], [7, 8]);
  const engine = moduleAsScript("var Bundle=(()=>({open:()=>3,seek:4}))();\nexport const { open, seek } = Bundle;\n");
  assert.deepEqual([(engine["open"] as () => number)(), engine["seek"]], [3, 4]);
});

test("an opaque origin, as a page opened from a file has, runs the module as a script without a blob import", async () => {
  const blob = vi.spyOn(URL, "createObjectURL");
  vi.stubGlobal("origin", "null");
  const loaded = await importSource("var Bundle=(()=>({ready:true}))();\nexport const { ready } = Bundle;\n");
  assert.equal(loaded["ready"], true);
  assert.equal(blob.mock.calls.length, 0);
});
