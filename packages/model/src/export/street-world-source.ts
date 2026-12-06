import { stringify } from "yaml";
import { upgradeSimfileWorld, type SimGate, type SimRoute, type SimRule, type SimWalk, type SimWorld } from "../project/simfile.ts";

export const MAX_WORLD_UTF8_BYTES = 1024 * 1024;
const options: { lineWidth: number; flowCollectionPadding: boolean } = { lineWidth: 0, flowCollectionPadding: false };
const encoder = new TextEncoder();
export const utf8ByteLength = (source: string): number => encoder.encode(source).byteLength;
const fitsBrowser = (source: string): boolean => utf8ByteLength(source) <= MAX_WORLD_UTF8_BYTES;

// Several short tuples fit on a readable line in a large navigation graph.
function compactRows(label: string, values: unknown[] | Record<string, unknown>): string {
  const rows = Array.isArray(values) ? values.map(row => JSON.stringify(row)) :
    Object.entries(values).map(([key, value]) => JSON.stringify(key) + ":" + JSON.stringify(value));
  const map = !Array.isArray(values);
  const lines = ["  " + label + ": " + (map ? "{" : "[")];
  let line = "    ";
  for (const [i, row] of rows.entries()) {
    const cell = row + (i + 1 < rows.length ? "," : "");
    if (line.length > 4 && line.length + cell.length > 105) {
      lines.push(line.trimEnd());
      line = "    ";
    }
    line += cell + " ";
  }
  lines.push(line.trimEnd(), map ? "  }" : "  ]");
  return lines.join("\n");
}

// Large city sources have thousands of numeric waypoint tuples. Keep their
// coordinates together on one line while retaining normal block YAML for
// the services, routes, rules and all text an author edits.
// The engine walks a bidirectional route backwards along its reversed gates. A
// return walk that is exactly that mirror can share its outbound route.
// Gate progress rounds to 1e-3 (or finer when two gates sit closer), so a
// reversed pair of close gates can differ by up to half a thousandth.
const mirrored = (a: SimGate[], b: SimGate[]): boolean => a.length === b.length && a.every(([p, node], i) => {
  const [q, other] = b[a.length - 1 - i] as SimGate;
  return node === other && Math.abs(p - (1 - q)) <= 1e-3;
});
// Each walker of a shared outing may have their own gates; all of them must mirror.
function mirroredWalk(out: SimWalk, back: SimWalk): boolean {
  if (out.reverse_via || back.reverse_via || !mirrored(out.via, back.via)) return false;
  const people = Object.keys(out.by_agent || {}).sort();
  if (people.join() !== Object.keys(back.by_agent || {}).sort().join()) return false;
  return people.every(id => {
    const a = out.by_agent?.[id], b = back.by_agent?.[id];
    return !!a && !!b && Object.keys(a).join() === "via" && Object.keys(b).join() === "via" && mirrored(a.via, b.via);
  });
}

export function shareMirroredWalks(world: SimWorld): SimWorld {
  const routes = Object.entries(world.routes || {}), byEnds = new Map<string, string[]>(), alias = new Map<string, string>(), kept = new Set<string>();
  const ends = (from: string, to: string, route: SimRoute) => JSON.stringify([from, to, route.mode, route.travel_ticks]);
  for (const [id, route] of routes) {
    const key = ends(route.from, route.to, route);
    const list = byEnds.get(key);
    if (list) list.push(id);
    else byEnds.set(key, [id]);
  }
  for (const [id, route] of routes) {
    const walk = route.walk;
    if (route.mode !== "walk" || route.direction !== "one_way" || !walk?.via || alias.has(id)) continue;
    const candidates = byEnds.get(ends(route.to, route.from, route));
    const backId = candidates?.find((candidate) => {
      const back = world.routes?.[candidate];
      return !!back && candidate !== id && !alias.has(candidate) && !kept.has(candidate) && back.direction === "one_way" &&
        Object.keys(back).join() === Object.keys(route).join() && !!back.walk && mirroredWalk(walk, back.walk);
    });
    if (backId === undefined) continue;
    alias.set(backId, id);
    kept.add(id);
  }
  if (!alias.size) return world;
  const nextRoutes: Record<string, SimRoute> = {}, nextRules: Record<string, SimRule> = {};
  const next: SimWorld = { ...world, routes: nextRoutes, rules: nextRules };
  for (const [id, route] of routes) if (!alias.has(id))
    nextRoutes[id] = kept.has(id) ? { ...route, direction: "bidirectional" } : route;
  for (const [id, rule] of Object.entries(world.rules || {}))
    nextRules[id] = { ...rule, do: rule.do?.map(action => action.route !== undefined && alias.has(action.route) ? { ...action, route: alias.get(action.route) } : action) };
  return next;
}

