// Runs the world contract (contract/world-contract.ts) against every engine in the manifest, in headless Chrome.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { test, type TestContext } from "vitest";
import { engineIds, type EngineId } from "@noopolis/model";
import type { WorldContractReport } from "./contract/world-contract.ts";

const driver = process.env.NOOPOLIS_PLAYWRIGHT;
const options = { skip: !driver, timeout: 90000 };

// One project per engine, each in a skin that engine draws.
const fixtures: Record<EngineId, { skin: string; design: string }> = {
  street: { skin: "city", design: "canalWard(3)" },
  building: { skin: "building", design: '({ ...canalWard(3), sceneRenderer: "building" })' },
  hierarchy: { skin: "hierarchy", design: '({ ...canalWard(3), sceneRenderer: "hierarchy" })' },
};

const harness = `
import "../../styles/main.css";
import { renderWorldPane } from "../workbench/world-pane/index.ts";
import { initialView } from "../workbench/shared/index.ts";
import { drawIcons } from "../ui/index.ts";
import { skins } from "./contract/skins.ts";
import { canalWard } from "../simulation/catalog/canal-ward.ts";
import { worldEngines } from "./manifest.ts";
import { dressingOf } from "./contract/dressing.ts";
import { runWorldContractTests } from "./contract/world-contract.ts";
const designs = { ${Object.entries(fixtures).map(([id, f]) => JSON.stringify(id) + ": () => " + f.design).join(", ")} };
window.runContract = async (id, skin, frames) => {
  const project = designs[id](), ui = initialView(project);
  const panel = document.querySelector("[data-pane=world]");
  renderWorldPane(panel, project, ui.focus);
  drawIcons(panel);
  const canvas = panel.querySelector("#orbit");
  const actions = { focusChanged() {}, visitScene() {} };
  return runWorldContractTests(worldEngines[id], { project, ui, frames, canvas, actions, dressing: dressingOf(skins.get(skin)) });
};
`;

interface Session { step(): { frame: Record<string, unknown> } }
interface Engine { createSession(input: unknown): Session; sessionInput(files: unknown): { settings: unknown } }

async function framesFor(id: EngineId, ticks: number): Promise<Record<string, unknown>[]> {
  const [{ canalWard }, { projectFiles }, { engineModule }] = await Promise.all([
    import("../simulation/catalog/index.ts"), import("../simulation/export/index.ts"), import("../simulation/live/index.ts"),
  ]);
  const design = id === "street" ? canalWard(3) : { ...canalWard(3), sceneRenderer: id };
  const { createSession, sessionInput }: Engine = await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"));
  const session = createSession(sessionInput(projectFiles(design)));
  return Array.from({ length: ticks }, () => session.step().frame);
}

async function open(t: TestContext) {
  const [{ chromium }, { build }] = await Promise.all([import(driver ?? "playwright-core"), import("esbuild")]);
  const bundle = await build({
    stdin: { contents: harness, resolveDir: fileURLToPath(new URL(".", import.meta.url)), sourcefile: "contract-harness.js" },
    bundle: true, write: false, outdir: "out", format: "iife", logLevel: "silent",
    loader: { ".webp": "dataurl", ".svg": "dataurl", ".woff2": "dataurl", ".woff": "dataurl" },
  });
  const file = (ext: string) => bundle.outputFiles.find((f) => f.path.endsWith(ext))?.text ?? "";
  const browser = await chromium.launch({ headless: true, channel: "chrome" });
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

for (const id of engineIds) {
  test(`the ${id} engine mounts, draws live ticks, picks, resizes and disposes without leaks`, options, async (t) => {
    const frames = await framesFor(id, 4);
    const page = await open(t);
    const report: WorldContractReport = await page.evaluate(([engine, skin, ticks]: readonly [string, string, unknown]) =>
      (window as unknown as { runContract(e: string, s: string, f: unknown): Promise<WorldContractReport> }).runContract(engine, skin, ticks),
    [id, fixtures[id].skin, frames] as const);
    assert.deepEqual(report.steps, ["init", "update", "pick", "resize", "dispose"]);
    assert.equal(report.picks.length, 3);
    assert.deepEqual(report.listenersAfterDispose, []);
    assert.equal(report.framesAfterDispose, 0);
    // A three.js engine hands every geometry and texture back; a 2D engine has none to report.
    if (report.gpuAfterDispose) assert.deepEqual(report.gpuAfterDispose, { geometries: 0, textures: 0 });
    assert.equal(report.gpuAfterDispose !== null, id === "hierarchy");
  });
}
