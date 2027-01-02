interface EmittedFile {
  type: string;
  imports?: readonly string[];
  modules?: Record<string, unknown>;
}

const cityFactory = /\/street\/layout\/(?:(amsterdam-ndsm|berlin-zehlendorf)-landmarks|(amsterdam|athens|berlin|buenos-aires|doral|evian|florence|new-york|paris|pompeii|rome|tokyo)-landmark-builders)\.ts$/;
const cityFeature = /\/street\/layout\/(?:(rome)-area-colossei|(pompeii)-(?:amphitheatre-ways|visit-fixtures|house-cutaway|civic-plod-plans|sacred-district-interiors|towers-lots-interiors))\.ts$/;
const cityMaterials = /\/street\/layout\/skin-(rome|pompeii)-materials\.ts$/;
const openingChunk = /\/(?:services|manifest|workbench|NewSimulation)-[^/]+\.js$/;

export function assertCityLandmarkIsolation(output: Record<string, EmittedFile>): void {
  const owners = new Map(Object.entries(output).map(([name, file]) => [
    name, new Set(Object.keys(file.modules ?? {}).flatMap((id) => (cityFactory.exec(id) ?? cityFeature.exec(id) ?? cityMaterials.exec(id))?.slice(1).filter(Boolean) ?? [])),
  ]));

  for (const [file, own] of owners) {
    if (!own.size && !openingChunk.test(file)) continue;
    if (own.size > 1 || (own.size && openingChunk.test(file))) {
      throw Error(file + " embeds city-specific modules for " + [...own].join(", "));
    }
    const seen = new Set([file]), pending = [...(output[file]?.imports ?? [])];
    for (const dependency of pending) {
      if (seen.has(dependency)) continue;
      seen.add(dependency);
      for (const city of owners.get(dependency) ?? []) {
        if (!own.has(city)) throw Error(file + " statically loads " + city + " modules from " + dependency + ".");
      }
      pending.push(...(output[dependency]?.imports ?? []));
    }
  }
}
