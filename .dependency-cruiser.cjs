// Run with `pnpm lint:deps`. Every rule is an error; `pnpm verify` runs it.
const SRC = "^packages/builder/src/";

// Builder feature folders, lowest layer first. A folder imports only folders before it.
const LAYERS = ["worlds", "simulation", "workbench/shared", "workbench", "app"];
// simulation/ features, lowest first: each imports only the ones before it, through their barrels. Tests follow
// the order too, so no two features import each other; scenarios/ holds the tests that run several together.
const SIMULATION = ["live", "export", "world", "summit", "cities", "catalog", "scenarios"];
// workbench/shared/ is a layer of its own below the workbench features.
const layerPath = (folder) => (folder === "workbench" ? `${SRC}workbench/(?!shared/)` : `${SRC}${folder}/`);
// A folder's public entry: its index barrel, or for simulation/ and workbench/ each feature's own barrel.
const BARRELS = [`${SRC}[^/]+/index\\.ts$`, `${SRC}(simulation|workbench)/[^/]+/index\\.ts$`];

const TEST = "\\.test\\.[jt]s$";
// Tests and the helpers only tests import (named *-test-support.ts).
const TEST_SUPPORT = "-test-support\\.ts$";
const TEST_CODE = [TEST, TEST_SUPPORT];
// The scripts src/ may import: the browser test drivers and the clearance checker, which import nothing from src/,
// and the Node registry reader behind #registry (marketplace.js), which reaches only below simulation/catalog.
const LEAF_SCRIPTS = "^packages/builder/scripts/([a-z-]+-driver\\.ts|verify-clearance\\.mjs)$";
const REGISTRY_READER = "^packages/builder/scripts/marketplace(-source|-picks)?\\.js$";
// Files that run on their own rather than being imported.
const ENTRY_POINTS = [
  `${SRC}app/entry\\.ts$`, // index.html
  `${SRC}simulation/live/live-(runtime|input)\\.ts$`, // bundled into the live engine worker by scripts/build-browser-engines.ts
  `${SRC}simulation/live/session-compile-worker\\.ts$`, // started by session-compiler.ts with new Worker(new URL(...))
  `${SRC}simulation/live/session-record-worker\\.ts$`, // started by session-recorder.ts with new Worker(new URL(...))
  "^packages/builder/scripts/mind-session-worker\\.ts$", // one worker per society, started when a mind run opens
  `${SRC}simulation/(live/engine|export/check)-payload-browser\\.ts$`, // #engine-payload and #check-payload under the browser condition
  "^packages/model/src/export/export-payload-browser\\.ts$", // #export-payload under the browser condition
  `${SRC}worlds/engines/street/layout/city-maps-browser\\.ts$`, // #city-maps under the browser condition
  `${SRC}worlds/engines/street/layout/city-landmark-builders-browser\\.ts$`, // #city-landmark-builders and #load-city-landmarks under the browser condition
  `${SRC}worlds/engines/street/layout/city-map-patches-browser\\.ts$`, // #city-map-patches under the browser condition
  `${SRC}worlds/engines/street/layout/ancient-painting-kit-worker\\.ts$`, // painting provider resolved by the Vite worker plugin
  `${SRC}worlds/shared/three/body-files-browser\\.ts$`, // #body-models under the browser condition
  `${SRC}worlds/shared/three/person-files-browser\\.ts$`, // #person-characters under the browser condition
  `${SRC}worlds/shared/three/venue-files-browser\\.ts$`, // #venue-models under the browser condition
  `${SRC}worlds/shared/three/library/files-browser\\.ts$`, // #library-people under the browser condition
  `${SRC}worlds/shared/three/heads/files-browser\\.ts$`, // #real-heads under the browser condition
  `${SRC}worlds/shared/three/landmark-files-browser\\.ts$`, // #landmark-models under the browser condition
  `${SRC}worlds/engines/street/three/stone-files-browser\\.ts$`, // #colosseum-stones under the browser condition
  `${SRC}.+/[a-z0-9-]+-test-support\\.ts$`, // helpers and fixtures the tests of one folder share
  "^packages/noopolis/exports/", // copied into exported projects as text
  "^packages/model/src/(folder/)?index\\.ts$", // the package entries; other workspaces load the built dist/
  "^packages/model/src/[a-z]+/[a-z]+-test-support\\.ts$", // fixtures the model tests share
  "^packages/ui/src/.+-test-support\\.ts$", // helpers the design system's tests share
  "^packages/builder/gallery/main\\.tsx$", // the design system sample page (pnpm --filter @noopolis/builder gallery)
  "^packages/model/scripts/[^/]+\\.ts$", // payload generator and the tool filter it bundles
  "^packages/noopolis/bin/",
  "^packages/noopolis/server/[a-z-]+-test-support\\.ts$", // helpers shared by the live-run server tests
  "^packages/noopolis/e2e/[^/]+\\.ts$", // helpers shared by the launcher browser tests
  "^packages/builder/scripts/[^/]+\\.(mjs|ts)$", // command-line tools, test drivers and harness files copied into exports
  "^packages/builder/blender/.+\\.mjs$", // offline Blender asset texture generators
  "^scripts/(generated-setup|test-focus|candidate|verify|design-schema|manage-skills|pages-release-marker|ci-plan|ci-ffmpeg|commit-policy|summarize-nightly|run-nightly-shard|shard-times|vitest-software-gl)\\.ts$", // repo commands; install.mjs and uninstall.mjs load manage-skills
  "^packages/model/scripts/interaction-controls/(access|turns|middle|reuse|rhythm|requests|plans|pace|meals|handling|exchanges|details|wording|question-access|speech-places)\\.ts$", // commands for the interaction reference samples
  "^packages/noopolis/scripts/interaction-(timeline|review|history|length|replies|mutations|texts|overheard|groceries|audience|replay|observe|decisions|compare)\\.ts$", // local recording review commands
  "^packages/noopolis/scripts/(check-simulation|agent-smoke|life-record|voice-sheet)\\.ts$", // the skill's check, the agent smoke run, the saved records and the voice sheets of private lives, run with node
  "(^|/)[^/]+\\.config\\.(js|mjs|cjs|ts)$",
  "^website/src/content\\.config\\.ts$",
  "^website/src/(data|scripts)/[^/]+\\.ts$",
  TEST,
];
// Copied into an exported project, where these siblings exist.
const EXPORTED_RUNTIME = ["^packages/builder/scripts/(play-session|project-wiring)\\.mjs$", "^packages/noopolis/exports/"];
const PRODUCTION = ["^packages/model/src/", "^packages/builder/src/", "^packages/noopolis/(bin|server|exports)/", "^website/src/"];

