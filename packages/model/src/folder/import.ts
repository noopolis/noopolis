import { COLORS, FORMAT, isPerson } from "../project/model-schema.ts";
import { teamFields } from "../project/model.ts";
import { roomSummaries, type RoomSummary } from "../project/rooms.ts";
import type { Person, Society, Team } from "../project/schema.ts";
import { validateSociety } from "../project/validation.ts";
import { readDesign } from "../project/design-io.ts";
import type { LiveSessionFiles } from "../export/spawnfile.ts";
import { manifestGitResources } from "../export/git-resources.ts";
import { BROWSER_BODY_RUNTIME } from "../export/project-export.ts";
import { DATA_FILE_MAX_CODE_UNITS, DATA_TOTAL_MAX_CODE_UNITS } from "../export/world-sidecars.ts";
import { authoredNetworks, authoredTools, nativeWorldFiles, mergeCompanion, type ReadOptions, type SpawnfileDoc } from "./native.ts";
import path from "node:path";
import { parse } from "yaml";
import { BoundaryError, MAX_READ_BYTES, cleanRelative, readContained, sha256 } from "./fsafe.ts";
import { hydrateWorldSidecars, readSidecarFile } from "./sidecars.ts";

// A project folder as the editor opens it.
export interface FolderView {
  society: Society | null;
  revision: string;
  source: "imported" | "empty";
  unmapped: string[];
  outlets?: RoomSummary[];
}
export interface AgentManifestRef {
  id: string;
  slot: string;
  docName: string;
  file: string;
  hash: string;
  inlineMemberId?: string | undefined;
}
interface Manifest { doc: SpawnfileDoc; file: string; dir: string; inlineMemberId?: string | undefined }

const manifestNames = ["Spawnfile", "Spawnfile.yaml", "Spawnfile.yml", "spawnfile.yaml", "spawnfile.yml"];
const text = (value: unknown): string => (typeof value === "string" ? value : "");
const digest = (entries: Map<string, string>) => sha256(JSON.stringify([...entries].sort(([a], [b]) => a.localeCompare(b))));

// Reads a folder: the saved design with its companion Spawnfile source, or the Spawnfile source alone.
export async function readSource(root: string, liveSession: LiveSessionFiles): Promise<FolderView> {
  const designFile = await readContained(root, "noopolis.json", 5_000_000);
  if (designFile) {
    let saved;
    try {
      saved = JSON.parse(designFile.toString("utf8")) as { format?: unknown; society?: unknown } | null;
    } catch {
      throw new BoundaryError("The Noopolis design contains invalid JSON.", 422);
    }
    if (saved?.format === FORMAT) {
      const society = readDesign(saved);
      let revision = sha256(designFile);
      if (society.worldFiles) {
        const externalHashes = await hydrateWorldSidecars(root, "", society.worldFiles);
        const entries = Object.entries(externalHashes).sort(([a], [b]) => a.localeCompare(b));
        if (entries.length > 0) revision = sha256(revision + "/" + JSON.stringify(entries));
      }
      const view: FolderView = { society, revision, source: "imported", unmapped: [] };
      const companion = await originalRooms(root, society);
      if (companion) {
        mergeCompanion(society, companion.society, liveSession);
        view.outlets = companion.rooms;
        view.revision = sha256(view.revision + "/" + companion.revision);
      }
      return view;
    }
  }
  return readSpawnfile(root);
}

// Standard exports put the visual design beside its source. Match rooms to the original team IDs.
export async function originalRooms(root: string, society: Society): Promise<{ rooms: RoomSummary[]; revision: string; society: Society } | null> {
  let native;
  try {
    native = await readSpawnfile(root, society);
  } catch (error) {
    // A valid design can still open when an optional adjacent source is incomplete.
    if (error instanceof BoundaryError) return null;
    throw error;
  }
  if (!native.society) return null;
  if (native.society.id === society.id)
    return { rooms: native.outlets ?? [], revision: native.revision, society: native.society };
  if (native.society.teams[0]?.name !== (society.rootGroupId || society.id)) return null;
  const names = new Map(native.society.teams.map((team) => [team.id, team.name]));
  const ids = new Set([society.id, ...society.teams.map((team) => team.id)]);
  const rooms = (native.outlets ?? []).flatMap((room) => {
    const teamId = names.get(room.teamId);
    return teamId !== undefined && ids.has(teamId) ? [{ ...room, teamId }] : [];
  });
  return { rooms, revision: native.revision, society: native.society };
}

const runtimeName = (runtime: unknown): unknown =>
  typeof runtime === "object" && runtime !== null && "name" in runtime ? runtime.name : runtime;

