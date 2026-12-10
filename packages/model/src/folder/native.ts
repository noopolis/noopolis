import { isScalar, parse, parseDocument } from "yaml";
import { isDeepStrictEqual } from "node:util";
import { availableConnections, connection, type ConnectionInput } from "../project/access.ts";
import { settleBodies } from "../project/agent-body.ts";
import { daylightState, forecastState } from "../project/city-environment.ts";
import { simulationSource } from "../project/project-config.ts";
import { readPublicTransport } from "../project/public-transport.ts";
import type { Connection, LiveSession, MemoryBinding, Network, Person, Runtime, Society, Toolset } from "../project/schema.ts";
import { isSimfileVersion, upgradeSimfileWorld, type SimWorld } from "../project/simfile.ts";
import { normalizeForecast } from "../project/weather-package.ts";
import { exportedSimfile, seatAll } from "../export/project-export.ts";
import type { LiveSessionFiles } from "../export/spawnfile.ts";
import { streetWorldSource } from "../export/street-world-source.ts";
import { isAllowedWorldSidecarKey, parseProjectWorld, referencedWorldFiles, worldDirectoryPrefix } from "../export/world-sidecars.ts";
import { BoundaryError } from "./fsafe.ts";

// The parts of a Spawnfile manifest the folder reader maps into a design.
export interface SpawnfileDoc {
  kind?: string;
  name?: string;
  description?: string;
  mode?: string;
  lead?: string;
  members?: ({ id?: unknown; ref?: string; [key: string]: unknown } | null)[];
  networks?: (Network & { server?: { auth?: { tokens?: { secret?: string; value?: unknown; scopes?: unknown }[] } } })[];
  environment?: { mcp_servers?: McpDeclaration[] };
  shared?: { workspace?: { docs?: { system?: string }; resources?: { id?: string; source?: string }[] }; environment?: { mcp_servers?: McpDeclaration[] } };
  workspace?: { docs?: { system?: string; soul?: string; memory?: string }; resources?: { id?: string; source?: string }[] };
  runtime?: Runtime;
  memory?: MemoryBinding[];
  surfaces?: Person["surfaces"];
  [key: string]: unknown;
}
type McpDeclaration = ConnectionInput & { opt_in?: boolean; env?: Record<string, unknown> };
export interface ReadOptions { sidecar?: boolean }
export type ReadText = (rel: string, options?: ReadOptions) => Promise<string | undefined>;
interface ImportedWorld {
  source: string | undefined;
  sourceFiles?: Record<string, string> | undefined;
  preview?: string | undefined;
  previewFiles?: Record<string, string> | undefined;
  editedCast?: boolean;
}

const importedWorlds = new WeakMap<Society, ImportedWorld>();

