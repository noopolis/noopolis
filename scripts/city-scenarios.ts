// Shared by the fast config, CI preplan (Node only) and local test selection.
// Direct imports miss registry inputs, public barrels and the bundled engine.
const builder = "packages/builder/";
const scripts = builder + "scripts/";
const simulation = builder + "src/simulation/";
const live = simulation + "live/";
const cities = simulation + "cities/";

const whatIf = simulation + "scenarios/whatif-branch.test.ts";
const seek = simulation + "scenarios/world-link-seek.test.ts";
const passing = scripts + "branch-arm-passing.test.ts";
const money = [scripts + "branch-arm-fork.test.ts", scripts + "branch-arm-sales.test.ts"];
const cafe = [...money, passing];
const branches = [...cafe, whatIf];
export const cityScenarios = [...branches, seek];

// Only the long replays move out of fast. Shorter real-engine checks still run there.
const inputs: [directory: string, files: string[], tests: string[]][] = [
  [live, ["live-engine.ts", "engine-payload.ts", "browser-engine-payload.json", "session-compile.ts", "live-input.ts", "live-design.ts"], cityScenarios],
  ["packages/model/src/export/", ["project-export.ts"], cityScenarios],
  [live, ["branch-arms.ts", "branch-client.ts", "branch-compare.ts", "branch-input.ts", "branch-plan.ts", "branch-trace.ts"], branches],
  ["packages/registry/societies/scene-brewed-awakening/", ["entry.json", "project.json"], branches],
  [scripts, ["branch-arm-test-support.ts", "branch-arm-worker.ts"], cafe],
  [scripts, ["branch-arm-sales.ts", "branch-live-money.ts", "society-use.ts", "society-wages.ts", "society-world.ts"], money],
  [live, ["branch-sales.ts"], money],
  [builder + "src/workbench/shared/", ["branch-workers.ts"], money],
  ["packages/model/src/bundles/", ["bank.ts", "banking.ts", "banking-bundles.ts", "payments.ts", "place-money.ts"], money],
  [live, ["branch-passing.ts", "live-walk-links.ts"], [passing]],
  [builder + "src/workbench/inspector/", ["branch-primary.ts"], [passing]],
  [live, ["world-link.ts", "live-runtime.ts", "live-population-seek.ts", "live-seek-decisions.ts"], [seek]],
  [live, ["live-civic.ts", "live-goals.ts", "live-routines.ts"], [whatIf]],
  [cities, ["amsterdam-society.ts", "amsterdam-places.ts", "amsterdam-residents.ts"], [whatIf, seek]],
  [cities, ["berlin-society.ts", "berlin-places.ts", "berlin-residents.ts"], [seek]],
  [cities, ["buenos-aires-almagro-society.ts"], [whatIf]],
];

export function affectedScenarios(paths: readonly string[]): string[] {
  const changed = new Set(paths);
  const selected = new Set(cityScenarios.filter(file => changed.has(file)));
  for (const [dir, files, tests] of inputs) {
    if (files.some(file => changed.has(dir + file))) for (const test of tests) selected.add(test);
  }
  return [...selected];
}
