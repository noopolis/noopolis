import { build } from "esbuild";
import type { OpeningMap } from "../src/app/index.ts";
import type { OpeningCityDetail, OpeningDetailPart } from "../src/worlds/contract/index.ts";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const builder = fileURLToPath(new URL("../", import.meta.url));

// The build evaluates the same catalog as the full picker. Browser code receives only the card fields.
export async function buildPickerCatalog(): Promise<string> {
  return (await buildPickerPackage()).default;
}

export async function buildPickerPackage(includeOpeningMap = false, includeOpeningDetails = false): Promise<{
  default: string; openingMap?: OpeningMap; openingDetails?: Map<OpeningDetailPart, OpeningCityDetail>;
}> {
  const virtualOrigin = "https://picker.noopolis.invalid/";
  const bundle = await build({
    absWorkingDir: builder,
    stdin: {
      resolveDir: builder,
      contents: `
        import { emptyWorkspace, ownLayout, ownSkin } from "@noopolis/model";
        import { buildNewSimItems, formatKindCounts } from "./src/workbench/home/new-simulation-items.ts";
        import { publishedPickerLaunch } from "./src/workbench/home/new-simulation-launch.ts";
        ${includeOpeningMap ? 'import { buildOpeningMap } from "./scripts/picker-opening-map.ts";' : ""}
        ${includeOpeningDetails ? 'import { bakeOpeningCityDetails } from "./src/worlds/contract/index.ts";' : ""}
        globalThis.location = new URL(${JSON.stringify(virtualOrigin)});
        const items = buildNewSimItems(emptyWorkspace());
        ${includeOpeningMap || includeOpeningDetails ? 'const amsterdam = items.find((item) => item.choiceId === "template:society-amsterdam");' : ""}
        ${includeOpeningMap ? 'export const openingMap = amsterdam && await buildOpeningMap(amsterdam.design);' : ""}
        ${includeOpeningDetails ? 'export const openingDetails = amsterdam && bakeOpeningCityDetails(amsterdam.design);' : ""}
        export default JSON.stringify(items.map((item) => ({
          id: item.id, choiceId: item.choiceId, section: item.section, kind: item.kind, badge: item.badge,
          name: item.name, shortName: item.shortName, description: item.description, placeLabel: item.placeLabel,
          countLabel: item.countLabel, question: item.question, inspectChange: item.inspectChange,
          who: formatKindCounts(item.kind, item.design).whoText,
          cover: item.thumbSrc.replace(${JSON.stringify(virtualOrigin)}, ""),
          layout: ownLayout(item.design, item.design),
          skin: ownSkin(item.design, item.design),
          launch: publishedPickerLaunch(item),
        })));
      `,
    },
    bundle: true,
    write: false,
    format: "esm",
    platform: "node",
    target: "node22",
    // The Node loaders use their own paths to locate project data.
    plugins: [{
      name: "picker-build-inputs",
      setup(plugin) {
        plugin.onLoad({ filter: /\.(?:png|webp|svg|avif)$/ }, ({ path: source }) => ({
          contents: "export default " + JSON.stringify("assets/" + path.basename(source)),
          loader: "js",
        }));
      },
    }],
    conditions: ["noopolis-source"],
    external: ["#registry", "#picks", "#city-maps", "#body-models", "#person-characters", "#venue-models", "#library-people"],
    define: { "process.env.NODE_ENV": JSON.stringify("production") },
    banner: { js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' },
  });
  const result = bundle.outputFiles[0];
  if (!result) throw Error("The picker catalog build returned no data.");
  const scratch = await mkdtemp(path.join(builder, ".picker-build-"));
  try {
    const file = path.join(scratch, "catalog.mjs");
    await writeFile(file, result.text);
    return await import(pathToFileURL(file).href);
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}
