import { test } from "vitest";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { cruise, type ICruiseResult, type IConfiguration } from "dependency-cruiser";

// The folder order and facade rules in .dependency-cruiser.cjs, run against a few files written for the purpose: a
// folder importing one listed after it fails, tests included, so no two folders can import each other again, and a
// folder reaches another only through its facade.
const config = createRequire(import.meta.url)("../.dependency-cruiser.cjs") as IConfiguration;
const ORDER_RULES = /^(simulation|worlds)-(?!facades$|root-facades$)/;
const FACADE_RULES = /^(worlds-facades|worlds-root-facades|not-own-barrel)$/;

async function violations(files: Record<string, string>, rules = ORDER_RULES): Promise<string[]> {
  const dir = await mkdtemp(path.join(await realpath(tmpdir()), "noopolis-rules-"));
  try {
    for (const [file, text] of Object.entries(files)) {
      await mkdir(path.dirname(path.join(dir, file)), { recursive: true });
      await writeFile(path.join(dir, file), text);
    }
    const { output } = await cruise(["packages"], {
      ruleSet: { forbidden: config.forbidden ?? [] },
      validate: true,
      baseDir: dir,
      tsPreCompilationDeps: true,
    }, { extensions: [".ts"] });
    return (output as ICruiseResult).summary.violations
      .filter((violation) => rules.test(violation.rule.name))
      .map((violation) => `${violation.rule.name}: ${violation.from} -> ${violation.to}`).sort();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const SIM = "packages/builder/src/simulation";
const WORLDS = "packages/builder/src/worlds";

test("a simulation feature may import the ones listed before it", async () => {
  assert.deepEqual(await violations({
    [`${SIM}/live/index.ts`]: "export const live = 1;\n",
    [`${SIM}/catalog/index.ts`]: 'export { live } from "../live/index.ts";\n',
    [`${SIM}/scenarios/run.test.ts`]: 'import { live } from "../catalog/index.ts";\nexport const run = live;\n',
  }), []);
});

test("a simulation test that imports a later feature fails, so the two never import each other", async () => {
  assert.deepEqual(await violations({
    [`${SIM}/live/index.ts`]: "export const live = 1;\n",
    [`${SIM}/catalog/index.ts`]: 'export { live } from "../live/index.ts";\n',
    [`${SIM}/live/session.test.ts`]: 'import { live } from "../catalog/index.ts";\nexport const run = live;\n',
  }), [`simulation-live: ${SIM}/live/session.test.ts -> ${SIM}/catalog/index.ts`]);
});

test("worlds folders import only the ones listed before them, tests included", async () => {
  assert.deepEqual(await violations({
    [`${WORLDS}/core/steps.ts`]: "export const steps = 1;\n",
    [`${WORLDS}/shared/layout/walk.ts`]: 'export { steps } from "../../core/steps.ts";\n',
    [`${WORLDS}/engines/street/index.ts`]: 'export { steps } from "../../shared/layout/walk.ts";\n',
    [`${WORLDS}/core/frame.ts`]: 'export { steps } from "../shared/layout/walk.ts";\n',
    [`${WORLDS}/shared/layout/walk.test.ts`]: 'import { steps } from "../../engines/street/index.ts";\nexport const run = steps;\n',
  }), [
    `worlds-core: ${WORLDS}/core/frame.ts -> ${WORLDS}/shared/layout/walk.ts`,
    `worlds-shared: ${WORLDS}/shared/layout/walk.test.ts -> ${WORLDS}/engines/street/index.ts`,
  ]);
});

test("worlds folders reach each other only through their facades, an engine's geometry through its layout facade", async () => {
  assert.deepEqual(await violations({
    [`${WORLDS}/core/steps.ts`]: "export const steps = 1;\n",
    [`${WORLDS}/core/index.ts`]: 'export * from "./steps.ts";\n',
    [`${WORLDS}/shared/layout/walk.ts`]: 'import { steps } from "../../core/index.ts";\nexport const walk = steps;\n',
    [`${WORLDS}/shared/layout/index.ts`]: 'export * from "./walk.ts";\n',
    [`${WORLDS}/engines/street/layout/route.ts`]: 'import { walk } from "../../../shared/layout/index.ts";\nexport const route = walk;\n',
    [`${WORLDS}/engines/street/layout/index.ts`]: 'export * from "./route.ts";\n',
    [`${WORLDS}/engines/street/index.ts`]: 'export { route } from "./layout/route.ts";\n',
    [`${WORLDS}/contract/index.ts`]: 'export { route } from "../engines/street/layout/index.ts";\nexport { walk } from "../shared/layout/walk.ts";\n',
    [`${WORLDS}/manifest.ts`]: 'export { route } from "./engines/street/layout/route.ts";\n',
  }, FACADE_RULES), [
    `worlds-facades: ${WORLDS}/contract/index.ts -> ${WORLDS}/shared/layout/walk.ts`,
    `worlds-root-facades: ${WORLDS}/manifest.ts -> ${WORLDS}/engines/street/layout/route.ts`,
  ]);
});

test("a file imports its own folder directly, never through the folder's barrel", async () => {
  assert.deepEqual(await violations({
    [`${SIM}/live/clock.ts`]: "export const clock = 1;\n",
    [`${SIM}/live/index.ts`]: 'export * from "./clock.ts";\n',
    [`${SIM}/live/clock.test.ts`]: 'import { clock } from "./index.ts";\nexport const run = clock;\n',
    [`${WORLDS}/engines/street/layout/route.ts`]: "export const route = 1;\n",
    [`${WORLDS}/engines/street/layout/index.ts`]: 'export * from "./route.ts";\n',
    [`${WORLDS}/engines/street/three/mesh.ts`]: 'import { route } from "../layout/index.ts";\nexport const mesh = route;\n',
  }, FACADE_RULES), [
    `not-own-barrel: ${SIM}/live/clock.test.ts -> ${SIM}/live/index.ts`,
    `not-own-barrel: ${WORLDS}/engines/street/three/mesh.ts -> ${WORLDS}/engines/street/layout/index.ts`,
  ]);
});
