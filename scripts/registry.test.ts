import { test } from "vitest";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import {
  blueprintRegistry, chosenSkin, entryFolder, entryRef, kindFolders, parseBehaviorPack, parseEntryRef, registryBlueprintCatalog, registryKinds, registryLayoutCatalog, registrySkinCatalog,
  sceneKind, sceneLayout, skinLayout, validateSociety,
} from "@noopolis/model";
import { readRegistryEntries } from "@noopolis/model/folder";
import { registryDocument } from "@noopolis/builder/presets";
import { registryJson, registryRoot } from "@noopolis/builder/generated";

const entries = await readRegistryEntries(registryRoot);

test("registry.json lists every entry folder as its manifest says", async () => {
  assert.equal(await readFile(path.join(registryRoot, "registry.json"), "utf8"), await registryJson(), "Run pnpm generate.");
  const listed = (JSON.parse(await registryJson()) as { entries: { kind: string; slug: string }[] }).entries;
  for (const kind of registryKinds)
    for (const slug of await readdir(path.join(registryRoot, kindFolders[kind])))
      assert.ok(listed.some((e) => e.kind === kind && e.slug === slug), kind + "/" + slug);
  assert.deepEqual(new Set(entries.map((e) => e.kind)), new Set(registryKinds));
});

test("the registry ships the code license and points readers to city-specific terms", async () => {
  const pkg: { license: string } = JSON.parse(await readFile(path.join(registryRoot, "package.json"), "utf8"));
  assert.equal(pkg.license, "SEE LICENSE IN LICENSE.md");
  const terms = await readFile(path.join(registryRoot, "LICENSE.md"), "utf8");
  assert.ok(terms.includes((await readFile(path.resolve(registryRoot, "../../LICENSE"), "utf8")).trim()));
  for (const credit of ["cities/", "OpenStreetMap", "ODbL", "CC BY-SA 4.0"]) assert.ok(terms.includes(credit), credit);
});

test("each shipped behavior pack parses and has a unique id", async () => {
  const folder = path.join(registryRoot, "evals");
  const ids = new Set<string>();
  for (const file of await readdir(folder)) {
    assert.match(file, /\.eval\.yaml$/u);
    const pack = parseBehaviorPack(await readFile(path.join(folder, file), "utf8"));
    assert.ok(!ids.has(pack.id), pack.id);
    ids.add(pack.id);
  }
  assert.ok(ids.size > 0);
});

test("the registry is one package and each folder holds only its manifest and data", async () => {
  const top = (await readdir(registryRoot)).sort();
  assert.deepEqual(top, ["AGENTS.md", "CLAUDE.md", "LICENSE.md", "README.md", ...Object.values(kindFolders), "cities", "evals", "package.json", "registry.json"].sort());
  for (const entry of entries) {
    const world = "world" in entry ? entry.world : undefined;
    const expected = ["entry.json", ...(world && "file" in world ? ["project.json"] : []),
      ...(entry.kind === "organization" && entry.source ? ["source"] : [])];
    assert.deepEqual((await readdir(path.join(registryRoot, entryFolder(entry)))).sort(), expected.sort(), entryRef(entry));
  }
});

test("every entry creates a valid project drawn in the skin and laid out on the layout it names, run by the behavior it names", () => {
  for (const entry of entries) {
    if (entry.kind === "behavior" || entry.kind === "layout" || entry.kind === "blueprint" || entry.kind === "population") continue;
    const ref = entryRef(entry);
    const project = validateSociety(registryDocument(ref));
    assert.equal(project.id, entry.kind + "-" + entry.slug, ref);
    const skin = entry.kind === "skin" ? entry.slug : parseEntryRef(entry.skin).slug;
    assert.equal(sceneKind(project), skin, ref);
    assert.equal(chosenSkin(project), skin, ref + " names its skin instead of relying on a default");
    if (entry.kind !== "skin") assert.equal(sceneLayout(project), entry.layout ? parseEntryRef(entry.layout).slug : skinLayout(skin), ref);
    // A skin's preview runs by its own behavior, else by the world preset of the skin's name (as the Library applies it).
    // On a generic grid it previews with the neutral grid sample, which carries no behavior of its own.
    const blueprint = entry.kind === "skin" ? blueprintRegistry.get(entry.slug) : undefined, preset = blueprint?.behavior;
    const sampled = blueprint?.layout === "city" || blueprint?.layout === "metropolis";
    const named = entry.kind === "skin" ? sampled ? undefined : entries.find((e) => entryRef(e) === entry.preview) : entry;
    assert.equal(project.behavior, (named && "behavior" in named ? named.behavior : undefined) ?? preset, ref);
  }
});

test("skin entries join the model's skin rules in registry order", async () => {
  const catalog = registrySkinCatalog(JSON.parse(await registryJson()));
  assert.deepEqual(catalog.all.map((skin) => skin.id),
    ["mind", "summit", "city", "amsterdam", "berlin", "florence", "new-york", "paris", "tokyo", "pompeii", "athens", "evian", "doral", "metropolis", "rome", "building", "hierarchy"]);
  assert.equal(catalog.get("rome")?.vocabulary.car, "cart");
  assert.equal(catalog.get("city")?.transport.bus?.name, "Bus");
});

