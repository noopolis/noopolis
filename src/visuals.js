export const palettes = {
  blue: { ink: "#4057bb", deep: "#2b408e", light: "#e2e7fb", mid: "#a9b8ee", face: "#c6d0f5" },
  coral: { ink: "#ae513d", deep: "#873b2e", light: "#f8dfd2", mid: "#e3ae96", face: "#f2c7ad" },
  green: { ink: "#38755c", deep: "#295d49", light: "#d9eadd", mid: "#95bca1", face: "#b7d6bc" },
  gold: { ink: "#8e6a27", deep: "#735322", light: "#f6e9c6", mid: "#d3ba79", face: "#e8d49d" },
};
const paths = {
  map: "M12 7V11M5 15V11H19V15M9 3H15V7H9ZM2 15H8V20H2ZM16 15H22V20H16Z",
  people:
    "M15.5 20H3V18A5 5 0 0 1 8 13H10.5A5 5 0 0 1 15.5 18ZM12.4 7A3.3 3.3 0 1 1 5.8 7A3.3 3.3 0 1 1 12.4 7ZM16 5A3 3 0 0 1 16 11M17 14A5 5 0 0 1 21 19",
  library: "M3 4H7V20H3ZM9 4H13V20H9ZM15 6L18.5 5L22 19L18.5 20Z",
  layers: "M2 8L12 3L22 8L12 13ZM2 12L12 17L22 12M2 16L12 21L22 16",
  cube: "M12 2L21 7V17L12 22L3 17V7ZM3 7L12 12L21 7M12 12V22",
  grid: "M3 3H9V9H3ZM15 3H21V9H15ZM3 15H9V21H3ZM15 15H21V21H15Z",
  open: "M3 7V5H9L12 8H20V11M3 9V19H19L22 11H8L5 19",
  export: "M12 3V14M8 10L12 14L16 10M4 15V20H20V15",
  plus: "M12 5V19M5 12H19",
  minus: "M5 12H19",
  down: "M6 9L12 15L18 9",
  right: "M9 6L15 12L9 18",
  left: "M15 6L9 12L15 18",
  edit: "M4 15L15.5 3.5L20.5 8.5L9 20L3 21ZM14 5L19 10",
  star: "M12 2.5L14.9 8.8L22 9.5L16.8 14.2L18.3 21.2L12 17.7L5.7 21.2L7.2 14.2L2 9.5L9.1 8.8Z",
  x: "M5 5L19 19M19 5L5 19",
  check: "M3 12L9 18L21 5",
  fit: "M3 9V3H9M15 3H21V9M21 15V21H15M9 21H3V15",
  relation:
    "M8 5H14A4 4 0 0 1 18 9V11M16 18H10A4 4 0 0 1 6 14V12M19.5 15A3.5 3.5 0 1 1 12.5 15A3.5 3.5 0 1 1 19.5 15ZM10.5 6A3 3 0 1 1 4.5 6A3 3 0 1 1 10.5 6Z",
  memory: "M3 7C3 2 21 2 21 7C21 12 3 12 3 7ZM3 7V16C3 22 21 22 21 16V7M3 12C3 17 21 17 21 12",
  person: "M16 7A4 4 0 1 1 8 7A4 4 0 1 1 16 7ZM3 21V19A7 7 0 0 1 10 12H14A7 7 0 0 1 21 19V21",
  desk: "M3 4H21V16H3ZM12 16V20M7 20H17",
  menu: "M3 6H21M3 12H21M3 18H21",
  search: "M16 10A6 6 0 1 1 4 10A6 6 0 1 1 16 10ZM15 15L21 21",
  team: "M3 21V10L9 7V21M9 21V6L15 3V21M15 21V10L21 7V21ZM3 21H21",
  org: "M2 21H22M4 19V12L8 10V19M10 19V6L14 4V19M16 19V9L20 7V19",
  settings:
    "M3 7H12M17 7H21M3 17H8M13 17H21M16 7A2.5 2.5 0 1 1 11 7A2.5 2.5 0 1 1 16 7ZM13 17A2.5 2.5 0 1 1 8 17A2.5 2.5 0 1 1 13 17",
  document: "M5 2H15L20 7V22H5ZM15 2V8H20M8 12H16M8 16H15",
  arrow: "M5 12H19M14 7L19 12L14 17",
  globe: "M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12ZM3 12H21M12 3C5 8 5 16 12 21C19 16 19 8 12 3Z",
  trash: "M3 6H21M6 6L7 21H17L18 6M9 6V3H15V6",
  undo: "M9 5L4 10L9 15M4 10H14A6 6 0 0 1 20 16V19",
  angle: "M3 18L10 6H17M5 18H21",
  clock: "M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12ZM12 6V12L16 14",
};
export const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
export const icon = (name) => '<canvas class="icon" data-icon="' + name + '" aria-hidden="true"></canvas>';
export const emblem = (color) => '<canvas class="emblem" data-emblem="' + color + '" aria-hidden="true"></canvas>';
export const brand = '<span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i></span>';
export function drawIcons(root = document) {
  for (const c of root.querySelectorAll("[data-icon]")) {
    const size = 48;
    c.width = size;
    c.height = size;
    const ctx = c.getContext("2d");
    ctx.scale(2, 2);
    ctx.strokeStyle = getComputedStyle(c).color;
    ctx.lineWidth = 1.65;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (paths[c.dataset.icon]) ctx.stroke(new Path2D(paths[c.dataset.icon]));
  }
  for (const canvas of root.querySelectorAll("[data-emblem]")) drawEmblem(canvas);
}

