import { agentDefinition, LIBRARY_FORMAT } from "../src/library/index.js";
import { FORMAT } from "../src/core/index.js";

export function officialLibraryFiles(examples) {
  const files = new Map();
  const entries = [];
  function add(id, kind, name, description, definition) {
    const url = "library-data/" + id + ".json";
    if (files.has(url)) throw Error("Duplicate official library entry: " + id);
    entries.push({ id, kind, name, description, url });
    files.set(url, JSON.stringify(definition));
  }
  for (const { slug, design } of examples) {
    add(slug, "organization", design.name, design.description, { format: FORMAT, society: design });
    if (slug === "local-newsroom")
      for (const agent of design.people)
        add(slug + "-agent-" + agent.id, "agent", agent.name, agent.role, agentDefinition(agent));
  }
  const manifest = { format: LIBRARY_FORMAT, id: "noopolis-organizations", name: "Noopolis organizations", entries };
  files.set("library.json", JSON.stringify(manifest, null, 2) + "\n");
  return files;
}