test("layout and blueprint entries join the model's rules: every street layout, every world preset", async () => {
  const index: unknown = JSON.parse(await registryJson());
  assert.deepEqual(registryLayoutCatalog(index).forEngine("street").map((layout) => layout.id), ["city", "amsterdam", "berlin", "tokyo", "florence", "paris", "new-york", "amsterdam-ndsm", "berlin-zehlendorf", "athens", "pompeii", "evian", "doral", "metropolis", "buenos-aires-almagro", "buenos-aires", "rome"]);
  const blueprints = registryBlueprintCatalog(index);
  assert.deepEqual(blueprints.all.map((blueprint) => blueprint.id), ["city", "amsterdam", "florence", "paris", "berlin", "buenos-aires", "rome", "tokyo", "pompeii", "new-york", "berlin-zehlendorf", "amsterdam-ndsm", "athens", "evian", "doral", "buenos-aires-almagro", "metropolis"]);
  assert.deepEqual([blueprints.get("amsterdam")?.layout, blueprints.get("amsterdam")?.skin], ["amsterdam", "amsterdam"]);
});

test("each city folder holds its configuration, areas and baked map, naming registry entries that exist", async () => {
  const { readFile } = await import("node:fs/promises");
  const { parseCityAreas, parseCityDefinition, climatePreset } = await import("@noopolis/model");
  const root = path.join(registryRoot, "cities"), refs = new Set(entries.map((entry) => entryRef(entry)));
  for (const id of await readdir(root)) {
    const files = (await readdir(path.join(root, id))).sort();
    const read = async (name: string): Promise<unknown> => JSON.parse(await readFile(path.join(root, id, name), "utf8"));
    // `doral-detailed` is the second data set of `doral` for the Detailed look and shares its `settled.json`.
    const second = id === "doral-detailed", city = parseCityDefinition(await read("city.json"), second ? "doral" : id);
    // A paged city (docs/cities.md) is baked as pages and an overview instead of one map. Its transit, traffic,
    // real roofs (`roofs.json`, only with a `map.roofModel`), house plots (`house-plots.json`), backyards (`yards.json`), street props (`street.json`), shops (`shops.json`), measured site (`lidar-site.json`), photo facades (`facades/`) and roof photos (`roof-photos.json`, `roof-photos/`) are baked beside, and a README may credit its sources.
    assert.equal(files.includes("roofs.json"), !!city.map.roofModel, id + " has roofs.json exactly when it names a roof model");
    assert.equal(files.includes("roof-faces.json"), !!city.map.roofFaces, id + " has roof-faces.json exactly when it names surveyed roof faces");
    assert.equal(files.includes("roof-photos.json"), files.includes("roof-photos"), id + " has roof-photos.json exactly when roof-photos/ exists");
    if (files.includes("facades")) assert.ok((await readdir(path.join(root, id, "facades"))).includes("manifest.json"), id + " facades/ has manifest.json");
    if (files.includes("roof-photos.json")) {
      const roofFiles = new Set(await readdir(path.join(root, id, "roof-photos")));
      const index = (await read("roof-photos.json")) as { tiles: { id: string; photo: string; far?: string; bodies: string }[] };
      assert.ok(index.tiles.length > 0, id + " roof-photos.json lists at least one tile");
      for (const tile of index.tiles) {
        assert.ok(roofFiles.has(tile.photo), `${id} roof-photos/${tile.photo}`);
        if (tile.far) assert.ok(roofFiles.has(tile.far), `${id} roof-photos/${tile.far}`);
        assert.ok(roofFiles.has(tile.bodies), `${id} roof-photos/${tile.bodies}`);
      }
    }
    assert.deepEqual(files.filter((file) => !["traffic.json", "transit.json", "roofs.json", "roof-faces.json", "roof-photos.json", "house-plots.json", "yards.json", "street.json", "shops.json", "house-colors.json", "lidar-site.json", "street", "facades", "roof-photos", "README.md"].includes(file)),
      city.map.pages ? ["areas.geo.json", "city.json", "overview.json", "pages"] : ["areas.geo.json", "city.json", "map.json", ...(second ? [] : ["settled.json"])], id);
    const credits = await readFile(path.join(root, id, "README.md"), "utf8");
    const source = city.map.treeRegister ?? city.map.imports?.find(item => item.kind === "trees");
    if (source) assert.ok(credits.includes(source.attribution), id + " credits its tree data");
    parseCityAreas(await read("areas.geo.json"));
    for (const ref of ["layout/" + city.layout, "skin/" + city.skin, "behavior/" + city.behavior]) assert.ok(refs.has(ref), id + " names " + ref);
    assert.ok(climatePreset(city.climate), id + " names climate " + city.climate);
    assert.ok(city.timeZone, id + " declares a timeZone");
  }
});

test("a population that cites its size adds up to it: its top-level groups sum to the head count it states and cites", () => {
  for (const entry of entries) {
    if (entry.kind !== "population" || !entry.settings.sources) continue;
    const stated = /^([\d,]+) /.exec(entry.description)?.[1];
    assert.ok(stated, entryRef(entry) + " states its head count first");
    const total = (entry.settings.groups ?? [])
      .reduce((sum, group) => sum + (group.parent === undefined && "count" in group.size ? group.size.count : 0), 0);
    assert.equal(total.toLocaleString("en-US"), stated, entryRef(entry));
    assert.ok(entry.settings.sources.some((source) => source.includes(stated + " people")), entryRef(entry) + " cites " + stated);
  }
});
