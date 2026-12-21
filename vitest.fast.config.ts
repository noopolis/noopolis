import { configDefaults, defineConfig, type TestProjectInlineConfiguration } from "vitest/config";
import { project } from "./vitest.shared.ts";

// The fast tier pull requests and main run: every unit test that starts no browser and boots no whole city, in about
// a minute. The nightly run (full.yml) runs functional browser tests and golden renders; dedicated performance
// benchmarks are opt-in only (NOOPOLIS_BENCHMARKS=1) and never run by default.
// A file that took over 10 s in a fast run, or 5 s in a full run, or that needs a build, is listed here
// and runs only nightly; so do the builder's serial tests (`serialTests`) and every `-browser` test.
export const nightlyOnly = [
  "packages/builder/src/worlds/engines/street/view/city-moments-session.test.ts",
  "packages/builder/scripts/city-verify.test.ts",
  "packages/builder/src/worlds/engines/street/three/landmark-walls-cities.test.ts",
  "packages/builder/src/simulation/cities/amsterdam-day.test.ts",
  "packages/builder/src/simulation/catalog/amsterdam-society.test.ts",
  "packages/builder/src/simulation/cities/amsterdam-transplant.test.ts",
  "packages/builder/src/simulation/cities/athens-society.test.ts",
  "packages/builder/src/simulation/cities/berlin-society.test.ts",
  "packages/builder/src/simulation/catalog/corridor-behavior.test.ts",
  "packages/builder/src/simulation/catalog/cycle-rush.test.ts",
  "packages/builder/src/simulation/catalog/organization-removal.test.ts",
  "packages/builder/src/simulation/cities/paris-society.test.ts",
  "packages/builder/src/simulation/cities/pompeii-society.test.ts",
  "packages/builder/src/simulation/catalog/projects.test.ts",
  "packages/builder/src/simulation/catalog/real-place-remakes.test.ts",
  "packages/builder/src/simulation/catalog/skins-and-behavior.test.ts",
  "packages/builder/src/simulation/catalog/skins-swap-1.test.ts",
  "packages/builder/src/simulation/catalog/skins-swap-2.test.ts",
  "packages/builder/src/simulation/catalog/skins-swap-3.test.ts",
  "packages/builder/src/simulation/catalog/skins-swap-4.test.ts",
  "packages/builder/src/simulation/catalog/skins-swap-5.test.ts",
  "packages/builder/src/simulation/catalog/skins-swap-6.test.ts",
  "packages/builder/src/simulation/catalog/skins-swap-7.test.ts",
  "packages/builder/src/simulation/catalog/skins-swap-8.test.ts",
  "packages/builder/src/simulation/catalog/tokyo-society.test.ts",
  "packages/builder/src/simulation/scenarios/export-checks.test.ts",
  "packages/builder/src/workbench/shared/scripted-export.test.ts",
  "packages/builder/src/simulation/scenarios/live-goals.test.ts",
  "packages/builder/src/simulation/scenarios/live-population.test.ts",
  "packages/builder/src/simulation/scenarios/live-rhythm.test.ts",
  "packages/builder/src/simulation/scenarios/live-session.test.ts",
  "packages/builder/src/simulation/scenarios/world-link.test.ts",
  "packages/builder/scripts/world-link-memory.test.ts",
  "packages/builder/src/simulation/scenarios/live-wasm.test.ts",
  "packages/builder/src/simulation/scenarios/new-society-commute.test.ts",
  "packages/builder/src/simulation/scenarios/session-compile.test.ts",
  "packages/builder/src/simulation/scenarios/summit-worlds.test.ts",
  "packages/builder/src/simulation/scenarios/city-environment.test.ts",
  "packages/builder/src/simulation/scenarios/civic-content.test.ts",
  "packages/builder/src/simulation/world/climate-weather.test.ts",
  "packages/builder/src/simulation/scenarios/daily-routines.test.ts",
  "packages/builder/src/simulation/scenarios/world-activities.test.ts",
  "packages/builder/src/simulation/scenarios/world-leisure.test.ts",
  "packages/builder/src/simulation/scenarios/world-population-native.test.ts",
  "packages/builder/src/workbench/timeline/live-speed.test.ts",
  "packages/builder/src/worlds/engines/street/layout/amsterdam-morphology.test.ts",
  "packages/builder/src/worlds/engines/street/layout/berlin-landmark-fernsehturm.test.ts",
  "packages/builder/src/worlds/engines/street/layout/centraal-station-metrics.test.ts",
  "packages/builder/src/worlds/engines/street/layout/city-map-layout.test.ts",
  "packages/builder/src/worlds/engines/street/layout/city-map-settled.test.ts",
  "packages/builder/src/worlds/engines/street/layout/city-map-sidewalks.test.ts",
  "packages/builder/src/worlds/engines/street/layout/city-map-square-spots.test.ts",
  "packages/builder/src/worlds/engines/street/layout/city-map-squares.test.ts",
  "packages/builder/src/worlds/engines/street/layout/city-map-underground.test.ts",
  "packages/builder/src/worlds/engines/street/layout/city-mode-share.test.ts",
  "packages/builder/src/worlds/engines/street/layout/city-stop-placement.test.ts",
  "packages/builder/src/worlds/engines/street/layout/city-tram-rails.test.ts",
  "packages/builder/src/worlds/engines/street/layout/city-tram-track.test.ts",
  "packages/builder/src/worlds/engines/street/layout/city-transit-elevation.test.ts",
  "packages/builder/src/worlds/engines/street/layout/florence-transit.test.ts",
  "packages/builder/src/worlds/engines/street/layout/org-buildings.test.ts",
  "packages/builder/src/worlds/engines/street/layout/paris-landmark-eiffel.test.ts",
  "packages/builder/src/worlds/engines/street/layout/street-pedestrian-navigation.test.ts",
  "packages/builder/src/worlds/engines/street/layout/tokyo-landmark-station.test.ts",
  "packages/builder/src/worlds/engines/street/three/city-backdrop.test.ts",
  "packages/builder/src/worlds/engines/street/three/amsterdam-golden-*.test.ts",
  "packages/builder/src/worlds/engines/street/three/city-junction-audit.test.ts",
  "packages/builder/src/worlds/engines/street/three/city-rail-height.test.ts",
  "packages/builder/src/worlds/engines/street/three/city-road-junctions.test.ts",
  "packages/builder/src/worlds/engines/street/three/street-movement-morning.test.ts",
  "packages/builder/src/worlds/engines/street/view/street-detours.test.ts",
  "packages/builder/src/worlds/engines/street/view/street-squares-day.test.ts",
  "packages/builder/src/worlds/engines/street/view/street-walkers-sidewalks.test.ts",
  "packages/builder/src/worlds/engines/street/view/walker-jams.test.ts",
  "packages/noopolis/scripts/folder-package.test.ts",
  "packages/noopolis/server/composed-run-slice2.test.ts",
  "packages/noopolis/server/create.test.ts",
  "packages/noopolis/server/live-run-probes.test.ts",
  "packages/noopolis/server/native-parking.test.ts",
  "packages/noopolis/server/node-load.test.ts",
  "packages/noopolis/server/world-sidecars-workspace.test.ts",
];

const offTier = (pkg: string): string[] => ["**/*-browser.test.{js,ts}", ...nightlyOnly.flatMap((file) =>
  file.startsWith(`packages/${pkg}/`) ? [file.slice(`packages/${pkg}/`.length)] : [])];

const fast = (pkg: string): TestProjectInlineConfiguration => ({
  extends: `./packages/${pkg}/vitest.config.ts`,
  root: `./packages/${pkg}`,
  test: { exclude: offTier(pkg) },
});

export default defineConfig({
  test: {
    sequence: { hooks: "list" },
    projects: [
      fast("model"),
      fast("ui"),
      fast("builder"),
      fast("noopolis"),
      project({
        test: {
          name: "website",
          include: ["website/{src,scripts}/**/*.test.{js,ts}"],
          exclude: [
            ...configDefaults.exclude,
            "**/*-browser.test.{js,ts}",
            ...nightlyOnly.filter((file) => file.startsWith("website/")),
          ],
        },
      }),
      project({ test: { name: "repo", include: ["scripts/**/*.test.{js,ts}"], exclude: [...configDefaults.exclude] } }),
    ],
  },
});
