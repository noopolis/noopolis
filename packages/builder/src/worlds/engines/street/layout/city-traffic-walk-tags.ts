// Class tags on the walk links where cars meet the pavement, so road profiles never enter the walk graph.
// Tags only walk links incident to `boundaryNodes` (home_curb nodes) plus crossing links so cars/vans/taxis
// can never enter the walk component while keeping thousands of interior walk links compact (Branch 2).
export function tagBoundaryWalkLinks(
  nav: { links?: unknown[][] | undefined },
  boundaryNodes: ReadonlySet<number>,
): void {
  const links = nav.links ?? [];
  for (const link of links) {
    const [from, to, third, fourth] = link;
    if (typeof from !== "number" || typeof to !== "number") continue;
    const isWalkStr = typeof third === "string" && third.startsWith("walk/");
    const isUntaggedObj = third !== null && typeof third === "object" && !("classes" in (third as Record<string, unknown>));
    const isUntagged = third === undefined || isUntaggedObj;
    if (!isWalkStr && !isUntagged) continue;
    const isCrossing = isWalkStr && third.includes("crossing");
    if (!isCrossing && !boundaryNodes.has(from) && !boundaryNodes.has(to)) continue;
    const classes = isCrossing ? ["w", "x"] : ["w"];
    if (isWalkStr) {
      if (fourth && typeof fourth === "object") (fourth as Record<string, unknown>).classes = classes;
      else link[3] = { classes };
    } else if (isUntaggedObj) {
      (third as Record<string, unknown>).classes = classes;
    } else {
      link[2] = { classes };
    }
  }
}
