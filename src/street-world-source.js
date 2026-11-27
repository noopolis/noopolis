import { Document, isMap, isScalar, isSeq, stringify, visit } from "yaml";

const browserWorldLimit = 1024 * 1024;

// Large city sources have thousands of numeric waypoint tuples. Keep their
// coordinates together on one line while retaining normal block YAML for
// the services, routes, rules and all text an author edits.
export function streetWorldSource(world) {
  const readable = stringify(world, { lineWidth: 0 });
  if (!world.navigation || new TextEncoder().encode(readable).length <= browserWorldLimit) return readable;
  const document = new Document(world, { lineWidth: 0 });
  for (const field of ["routes", "services", "navigation"]) {
    const root = document.get(field, true);
    if (!isMap(root)) continue;
    visit(root, (_, node) => {
      if (isSeq(node) && node.items.length >= 2 && node.items.length <= 5 &&
          node.items.every(item => isScalar(item) && typeof item.value === "number")) node.flow = true;
    });
  }
  return document.toString({ lineWidth: 0 });
}