function drawEmblem(canvas) {
  const p = palettes[canvas.dataset.emblem] || palettes.blue;
  canvas.width = 560;
  canvas.height = 200;
  const c = canvas.getContext("2d");
  c.scale(2, 2);
  c.fillStyle = p.light;
  c.fillRect(0, 0, 280, 100);
  const line = (points, stroke = p.ink, w = 1) => {
    c.strokeStyle = stroke;
    c.lineWidth = w;
    c.beginPath();
    points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.stroke();
  };
  const poly = (points, fill) => {
    c.beginPath();
    points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.closePath();
    c.fillStyle = fill;
    c.fill();
    c.strokeStyle = p.deep;
    c.lineWidth = 1;
    c.stroke();
  };
  const iso = (x, y, z) => [140 + (x - y) * 0.97, 68 + (x + y) * 0.38 - z];
  c.globalAlpha = 0.16;
  for (let n = -150; n <= 150; n += 12) {
    line([iso(n, -150, 0), iso(n, 150, 0)], p.ink, 0.55);
    line([iso(-150, n, 0), iso(150, n, 0)], p.ink, 0.55);
  }
  c.globalAlpha = 1;
  const box = (x, y, w, d, h, z = 0) => {
    const a = iso(x, y, z + h),
      b = iso(x + w, y, z + h),
      e = iso(x, y + d, z + h),
      f = iso(x + w, y + d, z + h);
    poly([e, f, iso(x + w, y + d, z), iso(x, y + d, z)], p.face);
    poly([b, f, iso(x + w, y + d, z), iso(x + w, y, z)], p.mid);
    for (let i = 3; i < w; i += 4) line([iso(x + i, y + d, z + h), iso(x + i, y + d, z)], p.ink, 0.58);
    for (let i = 3; i < d; i += 4) line([iso(x + w, y + i, z + h), iso(x + w, y + i, z)], p.ink, 0.55);
    poly([a, b, f, e], p.light);
  };
  if (canvas.dataset.emblem === "coral") {
    const arch = (dx, dy, fill) => {
      c.beginPath();
      c.moveTo(101 + dx, 78 + dy);
      c.lineTo(101 + dx, 55 + dy);
      c.bezierCurveTo(101 + dx, 12 + dy, 156 + dx, 12 + dy, 156 + dx, 55 + dy);
      c.lineTo(156 + dx, 78 + dy);
      c.lineTo(141 + dx, 78 + dy);
      c.lineTo(141 + dx, 55 + dy);
      c.bezierCurveTo(141 + dx, 32 + dy, 116 + dx, 32 + dy, 116 + dx, 55 + dy);
      c.lineTo(116 + dx, 78 + dy);
      c.closePath();
      c.fillStyle = fill;
      c.fill();
      c.strokeStyle = p.deep;
      c.lineWidth = 0.9;
      c.stroke();
    };
    for (let i = 20; i >= 0; i -= 2) arch(i, -i * 0.45, i % 4 ? p.mid : p.face);
    for (let k = 0; k < 4; k++) {
      c.beginPath();
      c.moveTo(104 + k * 2, 76);
      c.lineTo(104 + k * 2, 55);
      c.bezierCurveTo(104 + k * 2, 17 + k * 2, 153 - k * 2, 17 + k * 2, 153 - k * 2, 55);
      c.lineTo(153 - k * 2, 76);
      c.strokeStyle = p.ink;
      c.lineWidth = 0.55;
      c.stroke();
    }
  } else if (canvas.dataset.emblem === "green") {
    box(-27, -27, 54, 54, 6);
    const ring = (r, z, a) => iso(r * Math.cos(a), r * Math.sin(a), z);
    for (let j = 0; j < 6; j++) {
      const a0 = (j * Math.PI) / 12,
        a1 = ((j + 1) * Math.PI) / 12;
      for (let i = 0; i < 18; i++) {
        const b0 = (i * 2 * Math.PI) / 18,
          b1 = ((i + 1) * 2 * Math.PI) / 18;
        const pt = (a, b) => ring(33 * Math.cos(a), 6 + 44 * Math.sin(a), b);
        if (Math.cos(b0) + Math.sin(b0) < -0.2) continue;
        poly([pt(a0, b0), pt(a0, b1), pt(a1, b1), pt(a1, b0)], i % 2 ? p.face : p.light);
      }
    }
    line([iso(0, 0, 49), iso(0, 0, 60)], p.deep, 1.4);
  } else {
    box(-33, -22, 57, 42, 5);
    box(-28, -18, 19, 33, 19, 5);
    box(-9, -18, 17, 33, 32, 5);
    box(8, -18, 13, 33, 46, 5);
    box(-30, 22, 29, 9, 7);
    box(-30, 31, 29, 6, 4);
  }
  c.globalAlpha = 0.58;
  for (const [x, y] of [
    [15, 14],
    [265, 86],
  ]) {
    line(
      [
        [x - 3, y],
        [x + 3, y],
      ],
      p.ink,
      0.7,
    );
    line(
      [
        [x, y - 3],
        [x, y + 3],
      ],
      p.ink,
      0.7,
    );
  }
}
