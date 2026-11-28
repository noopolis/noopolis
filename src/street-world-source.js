import { Document, isMap, isPair, isScalar, isSeq, stringify, visit } from "yaml";

const browserWorldLimit = 1024 * 1024;
const options = { lineWidth: 0, flowCollectionPadding: false };
const encoder = new TextEncoder();
const fitsBrowser = source => encoder.encode(source).byteLength <= browserWorldLimit;

// Several short tuples fit on a readable line in a large navigation graph.
function compactRows(label, values) {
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
const mirrored = (a, b) => a.length === b.length && a.every(([p, node], i) => {
  const [q, other] = b[a.length - 1 - i];
  return node === other && Math.abs(p - (1 - q)) < 2e-8;
});
// Each walker of a shared outing may have their own gates; all of them must mirror.
function mirroredWalk(out, back) {
  if (out.reverse_via || back.reverse_via || !mirrored(out.via, back.via)) return false;
  const people = Object.keys(out.by_agent || {});
  if (people.join() !== Object.keys(back.by_agent || {}).join()) return false;
  return people.every(id => {
    const a = out.by_agent[id], b = back.by_agent[id];
    return Object.keys(a).join() === "via" && Object.keys(b).join() === "via" && mirrored(a.via, b.via);
  });
}

export function shareMirroredWalks(world) {
  const routes = Object.entries(world.routes || {}), byEnds = new Map(), alias = new Map();
  const ends = (from, to, route) => JSON.stringify([from, to, route.mode, route.travel_ticks]);
  for (const [id, route] of routes) if (!byEnds.has(ends(route.from, route.to, route))) byEnds.set(ends(route.from, route.to, route), id);
  for (const [id, route] of routes) {
    if (route.mode !== "walk" || route.direction !== "one_way" || !route.walk?.via || alias.has(id)) continue;
    const backId = byEnds.get(ends(route.to, route.from, route)), back = world.routes[backId];
    if (!back || backId === id || alias.has(backId) || [...alias.values()].includes(backId) || back.direction !== "one_way" ||
        Object.keys(back).join() !== Object.keys(route).join() || !mirroredWalk(route.walk, back.walk)) continue;
    alias.set(backId, id);
  }
  if (!alias.size) return world;
  const next = { ...world, routes: {}, rules: {} };
  for (const [id, route] of routes) if (!alias.has(id))
    next.routes[id] = [...alias.values()].includes(id) ? { ...route, direction: "bidirectional" } : route;
  for (const [id, rule] of Object.entries(world.rules || {}))
    next.rules[id] = { ...rule, do: rule.do?.map(action => alias.has(action.route) ? { ...action, route: alias.get(action.route) } : action) };
  return next;
}

// Too large a city first tries the readable compact layouts, then shares mirrored
// walks and tries them again, and only then writes one flow value per entry.
export function streetWorldSource(world) {
  const readable = blockSource(world);
  if (readable) return readable;
  const shared = shareMirroredWalks(world);
  return (shared !== world && blockSource(shared)) || flowSource(shared);
}

function blockSource(world) {
  const readable = stringify(world, { lineWidth: 0 });
  if (!world.navigation || fitsBrowser(readable)) return readable;
  const document = new Document(world, { lineWidth: 0 });
  for (const field of ["routes", "services", "navigation"]) {
    const root = document.get(field, true);
    if (!isMap(root)) continue;
    visit(root, (_, node) => {
      if (isPair(node) && isScalar(node.key) && ["via", "reverse_via"].includes(node.key.value) && isSeq(node.value)) {
        node.value.flow = true;
      }
      if (isSeq(node) && node.items.length >= 2 && node.items.length <= 5 &&
          node.items.every((item, i) => isScalar(item) && (typeof item.value === "number" ||
            (i === 2 && node.items.length === 3 && typeof item.value === "string")))) node.flow = true;
    });
  }
  const compact = document.toString(options);
  if (fitsBrowser(compact)) return compact;
  const { nodes, links, foot_clearance, foot_starts, foot_places, ...attributes } = world.navigation;
  document.delete("navigation");
  const details = Object.keys(attributes).length
    ? stringify(attributes, options).trimEnd().split("\n").map(line => "  " + line).join("\n") + "\n" : "";
  const tables = Object.entries({ nodes, links, foot_clearance, foot_starts, foot_places })
    .filter(([, values]) => values).map(([key, values]) => compactRows(key, values)).join("\n");
  const navigation = "navigation:\n" + tables + "\n" + details;
  const compactTables = document.toString(options) + navigation;
  if (fitsBrowser(compactTables)) return compactTables;
  if (Object.keys(world.routes || {}).length) {
    document.delete("routes");
    const rows = Object.entries(world.routes).map(([id, route]) => "  " + JSON.stringify(id) + ": " + JSON.stringify(route));
    const compactRoutes = document.toString(options) + "routes:\n" + rows.join("\n") + "\n" + navigation;
    if (fitsBrowser(compactRoutes)) return compactRoutes;
  }
}

// Dense worlds can also require flow values on their services and rules.
function flowSource(world) {
  const sections = [];
  for (const [key, value] of Object.entries(world)) {
    if (value && typeof value === "object" && !Array.isArray(value) && Object.keys(value).length) {
      sections.push(key + ":");
      for (const [id, entry] of Object.entries(value)) sections.push("  " + JSON.stringify(id) + ": " + JSON.stringify(entry));
    } else sections.push(stringify({ [key]: value }, options).trimEnd());
  }
  const namedRows = sections.join("\n") + "\n";
  return fitsBrowser(namedRows) ? namedRows : JSON.stringify(world) + "\n";
}
