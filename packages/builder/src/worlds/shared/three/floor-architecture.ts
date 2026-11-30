// @ts-nocheck
// The tread hit areas, landings and cut wall edges have the same meaning in every view.
export function staircase(mesh, owner, x, y, z, index, count, scale = 1) {
  if (count < 2) return null;
  for (let step = 0; step < 7; step++) {
    const up = index === 0 || (index < count - 1 && step >= 3);
    mesh.tag("@stairs/" + (index + (up ? 1 : -1)));
    mesh.box(
      x + (step - 3) * 0.28 * scale,
      y,
      z,
      0.28 * scale,
      (0.12 + step * 0.14) * scale,
      1.14 * scale,
      "#aa9478",
    );
  }
  mesh.tag(owner);
  mesh.box(x, y + 0.95 * scale, z - 0.62 * scale, 2.12 * scale, 0.07 * scale, 0.07 * scale, "#687d74");
  return { index, at: [x, y + 1.05 * scale, z],
    foot: [x - .98 * scale, y, z], top: [x + .98 * scale, y + .96 * scale, z] };
}

export function floorFacing(yaw, plan) {
  const side = (n) => (plan || Math.abs(n) < 0.025 ? 0 : Math.sign(n));
  return { frontX: side(Math.sin(yaw)), frontZ: side(Math.cos(yaw)) };
}

export const floorCoverOpacity = (position, index) => Math.max(0, Math.min(1, position + 1 - index));

export function floorWalls(x, z, width, depth, sill, ceiling, partitions, frontX, frontZ) {
  const left = x - width / 2,
    right = x + width / 2,
    back = z - depth / 2,
    front = z + depth / 2;
  const perimeter = [
    [left, sill, back],
    [right, sill, back],
    [right, sill, front],
    [left, sill, front],
  ];
  const contours = [];
  function trace(a, b, exterior) {
    contours.push({ exterior, corners: [a, [a[0], ceiling, a[2]], [b[0], ceiling, b[2]], b] });
  }
  for (const [a, b] of partitions) trace(a, b, false);
  if (frontX) {
    const side = frontX > 0 ? right : left;
    trace([side, sill, back], [side, sill, front], true);
  }
  if (frontZ) {
    const side = frontZ > 0 ? front : back;
    trace([left, sill, side], [right, sill, side], true);
  }
  return { perimeter, contours };
}

export function moveWalls(walls, project) {
  return {
    perimeter: walls.perimeter.map(project),
    contours: walls.contours.map((w) => ({ ...w, corners: w.corners.map(project) })),
  };
}

// The lower floor stays visible through the upper floor as its cover fades.
export function floorSection(position, read) {
  const index = Math.floor(position),
    fraction = floorCoverOpacity(position, index + 1);
  const lower = read(index);
  if (!fraction) return { stairs: lower.stairs, layers: lower.layers, walls: [lower] };
  const upper = read(index + 1);
  return {
    stairs: lower.stairs &&
      upper.stairs && {
        index: Math.round(position),
        at: lower.stairs.at.map((start, i) => start + (upper.stairs.at[i] - start) * fraction),
      },
    layers: [
      ...lower.layers,
      ...(upper.coverLayers || upper.layers).map((layer) => ({ ...layer, alpha: layer.alpha * fraction })),
    ],
    walls: [
      { ...lower, outlineOpacity: lower.outlineOpacity * (1 - fraction) },
      { ...upper, outlineOpacity: upper.outlineOpacity * fraction },
    ],
  };
}
