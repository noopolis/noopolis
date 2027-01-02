// Shared by the fast config, CI preplan (Node only) and local test selection.
// Direct imports miss registry inputs, public barrels and the bundled engine.
const builder = "packages/builder/";
const scripts = builder + "scripts/";
const simulation = builder + "src/simulation/";
const live = simulation + "live/";
const cities = simulation + "cities/";
const registry = "packages/registry/";

const whatIf = ["branch", "market"].map(name => simulation + "scenarios/whatif-" + name + ".test.ts");
const seek = simulation + "scenarios/world-link-seek.test.ts";
const passing = scripts + "branch-arm-passing.test.ts";
const money = [scripts + "branch-arm-fork.test.ts", scripts + "branch-arm-sales.test.ts"];
const cafe = [...money, passing];
const branches = [...cafe, ...whatIf];
export const cityScenarios = [...branches, seek];

// Seconds on a GitHub runner, to share the long files out over machines. A file without an entry counts as 120.
export const longTestSeconds: Readonly<Record<string, number>> = {
  [whatIf[0]!]: 270,
  [whatIf[1]!]: 360,
  [seek]: 50,
  [passing]: 45,
  [money[0]!]: 120,
  [money[1]!]: 170,
  [builder + "src/worlds/engines/street/view/street-squares-day.test.ts"]: 1000,
  [simulation + "scenarios/live-wasm.test.ts"]: 500,
  [simulation + "scenarios/opening-hours.test.ts"]: 450,
  [simulation + "catalog/cycle-rush.test.ts"]: 330,
  [simulation + "cities/amsterdam-day.test.ts"]: 250,
};

// Directory prefixes covering all registry data, societies, maps, populations,
// behaviors, layouts, skins, loaders, weather, and core model compilation.
const prefixes: [prefix: string, tests: string[]][] = [
  [registry + "societies/scene-brewed-awakening/", branches],
  [registry + "teams/brewed-awakening/", branches],
  [registry + "populations/berlin-alexanderplatz/", branches],
  [registry + "societies/buenos-aires-almagro/", whatIf],
  [registry + "cities/buenos-aires-almagro/", whatIf],
  [registry + "layouts/buenos-aires-almagro/", whatIf],
  [registry + "populations/buenos-aires-almagro/", whatIf],
  [registry + "skins/city/", whatIf],
  [registry + "cities/amsterdam/", [...whatIf, seek]],
  [registry + "societies/amsterdam/", [...whatIf, seek]],
  [registry + "layouts/amsterdam/", [...whatIf, seek]],
  [registry + "populations/amsterdam-centre/", [...whatIf, seek]],
  [registry + "behaviors/amsterdam-cycle/", [...whatIf, seek]],
  [registry + "skins/amsterdam/", [...whatIf, seek]],
  [registry + "cities/berlin/", cityScenarios],
  [registry + "layouts/berlin/", cityScenarios],
  [registry + "skins/berlin/", cityScenarios],
  [registry + "societies/berlin/", [seek]],
  [registry + "populations/berlin-mitte/", [seek]],
  [registry + "behaviors/modern-city/", cityScenarios],
  [simulation + "catalog/", branches],
  [simulation + "world/", [...whatIf, seek]],
  ["packages/model/src/civics/", branches],
  ["packages/model/src/export/", cityScenarios],
  ["packages/model/src/project/", cityScenarios],
];

// Only the long replays move out of fast. Shorter real-engine checks still run there.
const inputs: [directory: string, files: string[], tests: string[]][] = [
  [live, ["live-engine.ts", "engine-payload.ts", "browser-engine-payload.json", "browser-walking-payload.json", "session-compile.ts", "live-input.ts", "live-design.ts"], cityScenarios],
  [builder + "src/worlds/engines/street/layout/", ["city-map-layout.ts"], [simulation + "scenarios/session-compile.test.ts"]],
  [live, ["branch-arms.ts", "branch-client.ts", "branch-compare.ts", "branch-input.ts", "branch-plan.ts", "branch-trace.ts"], branches],
  [scripts, ["marketplace.js", "marketplace-source.js", "marketplace-picks.js"], branches],
  [scripts, ["branch-arm-test-support.ts", "branch-arm-worker.ts"], cafe],
  [scripts, ["branch-arm-sales.ts", "branch-live-money.ts", "society-use.ts", "society-wages.ts", "society-world.ts"], money],
  [live, ["branch-sales.ts"], money],
  [builder + "src/workbench/shared/", ["branch-workers.ts"], money],
  ["packages/model/src/bundles/", ["bank.ts", "banking.ts", "banking-bundles.ts", "payments.ts", "place-money.ts"], money],
  [live, ["branch-passing.ts", "live-walk-links.ts"], [passing]],
  [builder + "src/workbench/inspector/", ["branch-primary.ts"], [passing]],
  [simulation + "scenarios/", ["whatif-test-support.ts"], whatIf],
  [live, ["world-link.ts", "live-runtime.ts", "live-population-seek.ts", "live-seek-decisions.ts", "live-atmosphere.ts"], [seek]],
  [live, ["live-civic.ts", "live-goals.ts", "live-routines.ts"], whatIf],
  [cities, ["amsterdam-society.ts", "amsterdam-places.ts", "amsterdam-residents.ts"], [...whatIf, seek]],
  [cities, ["berlin-society.ts", "berlin-places.ts", "berlin-residents.ts"], [seek]],
  [cities, ["buenos-aires-almagro-society.ts"], whatIf],
];

export function affectedScenarios(paths: readonly string[]): string[] {
  const changed = new Set(paths);
  const selected = new Set(cityScenarios.filter(file => changed.has(file)));
  const nonTests = paths.filter(file => !/\.test\.[jt]s$/.test(file));
  for (const [prefix, tests] of prefixes) {
    if (nonTests.some(file => file.startsWith(prefix))) for (const test of tests) selected.add(test);
  }
  for (const [dir, files, tests] of inputs) {
    if (files.some(file => changed.has(dir + file))) for (const test of tests) selected.add(test);
  }
  return [...selected];
}