// Too large a city first tries the readable compact layouts, then shares mirrored
// walks and tries them again, and only then writes one flow value per entry.
// Every returned source is checked against MAX_WORLD_UTF8_BYTES (1,048,576 UTF-8 bytes),
// which also bounds UTF-16 code units and folder re-open reads for multi-byte scripts.
export function streetWorldSource(input: SimWorld): string {
  const world = upgradeSimfileWorld(input);
  let navTables: string | undefined;
  const getNavTables = (): string => (navTables ??= buildNavigationTables(world.navigation!));
  const readable = blockSource(world, getNavTables);
  if (readable) return written(readable, world);
  const shared = shareMirroredWalks(world);
  const output = (shared !== world && blockSource(shared, getNavTables)) || flowSource(shared);
  const bytes = utf8ByteLength(output);
  if (bytes > MAX_WORLD_UTF8_BYTES) {
    throw new RangeError(
      `Compiled Simfile exceeds the ${MAX_WORLD_UTF8_BYTES}-byte UTF-8 cap (${bytes} bytes).`,
    );
  }
  return written(output, shared);
}

// The source streetWorldSource wrote last and the world it wrote it from. Reading a large city's source back costs
// a third of its compile; a reader handed that same text takes the world instead.
let last: { source: string; world: SimWorld } | undefined;
const written = (source: string, world: SimWorld): string => ((last = { source, world }), source);

/** The world streetWorldSource just wrote as `source`, or undefined for any other text. Read-only. */
export const writtenWorld = (source: string): SimWorld | undefined => last?.source === source ? last.world : undefined;

// Strict lower bound on block-YAML byte size so dense city worlds skip a doomed full stringify pass.
function minBlockYamlBytes(value: unknown, depth: number): number {
  if (value === undefined) return 0;
  if (typeof value === "string") return value.length + 1;
  if (typeof value === "number" || typeof value === "boolean" || value === null) return String(value).length + 1;
  if (Array.isArray(value)) {
    let total = 0;
    const prefix = depth * 2 + 2;
    for (const item of value) total += prefix + minBlockYamlBytes(item, depth + 1);
    return total;
  }
  if (typeof value === "object") {
    let total = 0;
    const indent = depth * 2;
    for (const [key, entry] of Object.entries(value)) {
      if (entry === undefined) continue;
      total += indent + key.length + 2 + minBlockYamlBytes(entry, depth + 1);
    }
    return total;
  }
  return 0;
}

const isShortTuple = (value: unknown): value is readonly unknown[] =>
  Array.isArray(value) && value.length >= 2 && value.length <= 5 &&
  value.every((item, i) => typeof item === "number"
    || (i === 2 && (value.length === 3 || value.length === 4) && typeof item === "string")
    || (item !== null && typeof item === "object" && !Array.isArray(item) && i === value.length - 1 && (i === 2 || i === 3)));

function formatYamlScalar(value: unknown): string {
  if (typeof value === "number") return Number.isFinite(value) ? (Object.is(value, -0) ? "0" : String(value)) : JSON.stringify(value);
  if (typeof value === "boolean" || value === null) return String(value);
  if (typeof value === "string") return isPlainYaml(value) ? value : JSON.stringify(value);
  return JSON.stringify(value);
}

function formatFlowArray(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(formatFlowArray).join(", ") + "]";
  if (value && typeof value === "object") return compactYamlFlow(value);
  return formatYamlScalar(value);
}

const isShortScalarArray = (value: unknown): boolean =>
  Array.isArray(value) && value.length > 0 && value.length <= 8 &&
  value.every((item) => typeof item === "string" || typeof item === "number");

const isCompactObject = (value: unknown): value is Record<string, unknown> => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const entries = Object.entries(value).filter(([, entry]) => entry !== undefined);
  if (!entries.length || entries.length > 6) return false;
  return entries.every(([, entry]) =>
    typeof entry === "string" || typeof entry === "number" || typeof entry === "boolean" || isShortScalarArray(entry));
};

