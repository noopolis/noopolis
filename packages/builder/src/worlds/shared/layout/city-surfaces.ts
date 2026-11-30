// @ts-nocheck
// Vertical intersections with the actual mesh, shared by weather and rooftop fixtures.
export function citySurfaceIndex(bounds, faces, isPavement = () => false) {
  const [left, right, back, front] = bounds;
  const cell = Math.max(2, (right - left) / 64, (front - back) / 64);
  const columns = 1 + Math.floor((right - left) / cell);
  const rows = 1 + Math.floor((front - back) / cell);
  const bins = new Array(columns * rows);
  const column = x => Math.floor((x - left) / cell);
  const row = z => Math.floor((z - back) / cell);
  let height = 0;

  for (const face of faces) {
    if (face.figure) continue;
    const a = face.points[0];
    for (let i = 2; i < face.points.length; i++) {
      const b = face.points[i - 1], c = face.points[i];
      const bx = b[0] - a[0], bz = b[2] - a[2], cx = c[0] - a[0], cz = c[2] - a[2];
      const det = bx * cz - bz * cx;
      if (Math.abs(det) < 1e-6) continue;
      const top = Math.max(a[1], b[1], c[1]);
      // Cache the two barycentric weights for vertical rays through this triangle.
      const tri = { x: a[0], z: a[2], y: a[1], by: b[1] - a[1], cy: c[1] - a[1],
        ux: cz / det, uz: -cx / det, vx: -bz / det, vz: bx / det, top, ground: isPavement(face, top) };
      const x0 = Math.max(0, column(Math.min(a[0], b[0], c[0])));
      const x1 = Math.min(columns - 1, column(Math.max(a[0], b[0], c[0])));
      const z0 = Math.max(0, row(Math.min(a[2], b[2], c[2])));
      const z1 = Math.min(rows - 1, row(Math.max(a[2], b[2], c[2])));
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++)
        (bins[z * columns + x] ??= []).push(tri);
      height = Math.max(height, top);
    }
  }
  for (const bin of bins) bin?.sort((a, b) => b.top - a.top);

  function sample(x, z, groundOnly, ceiling = Infinity) {
    if (x < left || x > right || z < back || z > front) return -Infinity;
    let best = -Infinity;
    const bin = bins[row(z) * columns + column(x)];
    if (bin) for (const t of bin) {
      if (t.top <= best) break;
      if (groundOnly && !t.ground) continue;
      const dx = x - t.x, dz = z - t.z;
      const u = dx * t.ux + dz * t.uz, v = dx * t.vx + dz * t.vz;
      if (u < -1e-7 || v < -1e-7 || u + v > 1.0000001) continue;
      const y = t.y + u * t.by + v * t.cy;
      if (y <= ceiling) best = Math.max(best, y);
    }
    return best;
  }
  return { height, sample };
}
