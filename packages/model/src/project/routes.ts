// The builder's page paths. The CLI server and the static build share them.
export const pagePaths: Record<string, string> = { home: "", map: "canvas", agents: "agents", library: "library", bulletin: "bulletin", about: "about" };
export const legacyPages: Record<string, string> = {
  "index.html": "home", "canvas.html": "map", "agents.html": "agents", "people.html": "agents",
  "marketplace.html": "library", "library.html": "library", people: "agents", marketplace: "library",
};
export const isLibraryFile = (name: string): boolean => name === "library.json" || /^library-data\/[a-z0-9-]+\.json$/.test(name);
