import path from "node:path";
import ts from "typescript";
import { affectedScenarios } from "./city-scenarios.ts";

const builder = "packages/builder/";
const src = builder + "src/";
const live = src + "simulation/live/";
const worlds = src + "worlds/";

const street = worlds + "engines/street/";
// Public barrels hide these dependencies from the direct import scan.
export const regressions: [RegExp, string][] = [
  [/^(schemas|skills\/noopolis-simulation\/references)\/noopolis\.design\.v1\.schema\.json$/, "scripts/design-schema.test.ts"],
  [/\/(berlin-landmark-fernsehturm(?:-\w+)?|skin-berlin-landmarks|city-backdrop-landmarks)\.ts$/, street + "three/city-backdrop-landmarks.test.ts"],
  [/\/shared\/layout\/(plan-furnish(?:-\w+)?|kit-furnish|kit-use|interior-kit|home-screen|home-windows|city-floors)\.ts$/,
    street + "layout/city-floors.test.ts"],
  [/\/(projects|world-starts|city-layout|building-layout|live-anchors|live-routines|street-paths(?:-context)?|street-pedestrian-navigation|indoor-navigation)\.ts$/,
    street + "layout/indoor-navigation.test.ts"],
];

// Small checks for data loaded at runtime, indirect changes and slow scenarios.
// These are smoke tests. They cannot establish pixel agreement or frame rates.
export const smoke: [RegExp, string][] = [
  [/^packages\/registry\/skins\//, src + "simulation/catalog/skin-compile.test.ts"],
  [/^packages\/registry\/|\/registry\.json$/, "scripts/registry.test.ts"],
  [/^packages\/ui\/.*\.css$/, "packages/ui/src/tokens/colors.test.ts"],
  [/^packages\/ui\//, "packages/ui/src/foundations/theme.test.ts"],
  [/^packages\/model\//, "packages/model/src/export/project-export.test.ts"],
  [/^packages\/noopolis\//, "packages/noopolis/scripts/cli-graph.test.ts"],
  [/^packages\/builder\/styles\//, builder + "styles/stylesheets.test.ts"],
  [/\/world-link(?:-seek)?(?:\.test)?\.ts$/, live + "live-seek-rules.test.ts"],
  [/\/whatif-(?:branch|market)\.test\.ts$/, src + "simulation/scenarios/whatif-plan.test.ts"],
  [/\/branch-arm-passing\.test\.ts$/, live + "branch-passing.test.ts"],
  [/\/branch-(?:arm-(?:fork|sales)|live-money)(?:\.test)?\.ts$/, live + "branch-sales.test.ts"],
  [/live-wasm|browser-(?:engine|walking)-payload|session-compile/, src + "simulation/scenarios/live-wasm-smoke.test.ts"],
  [/library-reading|workbench\/library\//, src + "workbench/library/library.test.ts"],
  [/city-tour/, worlds + "engines/street/view/city-tour-shots.test.ts"],
  [/public-transport/, src + "workbench/editor/public-transport.test.ts"],
  [/roof/, worlds + "engines/street/layout/city-map-roofs.test.ts"],
  [/cycle-rush|cycle-link/, live + "live-cycle-links.test.ts"],
  [/skin[s-]|skinswap/, src + "simulation/catalog/skin-compile.test.ts"],
  [/\/simulation\/|\/workbench\/timeline\/|replay|clock/, live + "live-population-seek.test.ts"],
  [/pedestrian|walker|crowd|street-walk/, worlds + "engines/street/layout/street-walk-pace.test.ts"],
  [/traffic|transit/, worlds + "engines/street/layout/city-traffic-demand.test.ts"],
  [/\/worlds\/.*\/layout\//, worlds + "shared/layout/footprint-plan.test.ts"],
  [/\/worlds\/|render-snapshot|\/__snapshots__\//, worlds + "shared/three/scene-material.test.ts"],
  [/^packages\/builder\//, src + "app/shell-skeleton.test.ts"],
  [/^website\//, "scripts/website-builder-assets.test.ts"],
  [/^\.dependency-cruiser/, "scripts/dependency-rules.test.ts"],
  [/^(scripts\/|vitest\.|package\.json|pnpm-|tsconfig|\.github\/)/, "scripts/test-plan.test.ts"],
];

export interface TestFile { file: string; fast: boolean; source: string }

const stem = (file: string) => file.replace(/(?:-browser)?(?:\.test)?\.[jt]sx?$/, "");

// Follow direct imports only. Recursive imports through the worlds barrel turn a
// single camera edit into 100+ files. verify:fast covers the transitive graph.
export function testPlan(changes: string[], tests: TestFile[]) {
  const bySource = new Map<string, Set<string>>();
  const fast = new Set<string>(), mixed = new Set<string>();
  const scenarios = new Set(affectedScenarios(changes));
  const selected = new Set<string>(), deferred = new Set<string>();
  for (const { file, source, fast: quick } of tests) {
    if (quick) fast.add(file);
    else if (scenarios.has(file)) deferred.add(file);
    if (quick && (file.startsWith("packages/") || file.startsWith("website/")) && /NOOPOLIS_PLAYWRIGHT|launchChrome/.test(source)) mixed.add(file);
    const add = (key: string) => {
      if (!bySource.has(key)) bySource.set(key, new Set());
      bySource.get(key)!.add(file);
    };
    add(stem(file));
    for (const { fileName } of ts.preProcessFile(source, true, true).importedFiles)
      if (fileName.startsWith(".")) add(stem(path.join(path.dirname(file), fileName)));
  }

  const fallback = new Map<string, string>(), uncovered: string[] = [];
  for (const file of changes) {
    const matches = bySource.get(stem(file)) ?? [];
    let direct = false;
    for (const test of matches) {
      if (fast.has(test)) { selected.add(test); direct = true; }
      if (!fast.has(test) || mixed.has(test)) deferred.add(test);
    }
    const extra = regressions.find(([pattern, test]) => pattern.test(file) && fast.has(test))?.[1];
    if (extra) selected.add(extra);
    if (direct || /\.(md|mdx)$/.test(file)) continue;
    const check = smoke.find(([pattern]) => pattern.test(file))?.[1];
    if (check && fast.has(check)) { selected.add(check); if (!extra) fallback.set(file, check); }
    else if (!extra) uncovered.push(file);
  }
  return { selected: [...selected].sort(), deferred: [...deferred].sort(), fallback, uncovered };
}
