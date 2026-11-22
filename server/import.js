import { authoredNetworks, authoredTools, nativeWorldFiles, mergeCompanion } from "./native.js";
import path from "node:path";
import { parse } from "yaml";
import { COLORS, FORMAT, teamFields, validateSociety } from "../src/model.js";
import { BoundaryError, cleanRelative, readContained, sha256 } from "./fsafe.js";

const manifestNames = ["Spawnfile", "Spawnfile.yaml", "Spawnfile.yml", "spawnfile.yaml", "spawnfile.yml"];
const text = (value) => (typeof value === "string" ? value : "");
const digest = (entries) => sha256(JSON.stringify([...entries].sort(([a], [b]) => a.localeCompare(b))));

// Show declared access in the inspector without copying server credentials into a design.
function roomSummaries(networks, teamId) {
  const rooms = [];
  for (const network of Array.isArray(networks) ? networks : []) {
    if (network?.provider !== "moltnet" || !text(network.id) || !Array.isArray(network.rooms)) continue;
    const auth = network.server?.mode === "managed" ? network.server.auth : null;
    for (const room of network.rooms) {
      if (!text(room?.id)) continue;
      rooms.push({
        teamId,
        network: network.id,
        room: room.id,
        visibility: text(room.visibility),
        publicRead: auth ? (auth.public_read ?? auth.mode === "open") === true : null,
        writePolicy: text(room.write_policy),
        members: Array.isArray(room.members) ? room.members.filter((id) => typeof id === "string") : [],
      });
    }
  }
  return rooms;
}

export async function readSource(root) {
  const designFile = await readContained(root, "noopolis.json", 5_000_000);
  if (designFile) {
    let saved;
    try {
      saved = JSON.parse(designFile);
    } catch {
      throw new BoundaryError("The Noopolis design contains invalid JSON.", 422);
    }
    if (saved?.format === FORMAT) {
      const society = validateSociety(saved.society);
      const view = { society, revision: sha256(designFile), source: "imported", unmapped: [] };
      const companion = await originalRooms(root, society);
      if (companion) {
        mergeCompanion(society, companion.society);
        view.outlets = companion.rooms;
        view.revision = sha256(view.revision + "/" + companion.revision);
      }
      return view;
    }
  }
  return readSpawnfile(root);
}

// Standard exports put the visual design beside its source. Match rooms to the original team IDs.
export async function originalRooms(root, society) {
  let native;
  try {
    native = await readSpawnfile(root);
  } catch (error) {
    // A valid design can still open when an optional adjacent source is incomplete.
    if (error instanceof BoundaryError) return null;
    throw error;
  }
  if (!native.society) return null;
  if (native.society.id === society.id)
    return { rooms: native.outlets, revision: native.revision, society: native.society };
  if (native.society.teams[0]?.name !== (society.rootGroupId || society.id)) return null;
  const names = new Map(native.society.teams.map((team) => [team.id, team.name]));
  const ids = new Set([society.id, ...society.teams.map((team) => team.id)]);
  const rooms = native.outlets.flatMap((room) => {
    const teamId = names.get(room.teamId);
    return ids.has(teamId) ? [{ ...room, teamId }] : [];
  });
  return { rooms, revision: native.revision, society: native.society };
}

