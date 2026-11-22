const iron = "#324e4e",
  curb = "#c4b8a0",
  leafColors = ["#7b9366", "#94aa74", "#6a8b67"];

export function plant(m, x, y, z, size = 1) {
  m.tube(x, y + size * 0.21, z, size * 0.26, size * 0.42, "#ae7954");
  m.tube(x, y + size * 0.42, z, size * 0.28, size * 0.08, "#d19a70");
  for (let i = 0; i < 7; i++) {
    const a = i * 2.399,
      h = size * (0.43 + (i % 3) * 0.15);
    const end = [x + Math.cos(a) * size * 0.29, y + size * 0.45 + h, z + Math.sin(a) * size * 0.26];
    m.rod([x, y + size * 0.39, z], end, size * 0.018, "#526d50");
    m.leaf(...end, size * 0.14, size * 0.24, size * 0.11, leafColors[i % 3], a);
  }
}

function streetTree(m, x, z, scale) {
  const y = -0.39;
  m.box(x, y, z, 1.55, 0.08, 1.42, "#918c73");
  m.box(x, y + 0.05, z, 1.34, 0.08, 1.24, "#5c604c");
  for (const dx of [-0.53, -0.32, 0.32, 0.53]) m.box(x + dx, y + 0.11, z, 0.045, 0.035, 1.23, iron);
  for (const dz of [-0.47, -0.29, 0.29, 0.47]) m.box(x, y + 0.12, z + dz, 1.32, 0.028, 0.04, iron);
  m.rod([x, y, z], [x + 0.06, y + 2.3 * scale, z], 0.14 * scale, "#756244");
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4,
      r = scale * (i === 6 ? 0 : 0.6),
      h = (i === 6 ? 3.65 : 2.85 + (i % 3) * 0.14) * scale;
    const px = x + Math.cos(a) * r,
      pz = z + Math.sin(a) * r;
    m.rod([x, y + 1.1 * scale, z], [px, y + h - 0.35 * scale, pz], 0.07 * scale, "#82704d");
    m.leaf(px, y + h, pz, 0.85 * scale, 0.9 * scale, 0.81 * scale, leafColors[i % 3], a);
  }
}

function lamp(m, x, z) {
  m.tube(x, -0.24, z, 0.2, 0.3, iron);
  m.tube(x, 1.06, z, 0.065, 2.65, iron);
  m.rod([x, 2.32, z], [x - 0.56, 2.61, z], 0.059, iron);
  m.box(x - 0.6, 2.59, z, 0.53, 0.095, 0.25, iron);
  m.box(x - 0.6, 2.53, z, 0.46, 0.04, 0.21, "#fff0c6");
}

function bicycle(m, x, z) {
  const frame = "#b46145",
    y = -0.06;
  const a = [x - 0.53, y, z],
    b = [x - 0.18, y + 0.48, z],
    c = [x + 0.03, y + 0.04, z],
    d = [x + 0.39, y + 0.45, z],
    e = [x + 0.58, y, z];
  for (const p of [a, e]) {
    m.wheel(...p, 0.34, "#323d3b");
    for (let i = 0; i < 4; i++) {
      const angle = (i * Math.PI) / 4,
        dx = 0.31 * Math.cos(angle),
        dy = 0.31 * Math.sin(angle);
      m.rod([p[0] - dx, y - dy, z], [p[0] + dx, y + dy, z], 0.01, "#999f91");
    }
  }
  for (const [p, q] of [
    [a, b],
    [a, c],
    [b, c],
    [b, d],
    [c, d],
    [d, e],
  ])
    m.rod(p, q, 0.035, frame);
  m.box(x - 0.19, y + 0.55, z, 0.21, 0.065, 0.14, "#483f35");
  m.rod(d, [x + 0.36, y + 0.68, z], 0.028, iron);
  m.box(x + 0.37, y + 0.68, z, 0.075, 0.052, 0.3, iron);
}

