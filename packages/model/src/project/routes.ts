// The builder's page paths. The CLI server and the static build share them.
export const pagePaths: Record<string, string> = { home: "", map: "canvas", agents: "agents", library: "library", about: "about" };
export const legacyPages: Record<string, string> = {
  "index.html": "home", "canvas.html": "map", "agents.html": "agents", "people.html": "agents",
  "marketplace.html": "library", "library.html": "library", people: "agents", marketplace: "library", bulletin: "library",
};
export const isLibraryFile = (name: string): boolean => name === "library.json" || /^library-data\/[a-z0-9-]+\.json$/.test(name);

// Both the development server and the folder launcher serve only these baked resources.
export const cityFiles = ["map.json", "settled.json", "transit.json", "traffic.json", "roofs.json", "roof-faces.json", "roof-photos.json", "house-plots.json", "yards.json", "street.json", "house-colors.json", "shops.json", "overview.json"] as const;

export function isCityFile(name: string): boolean {
  const match = /^cities\/[a-z0-9-]+\/(.+)$/.exec(name);
  if (!match) return false;
  const file = match[1]!;
  return cityFiles.some((item) => item === file)
    || /^pages\/[0-9]+-[0-9]+\.json$/.test(file)
    || /^facades\/(manifest\.json|[a-z0-9_-]+\.(avif|webp))$/.test(file)
    || /^roof-photos\/[a-z0-9_-]+\.(json|webp)$/.test(file)
    || /^street\/[0-9]+_[0-9]+\.json$/.test(file);
}