async function readSpawnfile(root) {
  const files = new Map(),
    bySource = new Map(),
    used = new Set(),
    unmapped = new Set(),
    outlets = [];
  let total = 0;
  function id(value) {
    const base =
      text(value)
        .toLowerCase()
        .normalize("NFKD")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 48) || "member";
    let candidate = base,
      i = 2;
    while (used.has(candidate)) candidate = base + "-" + i++;
    used.add(candidate);
    return candidate;
  }
  async function read(rel) {
    const buf = await readContained(root, cleanRelative(rel));
    if (buf && !files.has(rel)) {
      total += buf.length;
      if (total > 16_000_000 || files.size > 2000)
        throw new BoundaryError("This project is too large for the local editor.", 413);
      files.set(rel, sha256(buf));
    }
    return buf?.toString("utf8");
  }
  function ref(dir, input) {
    if (!text(input) || input.includes("\\") || input.startsWith("/") || input.includes(":"))
      throw new BoundaryError("The project contains an unsupported file reference.", 422);
    const rel = path.posix.normalize(path.posix.join(dir, input));
    return cleanRelative(rel);
  }
  async function manifest(dir, explicit) {
    for (const name of explicit ? [explicit] : manifestNames.map((n) => path.posix.join(dir, n))) {
      const raw = await read(name);
      if (raw === undefined) continue;
      let doc;
      try {
        doc = parse(raw, { maxAliasCount: 50 });
      } catch {
        throw new BoundaryError("Could not parse " + name + " as Spawnfile YAML.", 422);
      }
      if (!doc || !["agent", "team"].includes(doc.kind))
        throw new BoundaryError("Expected an agent or team in " + name + ".", 422);
      return { doc, file: name, dir: path.posix.dirname(name) };
    }
    return null;
  }
  const rootSource = await manifest(".");
  if (!rootSource) return { society: null, revision: sha256("empty"), source: "empty", unmapped: [] };
  const s = {
    id: id((rootSource.doc.name || path.basename(root)) + "-society"),
    name: text(rootSource.doc.name) || path.basename(root),
    description: text(rootSource.doc.description),
    teams: [],
    people: [],
    relations: [],
  };
  async function markdown(dir, filename) {
    if (!filename) return "";
    const rel = ref(dir, filename);
    if (!/\.md$/i.test(rel)) {
      unmapped.add("Non-Markdown workspace document");
      return "";
    }
    return (await read(rel)) || "";
  }
  async function visit(source, parent, slot, trail, shared = []) {
    const { doc, file, dir } = source;
    if (
      [...(doc.workspace?.resources || []), ...(doc.shared?.workspace?.resources || [])].some(
        (r) => r.id !== "noopolis-tool-access" || r.source !== "../../infrastructure/tool-access.tar",
      )
    )
      unmapped.add("External workspace resources and build inputs stay in the source folder.");
    if (trail.has(file)) throw new BoundaryError("The Spawnfile team hierarchy contains a cycle.", 422);
    const seen = bySource.get(file);
    if (seen) {
      if (doc.kind === "agent") {
        if (parent && !seen.teamIds.includes(parent)) seen.teamIds.push(parent);
      } else if (seen.parentId !== parent) unmapped.add("A team referenced from multiple parents");
      return seen.id;
    }
    const key = id(doc.name || slot || "member"),
      name = text(doc.name) || slot || key;
    if (doc.kind === "agent") {
      const instructions = await markdown(dir, doc.workspace?.docs?.system);
      const p = {
        id: key,
        name,
        role: text(doc.description),
        story: "",
        goal: "",
        instructions,
        tools: [],
        toolsets: authoredTools(doc, shared, unmapped),
        nativePrompt: !!doc.workspace?.docs?.system,
        soul: doc.workspace?.docs?.soul ? await markdown(dir, doc.workspace.docs.soul) : undefined,
        seed: doc.workspace?.docs?.memory ? await markdown(dir, doc.workspace.docs.memory) : undefined,
        runtime: doc.runtime,
        memory: doc.memory,
        surfaces: doc.surfaces,
        execution: doc.execution,
        schedule: doc.schedule,
        mnemeId: text(doc.name),
        teamIds: parent ? [parent] : [],
      };
      bySource.set(file, p);
      s.people.push(p);
      return key;
    }
    const t = {
      ...teamFields(key, name, parent, COLORS[s.teams.length % COLORS.length]),
      description: text(doc.description),
      dynamics: "",
      memory: doc.memory,
      prompt: doc.shared?.workspace?.docs?.system ? await markdown(dir, doc.shared.workspace.docs.system) : undefined,
      networks: authoredNetworks(doc, unmapped),
    };
    s.teams.push(t);
    for (const room of roomSummaries(doc.networks, key)) outlets.push(room);
    bySource.set(file, t);
    if (!Array.isArray(doc.members)) throw new BoundaryError("Expected members in " + file + ".", 422);
    const next = new Set(trail).add(file);
    for (const m of doc.members) {
      if (!m || typeof m.id !== "string") throw new BoundaryError("Invalid member in " + file + ".", 422);
      let sub;
      if (m.ref) {
        const rel = ref(dir, m.ref);
        sub = manifestNames.includes(path.posix.basename(rel))
          ? await manifest(path.posix.dirname(rel), rel)
          : await manifest(rel);
        if (!sub) throw new BoundaryError("Member " + m.id + " has no readable Spawnfile.", 422);
      } else sub = { file: file + "#" + m.id, dir, doc: { ...m, name: m.id, kind: "agent" } };
      const child = await visit(sub, key, m.id, next, doc.shared?.environment?.mcp_servers || []);
      if (doc.mode === "hierarchical" && doc.lead === m.id) {
        t.mode = "hierarchical";
        t.leadId = child;
      }
    }
    return key;
  }
  const groupId = await visit(rootSource, null, s.name, new Set());
  await nativeWorldFiles(s, read, unmapped);
  if (rootSource.doc.kind === "team" && !s.worldFiles && !files.has("Simfile")) {
    s.projectType = "team";
    s.rootGroupId = groupId;
    s.teams[0].groupType = "Team";
  }
  if (unmapped.size) s.sourceNotes = [...unmapped];
  return { society: validateSociety(s), revision: digest(files), source: "imported", outlets, unmapped: [...unmapped] };
}