function emitCompactEntry(key: string, value: unknown, prefix: string, childIndent: string, lines: string[]): void {
  const label = formatYamlScalar(key);
  if ((key === "via" || key === "reverse_via" || key === "classes") && Array.isArray(value)) {
    lines.push(prefix + label + ": " + formatFlowArray(value));
  } else if (isShortTuple(value) || isShortScalarArray(value)) {
    lines.push(prefix + label + ": " + formatFlowArray(value));
  } else if (isCompactObject(value)) {
    const flow = compactYamlFlow(value);
    if (prefix.length + label.length + 2 + flow.length <= 120) {
      lines.push(prefix + label + ": " + flow);
      return;
    }
    lines.push(prefix + label + ":");
    emitCompactBlock(value, childIndent, lines);
  } else if (value && typeof value === "object") {
    if (Array.isArray(value)) {
      if (!value.length) lines.push(prefix + label + ": []");
      else { lines.push(prefix + label + ":"); emitCompactBlock(value, childIndent, lines); }
    } else {
      const entries = Object.entries(value).filter(([, entry]) => entry !== undefined);
      if (!entries.length) lines.push(prefix + label + ": {}");
      else { lines.push(prefix + label + ":"); emitCompactBlock(value, childIndent, lines); }
    }
  } else {
    lines.push(prefix + label + ": " + formatYamlScalar(value));
  }
}

function emitCompactBlock(value: unknown, indent: string, lines: string[]): void {
  if (Array.isArray(value)) {
    for (const item of value) {
      if (isShortTuple(item)) lines.push(indent + "- " + formatFlowArray(item));
      else if (isCompactObject(item)) {
        const flow = compactYamlFlow(item);
        if (indent.length + 2 + flow.length <= 120) { lines.push(indent + "- " + flow); continue; }
        const entries = Object.entries(item).filter(([, entry]) => entry !== undefined);
        let first = true;
        for (const [k, v] of entries) {
          emitCompactEntry(k, v, first ? indent + "- " : indent + "  ", indent + "    ", lines);
          first = false;
        }
      } else if (item && typeof item === "object" && !Array.isArray(item)) {
        const entries = Object.entries(item).filter(([, entry]) => entry !== undefined);
        if (!entries.length) { lines.push(indent + "- {}"); continue; }
        let first = true;
        for (const [k, v] of entries) {
          emitCompactEntry(k, v, first ? indent + "- " : indent + "  ", indent + "    ", lines);
          first = false;
        }
      } else lines.push(indent + "- " + formatFlowArray(item));
    }
    return;
  }
  if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      if (v === undefined) continue;
      emitCompactEntry(k, v, indent, indent + "  ", lines);
    }
  }
}

const COMPACT_SECTIONS = new Set(["routes", "services", "navigation", "groups", "movement_profiles", "actors", "places", "variables", "access", "policies"]);

function emitCompactWorld(world: SimWorld, skip?: ReadonlySet<string>): string {
  const parts: string[] = [];
  let plain: Record<string, unknown> = {};
  const flushPlain = (): void => {
    if (!Object.keys(plain).length) return;
    parts.push(stringify(plain, options).trimEnd());
    plain = {};
  };
  for (const [key, value] of Object.entries(world)) {
    if (value === undefined || skip?.has(key)) continue;
    if (COMPACT_SECTIONS.has(key) && value && typeof value === "object" && !Array.isArray(value)) {
      flushPlain();
      const lines = [key + ":"];
      emitCompactBlock(value, "  ", lines);
      parts.push(lines.join("\n"));
    } else {
      plain[key] = value;
    }
  }
  flushPlain();
  return parts.join("\n") + "\n";
}

function buildNavigationTables(nav: NonNullable<SimWorld["navigation"]>): string {
  const { nodes, links, foot_clearance, foot_starts, foot_places, openings, ...attributes } = nav;
  const details = Object.keys(attributes).length
    ? stringify(attributes, options).trimEnd().split("\n").map(line => "  " + line).join("\n") + "\n" : "";
  const tables = Object.entries({ nodes, links, foot_clearance, foot_starts, foot_places, openings })
    .filter(([, values]) => values).map(([key, values]) => compactRows(key, values as unknown[] | Record<string, unknown>)).join("\n");
  return "navigation:\n" + tables + "\n" + details;
}