// worlds/ is one folder with two public entries. Inside it, layout/ is pure geometry, three/ builds meshes
// and draws them, view/ is the DOM side, engines never reach each other and shared/ serves every engine.
const WORLDS = `${SRC}worlds/`;
// The one-time OpenStreetMap bake reads and writes the city map format (scripts/city-map-bake.ts, docs/cities.md),
// the roof bake (scripts/city-roofs-*.ts) fits the 3D roof model to it, and the city verifier
// (scripts/city-verify-checks.ts) measures what the layout makes of it. The drift checks
// also need the exact per-house buffers, which are private to the renderer.
const MAP_BAKE = "^packages/builder/scripts/(city-(map-bake[^/]*|map-dem|map-settle(-pages)?|map-overview|map-tags|map-generate-[a-z0-9-]+|map-blocks-[a-z0-9-]+|roofs-[a-z.-]+|facades-[a-z.-]+|transit-bake[^/]*|transit-timetables|transit-timetable-types|traffic-bake|verify-(checks|data-diff)|drift-(mesh(\\.test)?|scan|walls))|crowd-flow-shots)\\.ts$";
const WORLD_ENTRIES = `${WORLDS}(contract/index\\.ts|manifest\\.ts)$`;
// The folders inside worlds/, and their facades: each one's index.ts, and for an engine also layout/index.ts, so code
// that reads an engine's geometry never loads its meshes.
const WORLD_UNIT = "(core|host|contract|scenarios|shared/[^/]+|engines/[^/]+)";
const WORLD_FACADES = `${WORLDS}(core|host|shared/[^/]+|engines/[^/]+|engines/[^/]+/layout)/index\\.ts$`;
const LAYOUT = `${WORLDS}(engines/[^/]+|shared)/layout/`;
// Meshes and three.js renderers: an engine's three/ folder and the pieces two engines share in shared/three/.
const THREE = `${WORLDS}(engines/[^/]+|shared)/three/`;
const THREE_JS = "(^|/)node_modules/three/";
const DOM_MODULES = [`${SRC}(simulation|workbench|app)/`, "(^|/)packages/ui/src/", "(^|/)node_modules/(react|react-dom|wouter)/"];
// three/ may read @noopolis/ui palettes; the layers above worlds and React stay out.
const ABOVE_WORLDS = [`${SRC}(simulation|workbench|app)/`, "(^|/)node_modules/(react|react-dom|wouter)/"];
// worlds/ folders, lowest first, tests included: each imports only the ones before it, so no two import each other.
// core/ holds the types and frame reading every engine shares, contract/ the facade other folders use, manifest
// the files at the worlds/ root, scenarios/ the tests that run two engines together.
const WORLD_LAYERS = ["core", "shared", "engines", "host", "contract", "manifest", "scenarios"];
const worldLayerPath = (layer) => (layer === "manifest" ? `${WORLDS}[^/]+$` : `${WORLDS}${layer}/`);
const worldLayerRules = WORLD_LAYERS.slice(0, -1).map((layer, index) => ({
  name: "worlds-" + layer,
  comment: `worlds/${layer} imports only the worlds folders listed before it in WORLD_LAYERS, tests included.`,
  severity: "error",
  from: { path: worldLayerPath(layer) },
  to: { path: WORLD_LAYERS.slice(index + 1).map(worldLayerPath) },
}));
const worldRules = [
  {
    name: "worlds-facades",
    comment: "Inside worlds/, a folder reaches another only through its facade, tests also through its test helpers.",
    severity: "error",
    from: { path: `${WORLDS}${WORLD_UNIT}/` },
    to: { path: WORLDS, pathNot: [`${WORLDS}$1/`, WORLD_FACADES, WORLD_ENTRIES, TEST_SUPPORT] },
  },
  {
    name: "worlds-root-facades",
    comment: "The files at the worlds/ root reach its folders only through their facades.",
    severity: "error",
    from: { path: `${WORLDS}[^/]+$` },
    to: { path: `${WORLDS}.+/`, pathNot: [WORLD_FACADES, WORLD_ENTRIES, TEST_SUPPORT] },
  },
  {
    name: "worlds-through-entries",
    comment: "Outside worlds/, code reaches it only through worlds/contract/index.ts and worlds/manifest.ts. The map bake writes the file format the real-city layout reads.",
    severity: "error",
    from: { pathNot: [WORLDS, MAP_BAKE] },
    to: { path: WORLDS, pathNot: WORLD_ENTRIES },
  },
  {
    name: "layout-is-pure",
    comment: "layout/ is geometry: no meshes or drawing (three/, view/, host/, the manifest, three.js) and no DOM modules. ESLint bans DOM globals there.",
    severity: "error",
    from: { path: LAYOUT, pathNot: TEST_CODE },
    to: { path: [`${WORLDS}(engines/[^/]+|shared)/(three|view)/`, `${WORLDS}host/`, `${WORLDS}manifest\\.ts$`, THREE_JS, ...DOM_MODULES] },
  },
  {
    name: "session-reads-layout",
    comment: "The live session, the world builder and the CLI read street layout alone: nothing they reach draws or touches three.js.",
    severity: "error",
    from: { path: ["^packages/builder/src/simulation/", "^packages/noopolis/(bin|server)/"], pathNot: TEST_CODE },
    to: { path: [THREE, `${WORLDS}(engines/[^/]+|shared)/view/`, `${WORLDS}(host/|manifest\\.ts$)`, THREE_JS], reachable: true },
  },
  {
    name: "three-below-view",
    comment: "three/ builds meshes and draws them from layout/; the DOM side in view/ uses it, never the reverse.",
    severity: "error",
    from: { path: THREE, pathNot: TEST_CODE },
    to: { path: [`${WORLDS}(engines/[^/]+|shared)/view/`, `${WORLDS}host/`, `${WORLDS}manifest\\.ts$`, ...ABOVE_WORLDS] },
  },
  {
    name: "three-inside-worlds",
    comment: "Only the three/ folders under worlds/ import three.js; everything else uses the engines they build.",
    severity: "error",
    from: { pathNot: THREE },
    to: { path: THREE_JS },
  },
  {
    name: "engines-stand-alone",
    comment: "An engine never imports another engine; what two engines need lives in shared/.",
    severity: "error",
    from: { path: `${WORLDS}engines/([^/]+)/` },
    to: { path: `${WORLDS}engines/`, pathNot: `${WORLDS}engines/$1/` },
  },
  {
    name: "host-gets-engines",
    comment: "The host mounts the engines the manifest hands it and imports none.",
    severity: "error",
    from: { path: `${WORLDS}host/`, pathNot: TEST_CODE },
    to: { path: `${WORLDS}engines/` },
  },
];