function seatedOrganization(settings: string | undefined): string | undefined {
  if (!settings) return;
  try {
    const { organization } = JSON.parse(settings) as { organization?: unknown };
    return typeof organization === "string" && organization.endsWith("/Spawnfile") ? path.posix.dirname(organization) : undefined;
  } catch { return undefined; }
}

async function readSpawnfile(root: string, design?: Society, agentRefs?: AgentManifestRef[]): Promise<FolderView> {
  const files = new Map<string, string>(),
    bySource = new Map<string, Team | Person>(),
    used = new Set<string>(),
    unmapped = new Set<string>(),
    outlets: RoomSummary[] = [];
  let total = 0;
  let sidecarTotal = 0;
  function id(value: unknown): string {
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
  async function read(rel: string, options?: ReadOptions): Promise<string | undefined> {
    const clean = cleanRelative(rel);
    const isSidecar = options?.sidecar === true;
    const isNew = !files.has(clean);
    if (isSidecar) {
      const remaining = isNew ? DATA_TOTAL_MAX_CODE_UNITS - sidecarTotal : DATA_FILE_MAX_CODE_UNITS;
      if (isNew && files.size > 2000) {
        throw new BoundaryError("World sidecar files exceed the 64 MiB combined limit.", 413);
      }
      const loaded = await readSidecarFile(root, clean, remaining, rel);
      if (!loaded) return undefined;
      if (isNew) {
        sidecarTotal += loaded.text.length;
        files.set(clean, loaded.sha256);
      }
      return loaded.text;
    }
    const buf = await readContained(root, clean, MAX_READ_BYTES);
    if (!buf) return undefined;
    const decoded = buf.toString("utf8");
    if (isNew) {
      total += buf.length;
      if (total > 16_000_000 || files.size > 2000)
        throw new BoundaryError("This project is too large for the local editor.", 413);
      files.set(clean, sha256(buf));
    }
    return decoded;
  }
  function ref(dir: string, input: unknown): string {
    if (typeof input !== "string" || !text(input) || input.includes("\\") || input.startsWith("/") || input.includes(":"))
      throw new BoundaryError("The project contains an unsupported file reference.", 422);
    const rel = path.posix.normalize(path.posix.join(dir, input));
    return cleanRelative(rel);
  }
  async function manifest(dir: string, explicit?: string): Promise<Manifest | null> {
    for (const name of explicit ? [explicit] : manifestNames.map((n) => path.posix.join(dir, n))) {
      const raw = await read(name);
      if (raw === undefined) continue;
      let doc: SpawnfileDoc | null;
      try {
        doc = parse(raw, { maxAliasCount: 50 }) as SpawnfileDoc | null;
      } catch {
        throw new BoundaryError("Could not parse " + name + " as Spawnfile YAML.", 422);
      }
      if (!doc || !["agent", "team"].includes(String(doc.kind)))
        throw new BoundaryError("Expected an agent or team in " + name + ".", 422);
      return { doc, file: name, dir: path.posix.dirname(name) };
    }
    return null;
  }
  // A simulation of mechanical NPCs deploys no organization at the root; the one that holds its people is the one
  // live-session.json seats them in (preview/organization/Spawnfile).
  let rootSource = await manifest(".");
  const seated = rootSource ? undefined : seatedOrganization(await read("live-session.json"));
  if (seated) rootSource = await manifest(seated);
  if (!rootSource) {
    if ((!design || (!design.people.length && design.liveSession?.publicTransport !== undefined)) && await read("Simfile")) {
      const name = path.basename(root);
      const native: Society = { id: design?.id || id(name), name, description: "", projectType: "society", teams: [], people: [], relations: [] };
      await nativeWorldFiles(native, read, unmapped);
      const world = native.worldFiles?.Simfile && parse(native.worldFiles.Simfile) as { name?: unknown; spawnfile?: unknown; presence?: object } | null;
      if (world && (design || (!world.spawnfile && !Object.keys(world.presence || {}).length))) {
        native.name = text(world.name) || name;
        return { society: validateSociety(native), revision: digest(files), source: "imported", outlets, unmapped: [...unmapped] };
      }
    }
    return { society: null, revision: sha256("empty"), source: "empty", unmapped: [] };
  }
  const s: Society = {
    id: id((rootSource.doc.name || path.basename(root)) + "-society"),
    name: text(rootSource.doc.name) || path.basename(root),
    description: text(rootSource.doc.description),
    teams: [],
    people: [],
    relations: [],
  };
  async function markdown(dir: string, filename: string | undefined): Promise<string> {
    if (!filename) return "";
    const rel = ref(dir, filename);
    if (!/\.md$/i.test(rel)) {
      unmapped.add("Non-Markdown workspace document");
      return "";
    }
    return (await read(rel)) || "";
  }
  async function visit(source: Manifest, parent: string | null, slot: string, trail: Set<string>, shared: NonNullable<NonNullable<SpawnfileDoc["environment"]>["mcp_servers"]> = []): Promise<string> {
    const { doc, file, dir, inlineMemberId } = source;
    const visitKey = inlineMemberId !== undefined ? `${file}\0${inlineMemberId}` : file;
    const declared = (doc.kind === "agent" ? doc.workspace : doc.shared?.workspace)?.resources || [];
    const repos = manifestGitResources(declared);
    const resources = repos.length ? repos : undefined;
    if (
      declared.filter((r) => r.id !== "noopolis-tool-access" || r.source !== "../../infrastructure/tool-access.tar").length > repos.length
    )
      unmapped.add("External workspace resources and build inputs stay in the source folder.");
    if (trail.has(visitKey)) throw new BoundaryError("The Spawnfile team hierarchy contains a cycle.", 422);
    const seen = bySource.get(visitKey);
    if (seen) {
      if (isPerson(seen)) {
        if (parent && !seen.teamIds.includes(parent)) seen.teamIds.push(parent);
      } else if (seen.parentId !== parent) unmapped.add("A team referenced from multiple parents");
      return seen.id;
    }
    const key = id(doc.name || slot || "member"),
      name = text(doc.name) || slot || key;
    if (doc.kind === "agent") {
      const instructions = await markdown(dir, doc.workspace?.docs?.system);
      const p: Person = {
        id: key,
        name,
        role: text(doc.description),
        story: "",
        goal: "",
        instructions,
        tools: [],
        resources,
        toolsets: authoredTools(doc, shared, unmapped),
        nativePrompt: !!doc.workspace?.docs?.system,
        soul: doc.workspace?.docs?.soul ? await markdown(dir, doc.workspace.docs.soul) : undefined,
        seed: doc.workspace?.docs?.memory ? await markdown(dir, doc.workspace.docs.memory) : undefined,
        runtime: doc.runtime,
        memory: doc.memory,
        surfaces: doc.surfaces,
        execution: doc.execution,
        schedule: doc.schedule,
        // Only LLM agents deploy as Spawnfile agents; the preview seats the mechanical bodies on the browser runtime.
        ...(runtimeName(doc.runtime) === BROWSER_BODY_RUNTIME ? {} : { mind: { body: "llm" as const } }),
        mnemeId: text(doc.name),
        teamIds: parent ? [parent] : [],
      };
      bySource.set(visitKey, p);
      if (agentRefs) {
        agentRefs.push({
          id: key,
          slot,
          docName: text(doc.name),
          file,
          hash: files.get(file) ?? "",
          ...(inlineMemberId !== undefined ? { inlineMemberId } : {}),
        });
      }
      s.people.push(p);
      return key;
    }
    const t: Team = {
      ...teamFields(key, name, parent, COLORS[s.teams.length % COLORS.length]),
      description: text(doc.description),
      dynamics: "",
      memory: doc.memory,
      resources,
      prompt: doc.shared?.workspace?.docs?.system ? await markdown(dir, doc.shared.workspace.docs.system) : undefined,
      networks: authoredNetworks(doc, unmapped),
    };
    s.teams.push(t);
    for (const room of roomSummaries(doc.networks, key)) outlets.push(room);
    bySource.set(visitKey, t);
    if (!Array.isArray(doc.members)) throw new BoundaryError("Expected members in " + file + ".", 422);
    const next = new Set(trail).add(visitKey);
    for (const m of doc.members) {
      if (!m || typeof m.id !== "string") throw new BoundaryError("Invalid member in " + file + ".", 422);
      let sub: Manifest | null;
      if (m.ref) {
        const rel = ref(dir, m.ref);
        sub = manifestNames.includes(path.posix.basename(rel))
          ? await manifest(path.posix.dirname(rel), rel)
          : await manifest(rel);
        if (!sub) throw new BoundaryError("Member " + m.id + " has no readable Spawnfile.", 422);
      } else sub = { file, inlineMemberId: m.id, dir, doc: { ...m, name: m.id, kind: "agent" } as SpawnfileDoc };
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
    const top = s.teams[0];
    if (top) top.groupType = "Team";
  }
  if (unmapped.size) s.sourceNotes = [...unmapped];
  return { society: validateSociety(s), revision: digest(files), source: "imported", outlets, unmapped: [...unmapped] };
}

/** Walks the root Spawnfile tree and returns each agent's real manifest path and IDs. */
export async function resolveAgentManifests(root: string): Promise<AgentManifestRef[]> {
  const refs: AgentManifestRef[] = [];
  await readSpawnfile(root, undefined, refs);
  return refs;
}
