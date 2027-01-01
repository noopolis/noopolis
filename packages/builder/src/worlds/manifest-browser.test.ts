// Runs the world contract (contract/world-contract.ts) against every engine in the manifest, in headless Chrome.
import { launchChrome } from "../../scripts/chrome-driver.ts";
import { pageAssets } from "../../scripts/page-assets-driver.ts";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { test, type TestContext } from "vitest";
import { engineIds, type EngineId } from "@noopolis/model";
import type { WorldContractReport } from "./core/index.ts";

const driver = process.env.NOOPOLIS_PLAYWRIGHT;
const options = { skip: !driver, timeout: 90000 };

// One project per engine, each in a skin that engine draws.
const fixtures: Record<EngineId, { skin: string; design: string }> = {
  street: { skin: "city", design: "gridSociety(3)" },
  building: { skin: "building", design: '({ ...gridSociety(3), sceneRenderer: "building", worldLayout: "building" })' },
  hierarchy: { skin: "hierarchy", design: '({ ...gridSociety(3), sceneRenderer: "hierarchy", worldLayout: "hierarchy" })' },
};

const harness = `
import "../../styles/main.css";
import { renderWorldPane } from "../workbench/world-pane/index.ts";
import { initialView } from "../workbench/shared/index.ts";
import { drawIcons } from "@noopolis/ui";
import { skins } from "./core/skins.ts";
import { gridSociety } from "../simulation/cities/index.ts";
import { worldEngines } from "./manifest.ts";
import { dressingOf } from "./core/dressing.ts";
import { runWorldContractTests } from "./core/index.ts";
import { pinQuality } from "./core/quality.ts";
import { renderLook } from "./core/look.ts";
import { qualityProfile } from "./shared/three/quality.ts";
const designs = { ${Object.entries(fixtures).map(([id, f]) => JSON.stringify(id) + ": () => " + f.design).join(", ")} };
window.runContract = async (id, skin, frames, tier) => {
  pinQuality(tier);
  const project = designs[id](), ui = initialView(project);
  const panel = document.querySelector("[data-pane=world]");
  renderWorldPane(panel, project, ui.focus);
  drawIcons(panel);
  const canvas = panel.querySelector("#orbit");
  const actions = { focusChanged() {}, visitScene() {} };
  const report = await runWorldContractTests(worldEngines[id], { project, ui, frames, canvas, actions, dressing: dressingOf(skins.get(skin)) });
  return { ...report, tier: qualityProfile().tier, look: renderLook() };
};
`;

interface Session { step(): { frame: Record<string, unknown> } }
interface Engine { createSession(input: unknown): Session; sessionInput(files: unknown): { settings: unknown } }

async function framesFor(id: EngineId, ticks: number): Promise<Record<string, unknown>[]> {
  const [{ gridSociety }, { projectFiles }, { engineModule }] = await Promise.all([
    import("../simulation/cities/index.ts"), import("../simulation/export/index.ts"), import("../simulation/live/index.ts"),
  ]);
  const design = id === "street" ? gridSociety(3) : { ...gridSociety(3), sceneRenderer: id, worldLayout: id };
  const { createSession, sessionInput }: Engine = await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"));
  const session = createSession(sessionInput(projectFiles(design)));
  return Array.from({ length: ticks }, () => session.step().frame);
}

async function open(t: TestContext) {
  const { build } = await import("esbuild");
  const bundle = await build({
    stdin: { contents: harness, resolveDir: fileURLToPath(new URL(".", import.meta.url)), sourcefile: "contract-harness.js" },
    bundle: true, write: false, outdir: "out", format: "iife", logLevel: "silent",
    loader: pageAssets,
  });
  const file = (ext: string) => bundle.outputFiles.find((f) => f.path.endsWith(ext))?.text ?? "";
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1180, height: 780 }, reducedMotion: "reduce" });
  const errors: string[] = [];
  page.on("pageerror", (error: Error) => errors.push(error.message));
  t.onTestFinished(() => assert.deepEqual(errors, []));
  await page.context().setOffline(true);
  await page.setContent('<!doctype html><html><head><style>' + file(".css") + '</style></head><body>' +
    '<div class="editor-deck" data-view="3d" style="position:fixed;inset:0">' +
    '<section class="map-panel" data-pane="world" aria-label="World view"></section></div></body></html>');
  await page.addScriptTag({ content: file(".js") });
  return page;
}

// Display tiers are looks only: the lowest and the highest both pass the whole contract.
for (const id of engineIds) for (const tier of ["low", "high"] as const) {
  test(`the ${id} engine at ${tier} quality mounts, draws live ticks, picks, resizes and disposes without leaks`, options, async (t) => {
    const frames = await framesFor(id, 4);
    const page = await open(t);
    type Report = WorldContractReport & { tier: string; look: string };
    const report: Report = await page.evaluate(([engine, skin, ticks, level]: readonly [string, string, unknown, string]) =>
      (window as unknown as { runContract(e: string, s: string, f: unknown, q: string): Promise<Report> }).runContract(engine, skin, ticks, level),
    [id, fixtures[id].skin, frames, tier] as const);
    assert.equal(report.tier, tier);
    assert.equal(report.look, "detailed", "every engine opens in the look a visitor gets without choosing");
    assert.deepEqual(report.steps, ["init", "update", "pick", "resize", "dispose"]);
    assert.equal(report.picks.length, 3);
    assert.deepEqual(report.listenersAfterDispose, []);
    assert.equal(report.framesAfterDispose, 0);
    // Every engine draws with three.js and hands every geometry and texture back.
    assert.deepEqual(report.gpuAfterDispose, { geometries: 0, textures: 0 });
  });
}