const layerRules = LAYERS.slice(0, -1).map((folder, index) => ({
  name: "layer-" + folder,
  comment: `${folder} imports only the folders listed before it in LAYERS.`,
  severity: "error",
  from: { path: layerPath(folder), pathNot: TEST_CODE },
  to: { path: LAYERS.slice(index + 1).map(layerPath) },
}));

const simulationRules = SIMULATION.slice(0, -1).map((feature, index) => ({
  name: "simulation-" + feature,
  comment: `simulation/${feature} imports only the simulation features listed before it in SIMULATION.`,
  severity: "error",
  from: { path: `${SRC}simulation/${feature}/` },
  to: { path: `${SRC}simulation/(${SIMULATION.slice(index + 1).join("|")})/` },
}));

const nestedRules = [
  {
    name: "no-jsx-behind-node",
    comment: "Plain Node loads simulation/ and worlds/ behind the CLI server and cannot compile JSX.",
    severity: "error",
    from: { path: `${SRC}(simulation|worlds)/`, pathNot: TEST_CODE },
    to: { path: ["\\.tsx$", "(^|/)packages/ui/src/react\\.ts$"] },
  },
  {
    name: "nested-barrels",
    comment: "Inside simulation/ and workbench/, a feature reaches another only through its index.ts, tests also through its test helpers. Tests in simulation/scenarios/ reach any file.",
    severity: "error",
    from: { path: `${SRC}(simulation|workbench)/([^/]+)/`, pathNot: `${SRC}simulation/scenarios/` },
    to: { path: `${SRC}$1/`, pathNot: [`${SRC}$1/$2/`, `${SRC}$1/[^/]+/index\\.ts$`, TEST_SUPPORT] },
  },
  {
    name: "not-own-barrel",
    comment: "Files import their own folder directly, never through its barrel, so a barrel never sits in a loop with a file it lists.",
    severity: "error",
    from: { path: `${SRC}(worlds/${WORLD_UNIT.slice(1, -1).replaceAll("|", "|worlds/")}|(?:simulation|workbench)/[^/]+)/` },
    to: { path: `${SRC}$1/(layout/)?index\\.ts$` },
  },
  {
    name: "workbench-features-apart",
    comment: "Workbench features never import each other; what two of them need lives in workbench/shared/.",
    severity: "error",
    from: { path: `${SRC}workbench/([^/]+)/`, pathNot: [`${SRC}workbench/shared/`, TEST] },
    to: { path: `${SRC}workbench/`, pathNot: [`${SRC}workbench/$1/`, `${SRC}workbench/shared/`] },
  },
];

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    { name: "no-circular", severity: "error", from: {}, to: { circular: true } },
    {
      name: "no-orphans",
      comment: "A module nothing imports and that imports nothing is dead.",
      severity: "error",
      from: { orphan: true, pathNot: [...ENTRY_POINTS, "\\.d\\.ts$", "\\.json$"] },
      to: {},
    },
    {
      name: "no-unused",
      comment: "Every module is reachable from an entry point or the module a test covers.",
      severity: "error",
      from: { path: ENTRY_POINTS.filter((p) => p !== TEST), pathNot: TEST },
      to: { path: "^(packages|scripts|website)/", pathNot: [...ENTRY_POINTS, "\\.json$"], reachable: false },
    },
    {
      name: "no-unresolvable",
      severity: "error",
      from: { pathNot: EXPORTED_RUNTIME },
      to: { couldNotResolve: true, pathNot: "^astro:" }, // Astro virtual modules
    },
    {
      name: "not-to-dev-dep",
      comment: "Shipped code may not rely on a devDependency.",
      severity: "error",
      from: { path: PRODUCTION, pathNot: [...TEST_CODE, "^packages/noopolis/bin/start\\.ts$"] },
      to: { dependencyTypes: ["npm-dev"], dependencyTypesNot: ["type-only"] },
    },
    {
      name: "no-deep-workspace-import",
      comment: "Reach another workspace through its package name and package.json exports, never by relative path.",
      severity: "error",
      from: { path: "^(packages/[^/]+|scripts|website)/" },
      to: { dependencyTypes: ["local"], dependencyTypesNot: ["aliased-workspace"], path: "^(packages/[^/]+|scripts|website)/", pathNot: "^$1/" },
    },
    {
      name: "builder-not-to-cli",
      comment: "The CLI depends on the builder, never the reverse.",
      severity: "error",
      from: { path: "^packages/builder/" },
      to: { path: "^packages/noopolis/" },
    },
    {
      name: "model-stands-alone",
      comment: "@noopolis/model imports no other workspace and nothing that needs a DOM or a UI framework.",
      severity: "error",
      from: { path: "^packages/model/" },
      to: { path: ["^packages/(builder|noopolis|registry)/", "^website/", "(^|/)node_modules/(react|react-dom|wouter|vite|playwright-core|three)/"] },
    },
    {
      name: "agora-has-no-phone",
      comment: "The Agora is the public square with no device: a phone (Moltnet) or a place (Athens) is a view on top of it.",
      severity: "error",
      from: { path: "^packages/model/src/agora/" },
      to: { path: ["^packages/model/src/moltnet/", "^packages/model/src/project/(chat-rooms|networks)\\.ts$"] },
    },
    {
      name: "registry-data-only",
      comment: "Registry packages hold generated data, no code.",
      severity: "error",
      from: { path: "^packages/registry/" },
      to: {},
    },
    {
      name: "feature-barrels",
      comment: "Builder folders import each other only through the other folder's index.js, tests also through its test helpers.",
      severity: "error",
      from: { path: `${SRC}([^/]+)/` },
      to: { path: SRC, pathNot: [`${SRC}$1/`, ...BARRELS, WORLD_ENTRIES, TEST_SUPPORT] },
    },
    {
      name: "test-support-in-tests",
      comment: "Only tests import the *-test-support.ts helpers.",
      severity: "error",
      from: { pathNot: TEST_CODE },
      to: { path: TEST_SUPPORT },
    },
    {
      name: "src-imports-leaf-scripts",
      comment: "The builder's src/ imports only the scripts in LEAF_SCRIPTS.",
      severity: "error",
      from: { path: SRC },
      to: { path: "^packages/builder/scripts/", pathNot: [LEAF_SCRIPTS, REGISTRY_READER] },
    },
    {
      name: "registry-reader-below-catalog",
      comment: "The registry reader serves simulation/catalog and reaches only what sits below it, so no folder cycle runs through it.",
      severity: "error",
      from: { path: REGISTRY_READER },
      to: { path: [`${SRC}(simulation/(world|summit|cities|catalog|scenarios)|workbench|app)/`], reachable: true },
    },
    {
      name: "leaf-scripts-stay-leaves",
      comment: "The scripts src/ imports never reach back into src/, so no folder cycle runs through scripts/.",
      severity: "error",
      from: { path: LEAF_SCRIPTS },
      to: { path: SRC, reachable: true },
    },
    {
      name: "outside-through-barrels",
      comment: "Code outside the builder's src reaches it only through feature barrels (the map bake writes the layout's file format).",
      severity: "error",
      from: { pathNot: [SRC, MAP_BAKE] },
      to: { path: SRC, pathNot: [...BARRELS, WORLD_ENTRIES] },
    },
    ...worldRules,
    ...worldLayerRules,
    ...layerRules,
    ...simulationRules,
    ...nestedRules,
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    exclude: { path: "(^(packages/[^/]+/(dist|types)|website/dist|website/\\.astro|\\.claude)|/\\.local)/" }, // .local holds ignored scratch work
    combinedDependencies: false,
    // Count type-only imports, so a module that only declares types is not an orphan.
    tsPreCompilationDeps: true,
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default"],
      mainFields: ["module", "main"],
      extensions: [".js", ".jsx", ".mjs", ".cjs", ".ts", ".json"],
    },
  },
};