export function streetBlock(m) {
  const stone = "#cbbfa7",
    road = "#515e60",
    paint = "#e4dac1";
  m.tag(null);
  m.box(0.96, -0.88, 1.68, 21.62, 0.35, 14.72, "#34484b");
  m.box(0.96, -0.68, 1.68, 21.62, 0.1, 14.72, road);
  m.box(-0.64, -0.55, -0.14, 18.33, 0.25, 11.19, stone);
  for (let x = -9.4; x < 8.2; x += 0.85) m.box(x, -0.485, 5.43, 0.835, 0.22, 0.18, curb);
  for (let z = -5.25; z < 5.4; z += 0.85) m.box(8.49, -0.485, z, 0.18, 0.22, 0.835, curb);
  for (let x = -9.68; x < 8.4; x += 1.05) m.box(x, -0.419, 4.75, 0.014, 0.013, 1.23, "#a79d88");
  for (let z = -5.47; z < 5.3; z += 0.91) m.box(7.88, -0.419, z, 1.12, 0.013, 0.016, "#ac9e88");
  for (let x = -9.1; x < 5.2; x += 2.05) m.box(x, -0.617, 7.33, 1.01, 0.018, 0.077, paint);
  for (let z = -5.1; z < 2.8; z += 1.65) m.box(10.26, -0.617, z, 0.078, 0.018, 0.78, paint);
  for (let x = 5.8; x < 7.7; x += 0.44) m.box(x, -0.615, 7.31, 0.26, 0.018, 2.82, paint);
  for (let z = 3.35; z < 5.1; z += 0.43) m.box(10.13, -0.615, z, 2.45, 0.018, 0.24, paint);
  m.box(5.05, -0.616, 8.13, 0.13, 0.019, 1.12, paint);
  m.box(11.05, -0.616, 2.6, 1.14, 0.019, 0.13, paint);
  for (const [x, z] of [
    [-5.7, 7.95],
    [10.7, -2.75],
  ]) {
    m.tube(x, -0.61, z, 0.31, 0.032, "#414e4e");
    m.tube(x, -0.588, z, 0.25, 0.02, "#67706b");
    for (const dx of [-0.11, 0, 0.11]) m.box(x + dx, -0.575, z, 0.035, 0.012, 0.29, "#495351");
  }
  streetTree(m, -8.55, 1.9, 0.9);
  streetTree(m, 7.72, -4.65, 0.84);
  lamp(m, -7.65, 4.85);
  lamp(m, 7.84, 2.9);
  bicycle(m, -6.37, 4.56);
  for (const x of [4.92, 5.57, 6.22]) {
    m.tube(x, -0.13, 5.1, 0.082, 0.59, iron);
    m.tube(x, 0.13, 5.1, 0.087, 0.06, "#e2c899");
  }
  // A bench and a street edition box sit outside the front entrance.
  for (const x of [-5.0, -3.66]) m.box(x, -0.1, 4.79, 0.095, 0.63, 0.54, iron);
  for (const dz of [-0.19, 0, 0.19]) m.box(-4.32, 0.17, 4.75 + dz, 1.8, 0.12, 0.14, "#ae825e");
  for (const y of [0.45, 0.67]) m.box(-4.32, y, 4.49, 1.8, 0.13, 0.09, "#b58c62");
  for (const x of [-5.0, -3.66]) m.box(x, 0.35, 4.5, 0.07, 0.7, 0.07, iron);
  m.box(-1.88, -0.11, 4.73, 0.23, 0.63, 0.2, iron);
  m.box(-1.88, 0.44, 4.73, 0.7, 0.74, 0.58, "#477c70");
  m.box(-1.88, 0.83, 4.73, 0.74, 0.08, 0.64, "#32605b");
  m.box(-1.88, 0.51, 5.035, 0.51, 0.37, 0.02, "#ead9b1");
  for (let i = 0; i < 3; i++) m.box(-1.88, 0.57 - i * 0.067, 5.052, 0.35, 0.018, 0.012, iron);
}