// Moving a preview up one directory changes its cast reference. Keep the
// compact navigation, formatting and comments in the rest of the document.
function promotePreview(source: string): string {
  const document = parseDocument(source);
  if (document.errors.length) throw document.errors[0];
  const world = document.toJS() as SimWorld | null;
  if (!isSimfileVersion(world?.simfile_version) || typeof world.spawnfile !== "string" || !world.spawnfile.startsWith("../"))
    throw Error("Invalid preview world link.");
  const link = document.get("spawnfile", true);
  if (isScalar(link) && !link.anchor && link.range) {
    const [start, end] = link.range, token = source.slice(start, end);
    const relative = token.replace(/^(['"]?)\.\.\//, "$1./");
    if (relative !== token) return source.slice(0, start) + relative + source.slice(end);
  }
  return streetWorldSource({ ...world, spawnfile: "./" + world.spawnfile.slice(3) });
}

// Browser designs may hold symbolic credential references but never materialized credentials.
function portable(record: unknown, key = ""): boolean {
  if (typeof record === "string") {
    if (/_FILE$/i.test(key) && record.startsWith("/")) return true;
    if (/password|token|secret|api[_-]?key/i.test(key))
      return /^[A-Z_][A-Z0-9_]*$/.test(record) || /^\$\{[^}]+\}$/.test(record);
    return true;
  }
  if (!record || typeof record !== "object") return true;
  return Object.entries(record).every(([name, value]) => name !== "value" && portable(value, name));
}
export function authoredNetworks(doc: SpawnfileDoc, unmapped: Set<string>): Network[] {
  return (doc.networks || []).filter((n) => {
    const tokens = n.server?.auth?.tokens || [];
    const valid =
      n.provider === "moltnet" &&
      tokens.every((t) => t.secret && !t.value && Array.isArray(t.scopes)) &&
      portable(n.rooms) &&
      portable(tokens.map((t) => ({ secret: t.secret })));
    if (!valid) unmapped.add("Nonportable network credentials stay in the original folder.");
    return valid;
  });
}
export function authoredTools(doc: SpawnfileDoc, shared: McpDeclaration[], unmapped: Set<string>): Toolset[] | undefined {
  const declarations = doc.environment?.mcp_servers || [];
  const explicit = new Map(declarations.map((v) => [v.name, v]));
  const available = new Map(shared.map((v) => [v.name, v]));
  const result: Connection[] = [];
  for (const name of new Set([...available.keys(), ...explicit.keys()])) {
    const base = available.get(name),
      chosen = explicit.get(name);
    if (base?.opt_in && !chosen) continue;
    try {
      const own: McpDeclaration = chosen?.transport
        ? chosen
        : { ...base, ...chosen, ...(base?.env || chosen?.env ? { env: { ...base?.env, ...chosen?.env } } : {}) };
      if (!own.transport || !portable(own.env) || (own.auth && !portable(own.auth))) throw Error();
      if (
        own.transport === "stdio" &&
        own.command === "node" &&
        own.args?.[0] === "${workspace}/.noopolis-tools/tool-access.cjs" &&
        own.args.length === 2
      ) {
        const original = connection(JSON.parse(String(own.args[1])));
        if (original.name !== own.name || JSON.stringify(original.tools) !== JSON.stringify(own.tools)) throw Error();
        result.push(original);
      } else result.push(connection(own));
    } catch {
      unmapped.add("Unsupported MCP declarations stay in the original folder.");
    }
  }
  return result.length ? [{ id: "native-tools", name: "Project tools", connections: result }] : undefined;
}
export async function nativeWorldFiles(s: Society, read: ReadText, unmapped: Set<string>): Promise<void> {
  const worldFiles: Record<string, string> = {};
  for (const name of ["Simfile", "board/Simfile", "reader/follows.yaml"]) {
    const body = await read(name);
    if (!body) continue;
    try {
      const doc = parse(body);
      if (name === "reader/follows.yaml") {
        if (
          !Array.isArray(doc?.follows) ||
          doc.follows.some((f: object) =>
            Object.keys(f).some(
              (k) => !["id", "remote_base_url", "remote_network_id", "rooms", "visibility"].includes(k),
            ),
          )
        )
          throw Error();
        s.follows = doc.follows;
        worldFiles[name] = body;
      } else {
        if (!isSimfileVersion(doc?.simfile_version) || doc.dynamics || doc.world_sidecar) throw Error();
        if (doc.simfile_version === "0.1" && doc.data !== undefined) throw Error();
        const loaded: Record<string, string> = { [name]: body };
        const prefix = worldDirectoryPrefix(name);
        for (const ref of referencedWorldFiles(body)) {
          const rel = prefix + ref.slice(2);
          if (!isAllowedWorldSidecarKey(rel)) throw Error();
          const sidecar = await read(rel, { sidecar: true });
          if (sidecar === undefined) throw Error();
          loaded[rel] = sidecar;
        }
        if (doc.data !== undefined) parseProjectWorld(loaded, name);
        Object.assign(worldFiles, loaded);
      }
    } catch (error) {
      if (error instanceof BoundaryError) throw error;
      unmapped.add(name + " references additional source in the original folder.");
    }
  }
  if (Object.keys(worldFiles).length) s.worldFiles = worldFiles;
  const policy = await read("browser-agents.json");
  if (policy) {
    const data = JSON.parse(policy);
    if (data.version !== 1 || !Array.isArray(data.decisions)) throw Error("Invalid browser agent decisions.");
    s.liveDecisions = data.decisions;
  }
  const session = await read("live-session.json");
  if (session) {
    const config = JSON.parse(session);
    if (config.version !== 1 || !["Simfile", "preview/Simfile"].includes(config.world)) throw Error("Unknown live session format.");
    const live: LiveSession = s.liveSession = {
      ticks: config.ticks, startMinute: config.startMinute,
      ...(config.anchors && { anchors: config.anchors }),
      ...(config.checks && { checks: config.checks }),
      ...(config.parking && { parking: config.parking }),
    };
    const transport = readPublicTransport({ liveSession: config });
    if (transport) live.publicTransport = transport;
    const imported: ImportedWorld = { source: worldFiles.Simfile, sourceFiles: { ...worldFiles } };
    importedWorlds.set(s, imported);
    if (config.world === "preview/Simfile") {
      imported.preview = await read(config.world);
      const promoted = promotePreview(imported.preview ?? "");
      try {
        const previewSource = imported.preview ?? "";
        const doc = parse(previewSource);
        if (!isSimfileVersion(doc?.simfile_version) || doc.dynamics || doc.world_sidecar) throw Error();
        if (doc.simfile_version === "0.1" && doc.data !== undefined) throw Error();
        const previewFiles: Record<string, string> = { "preview/Simfile": previewSource };
        const prefix = worldDirectoryPrefix("preview/Simfile");
        for (const ref of referencedWorldFiles(previewSource)) {
          const rel = ref.slice(2);
          if (!isAllowedWorldSidecarKey(rel)) throw Error();
          const sidecar = await read(prefix + rel, { sidecar: true });
          if (sidecar === undefined) throw Error();
          previewFiles[prefix + rel] = sidecar;
        }
        if (doc.data !== undefined) parseProjectWorld(previewFiles, "preview/Simfile");
        imported.previewFiles = previewFiles;
        const promotedSidecars: Record<string, string> = {};
        for (const [key, value] of Object.entries(previewFiles)) {
          if (key.startsWith("preview/") && key !== "preview/Simfile") {
            promotedSidecars[key.slice("preview/".length)] = value;
          }
        }
        const retained: Record<string, string> = {};
        for (const [key, value] of Object.entries(s.worldFiles || {})) {
          if (key === "board/Simfile" || key === "reader/follows.yaml" || key.startsWith("board/")) {
            retained[key] = value;
          }
        }
        s.worldFiles = { ...retained, ...promotedSidecars, Simfile: promoted };
      } catch (error) {
        if (error instanceof BoundaryError) throw error;
        unmapped.add("preview/Simfile references additional source in the original folder.");
      }
    }
    if (config.environment && s.worldFiles?.Simfile) {
      const world = parse(s.worldFiles.Simfile) as SimWorld, { weather, daylight } = config.environment, session = live;
      if (weather === false) session.weather = false;
      else if (weather) {
        const forecast = normalizeForecast(weather);
        if (forecastState({ liveWeather: forecast }, world).forecast) {
          s.liveWeather = forecast;
          session.weather = true;
        }
      }
      if (daylight === false || (daylight === true && daylightState(world, config.startMinute) === "on"))
        session.daylight = daylight;
    }
  }
}

// Regenerate a packaged preview when it still matches the design. A user can
// edit the native world or its scripted cast independently in the same folder.
function managedWorld(design: Society, native: Society, liveSession: LiveSessionFiles): Record<string, string> | null | undefined {
  const original = importedWorlds.get(native);
  if (!original?.preview && (!original?.source || readPublicTransport(design) === undefined)) return;
  const source = simulationSource(design);
  let expected: Record<string, string>;
  try { expected = liveSession(seatAll(design), original.source ? { Simfile: source } : {}); }
  catch { return native.worldFiles; }
  const same = (
    leftFiles: Readonly<Record<string, string>> | undefined,
    leftPath: string,
    rightFiles: Readonly<Record<string, string>> | undefined,
    rightPath: string,
  ): boolean => {
    const left = leftFiles?.[leftPath], right = rightFiles?.[rightPath];
    if (left === right && left !== undefined) {
      return referencedWorldFiles(left).every((ref) => {
        const lKey = worldDirectoryPrefix(leftPath) + ref.slice(2);
        const rKey = worldDirectoryPrefix(rightPath) + ref.slice(2);
        return leftFiles?.[lKey] === rightFiles?.[rKey];
      });
    }
    if (!left || !right) return left === right;
    try {
      const a = upgradeSimfileWorld(parseProjectWorld(leftFiles ?? {}, leftPath).world);
      const b = upgradeSimfileWorld(parseProjectWorld(rightFiles ?? {}, rightPath).world);
      return isDeepStrictEqual(a, b);
    } catch {
      return false;
    }
  };
  original.editedCast = !!native.liveDecisions && !isDeepStrictEqual(native.liveDecisions, JSON.parse(expected["browser-agents.json"] ?? "{}").decisions);
  if (original.preview && !same(original.previewFiles, "preview/Simfile", expected, "preview/Simfile")) return native.worldFiles;
  const root = expected.Simfile ? expected : { Simfile: source };
  // A simulation with no LLM agent exports its root Simfile without the organization link.
  const expectedRoot = typeof root.Simfile === "string" ? { ...root, Simfile: exportedSimfile(design, root.Simfile) } : root;
  if (original.source && !same(original.sourceFiles, "Simfile", expectedRoot, "Simfile"))
    return { ...original.sourceFiles, Simfile: original.source };
  if (original.editedCast) return native.worldFiles;
  return null;
}

// Adopt what the original Spawnfile folder adds to a saved design: world files, rooms, tools and prompts.
export function mergeCompanion(design: Society, native: Society | null | undefined, liveSession: LiveSessionFiles): void {
  if (!native) return;
  const managed = managedWorld(design, native, liveSession);
  const adoptWorld = managed !== null && native.worldFiles?.Simfile && (!design.worldFiles || managed);
  if (adoptWorld) {
    // A compiled world uses the decision schedule and clock shipped alongside it.
    if (importedWorlds.get(native)?.editedCast) design.liveDecisions = native.liveDecisions;
    else if (native.liveDecisions?.length) {
      const decisions = new Map(native.liveDecisions.map(d => [d.id, d]));
      for (const decision of design.liveDecisions || []) decisions.set(decision.id, decision);
      design.liveDecisions = [...decisions.values()];
    }
    if (native.liveSession) design.liveSession = { ...native.liveSession, ...design.liveSession };
    if (!design.liveWeather && native.liveWeather && design.liveSession?.weather !== false)
      design.liveWeather = structuredClone(native.liveWeather);
  }
  if (managed !== null && native.liveSession?.parking) {
    design.liveSession ??= {};
    const local = design.liveSession.parking || {}, imported = native.liveSession.parking;
    design.liveSession.parking = Object.fromEntries([...new Set([...Object.keys(imported), ...Object.keys(local)])]
      .map(id => [id, { ...imported[id], ...local[id] }]));
  }
  if (managed) design.worldFiles = managed;
  else if (managed === undefined && native.worldFiles && !design.worldFiles) design.worldFiles = native.worldFiles;
  if (native.follows && !design.follows) design.follows = native.follows;
  const targets = new Map([design, ...design.teams, ...design.people].map((n) => [n.id, n]));
  for (const source of [...native.teams, ...native.people]) {
    const node = targets.get(source.name) ?? targets.get(source.id);
    if (!node) continue;
    for (const key of ["networks", "resources", "surfaces", "memory", "schedule", "soul", "seed"])
      if (source[key] !== undefined && node[key] === undefined && (key !== "networks" || source[key].length))
        node[key] = source[key];
    // Root Spawnfile runtime and execution intent are authoritative when present on disk.
    if (source.runtime !== undefined) node.runtime = source.runtime;
    if (source.execution !== undefined) node.execution = source.execution;
    if (node.teamIds && source.toolsets?.length) {
      const known = new Set(availableConnections(design, node).map((c) => c.name));
      const extra = source.toolsets.flatMap((a) => a.connections).filter((c) => !known.has(c.name));
      if (extra.length)
        node.toolsets = [...(node.toolsets || []), { id: "native-tools", name: "Project tools", connections: extra }];
    }
    if (node.prompt === undefined && source.prompt && !/^# [^\n]+\n\n(?:Society|Team) id: /.test(source.prompt))
      node.prompt = source.prompt;
    const instructions = typeof source.instructions === "string" ? source.instructions : "";
    if (node.prompt === undefined && source.nativePrompt && !/^# [^\n]+\n\nAgent id: /.test(instructions))
      node.prompt = instructions;
  }
  // The seated organization binds mechanical NPCs to the browser runtime; the design keeps them bodies with none.
  settleBodies(design);
}