function blockSource(world: SimWorld, getNavTables?: () => string): string | undefined {
  if (!world.navigation || minBlockYamlBytes(world, 0) <= MAX_WORLD_UTF8_BYTES) {
    const readable = stringify(world, { lineWidth: 0 });
    if (fitsBrowser(readable)) return readable;
  }
  if (!world.navigation) return undefined;
  // Build non-navigation, non-routes sections once and reuse across all compact layouts.
  const rest = emitCompactWorld(world, new Set(["navigation", "routes"]));
  const restBytes = utf8ByteLength(rest);
  if (restBytes > MAX_WORLD_UTF8_BYTES) return undefined;
  const routesObj = world.routes;
  const hasRoutes = !!routesObj && Object.keys(routesObj).length > 0;
  const routesBlock = hasRoutes ? (() => {
    const lines = ["routes:"];
    emitCompactBlock(routesObj, "  ", lines);
    return lines.join("\n") + "\n";
  })() : "";
  const routesBytes = routesBlock ? utf8ByteLength(routesBlock) : 0;
  const navMinCompactBytes =
    (Array.isArray(world.navigation.nodes) ? world.navigation.nodes.length : 0) * 16 +
    (Array.isArray(world.navigation.links) ? world.navigation.links.length : 0) * 14;
  if (restBytes + routesBytes + navMinCompactBytes <= MAX_WORLD_UTF8_BYTES) {
    const navCompact = emitCompactWorld({ navigation: world.navigation } as SimWorld);
    if (restBytes + routesBytes + utf8ByteLength(navCompact) <= MAX_WORLD_UTF8_BYTES) {
      return rest + routesBlock + navCompact;
    }
  }
  const navigation = getNavTables ? getNavTables() : buildNavigationTables(world.navigation);
  const navBytes = utf8ByteLength(navigation);
  if (restBytes + navBytes > MAX_WORLD_UTF8_BYTES) return undefined;
  if (restBytes + routesBytes + navBytes <= MAX_WORLD_UTF8_BYTES) return rest + routesBlock + navigation;
  if (hasRoutes) {
    const rows = Object.entries(routesObj).map(([id, route]) => "  " + JSON.stringify(id) + ": " + JSON.stringify(route));
    const compactRoutes = rest + "routes:\n" + rows.join("\n") + "\n" + navigation;
    if (fitsBrowser(compactRoutes)) return compactRoutes;
  }
}

// Dense worlds can also require flow values on their services and rules.
const PLAIN_YAML_SCALAR = /^(?:[A-Za-z_][A-Za-z0-9_./-]*|[0-9]+(?:[A-Za-z][A-Za-z0-9_.-]*|\.\.[0-9]+))$/;
const YAML_KEYWORDS = new Set(["true", "false", "null", "yes", "no", "on", "off", "y", "n", "inf", "nan"]);
const isPlainYaml = (value: string): boolean => PLAIN_YAML_SCALAR.test(value) && !YAML_KEYWORDS.has(value.toLowerCase());
const isPlainKey = (value: string): boolean => isPlainYaml(value) || /^[0-9]+$/.test(value);

function compactYamlFlow(value: unknown): string {
  if (typeof value === "string") return isPlainYaml(value) ? value : JSON.stringify(value);
  if (typeof value === "number" || typeof value === "boolean" || value === null) return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(compactYamlFlow).join(",") + "]";
  if (value && typeof value === "object") {
    const parts: string[] = [];
    for (const [key, entry] of Object.entries(value)) {
      if (entry === undefined) continue;
      const serialized = compactYamlFlow(entry);
      const plainKey = isPlainKey(key);
      const sep = plainKey && serialized[0] !== "[" && serialized[0] !== "{" ? ": " : ":";
      parts.push((plainKey ? key : JSON.stringify(key)) + sep + serialized);
    }
    return "{" + parts.join(",") + "}";
  }
  return "null";
}

function flowSource(world: SimWorld): string {
  const sections: string[] = [];
  for (const [key, value] of Object.entries(world)) {
    if (value && typeof value === "object" && !Array.isArray(value) && Object.keys(value).length) {
      sections.push(key + ":");
      for (const [id, entry] of Object.entries(value)) sections.push("  " + JSON.stringify(id) + ": " + JSON.stringify(entry));
    } else sections.push(stringify({ [key]: value }, options).trimEnd());
  }
  const namedRows = sections.join("\n") + "\n";
  if (fitsBrowser(namedRows)) return namedRows;
  const compact = JSON.stringify(world);
  if (fitsBrowser(compact + "\n")) return compact + "\n";
  if (fitsBrowser(compact)) return compact;
  const yamlFlow = compactYamlFlow(world);
  return fitsBrowser(yamlFlow + "\n") ? yamlFlow + "\n" : yamlFlow;
}
