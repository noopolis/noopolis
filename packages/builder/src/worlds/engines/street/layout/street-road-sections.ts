// @ts-nocheck
const length = (a, b) => Math.hypot(...b.map((v, i) => v - a[i]));

// A street section runs between two junctions. Door, stop, parking and bridge
// elevation pins do not divide a block into new roads.
export function gridRoadSections(center, widthAt, bridgeAt) {
  const atJunction = node => {
    if (node.out.size !== 2) return true;
    const [a, b] = [...node.out.keys()].map(n => n.at);
    return Math.abs((a[0] - node.at[0]) * (b[2] - node.at[2]) -
      (a[2] - node.at[2]) * (b[0] - node.at[0])) > .0001;
  };
  const seen = new Set(), sections = [];
  for (const node of center.nodes.values()) {
    if (!atJunction(node)) continue;
    for (const [next, first] of node.out) {
      if (seen.has(first)) continue;
      const points = [node.at], edges = [];
      let previous = node, current = next;
      while (true) {
        const forward = previous.out.get(current), backward = current.out.get(previous);
        seen.add(forward);
        seen.add(backward);
        edges.push(forward, backward);
        points.push(current.at);
        if (atJunction(current)) break;
        const next = [...current.out.keys()].find(neighbor => neighbor !== previous);
        previous = current;
        current = next;
      }
      const vertical = Math.abs(points[0][0] - points.at(-1)[0]) < .00001;
      const axis = vertical ? 2 : 0, across = vertical ? 0 : 2;
      if (points[0][axis] > points.at(-1)[axis]) points.reverse();
      sections.push({ points, edges, axis, offset: points[0][across], vertical, halfWidth: widthAt(points, vertical) });
    }
  }
  const roads = [];
  for (const vertical of [false, true]) {
    const grid = sections.filter(section => section.vertical === vertical).sort((a, b) =>
      a.offset - b.offset || a.points[0][a.axis] - b.points[0][b.axis]);
    let previousOffset, line = 0, block = 0;
    for (const section of grid) {
      if (previousOffset !== section.offset) {
        previousOffset = section.offset;
        line++;
        block = 0;
      }
      block++;
      const kind = vertical ? "Avenue" : "Street", bridge = bridgeAt(section.points, vertical);
      const id = kind.toLowerCase() + "/" + line + "/" + block;
      for (const edge of section.edges) edge.section = id;
      const label = (bridge ? bridge + " · " : "") + kind + " " + line + " · block " + block;
      roads.push({ id, label, kind: "road", points: section.points, halfWidth: section.halfWidth });
    }
  }
  return roads;
}

export function scopedSection(id, scope) {
  return id.startsWith("walk/") ? "walk/" + scope + "/" + id.slice(5) : scope + "/" + id;
}

export function placeRoad(section, scope, transform, name) {
  const points = section.points.map(transform), p = section.points[0], end = section.points.at(-1);
  const dx = end[0] - p[0], dz = end[2] - p[2], span = Math.hypot(dx, dz);
  const side = span ? [-dz / span, dx / span] : [1, 0];
  const margin = transform([p[0] + side[0] * section.halfWidth, p[1], p[2] + side[1] * section.halfWidth]);
  return {
    ...section, id: scopedSection(section.id, scope), label: (name || scope) + " · " + section.label,
    points, halfWidth: length(points[0], margin)
  };
}
