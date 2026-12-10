// Icon outlines on a 24 by 24 grid, drawn as SVG by <Icon>, or on a canvas by <CanvasIcon> and drawIcons.
export const iconPaths = {
  marketplace: "M3 10L5 4H19L21 10M3 10C3 14 7.5 14 7.5 10C7.5 14 12 14 12 10C12 14 16.5 14 16.5 10C16.5 14 21 14 21 10M5 13V21H19V13M9 21V16H14V21",
  split: "M3 4H21V20H3ZM12 4V20",
  agent: "M8 5H16Q20 5 20 9V16Q20 19 16 19H8Q4 19 4 16V9Q4 5 8 5ZM12 2V5M1 10V14M23 10V14M8 10V12M16 10V12M10 15H14",
  orbit: "M19 6C13 3 4 6 3 12S9 20 16 17S23 9 19 6ZM14 11A2.5 2.5 0 1 1 9 11A2.5 2.5 0 1 1 14 11ZM18 3V7H22",
  pointer: "M5 3L19 13L12 14L9 21Z",
  hand: "M5 12V8A1.6 1.6 0 0 1 8 8V11V5A1.6 1.6 0 0 1 11.2 5V10V4A1.6 1.6 0 0 1 14.4 4V10V6A1.6 1.6 0 0 1 17.6 6V12L19 10Q22 8 21 12L18 18Q17 21 13 21H11Q8 21 6.5 18L3 13Q2 10 5 12Z",
  code: "M8 7L3 12L8 17M16 7L21 12L16 17M14 4L10 20",
  pen: "M4 20L6 13L16 3L21 8L11 18ZM6 13L11 18M14 5L19 10",
  compass: "M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12ZM15.5 8.5L13 13L8.5 15.5L11 11Z",
  target: "M21 12A9 9 0 1 1 12 3M17 12A5 5 0 1 1 12 7M12 12L20 4M17 4H20V7",
  diamond: "M12 2L19 12L12 22L5 12ZM12 2V22M5 12H19",
  nodes: "M3 8H9V14H3ZM15 3H21V9H15ZM15 15H21V21H15ZM9 11C12 11 12 6 15 6M9 11C12 11 12 18 15 18",
  book: "M3 4Q8 3 12 6Q16 3 21 4V19Q16 18 12 21Q8 18 3 19ZM12 6V21",
  home: "M2 11L12 3L22 11M5 9V21H19V9M10 21V14H14V21",
  park: "M12 21V13M6 15C2 15 2 9 6 8C6 1 17 1 18 8C23 10 21 16 17 15M8 21H16",
  walkway: "M7 6H16A4 4 0 0 1 16 14H9A3 3 0 0 0 9 20H17M7 6A2.5 2.5 0 1 1 2 6A2.5 2.5 0 1 1 7 6ZM22 20A2.5 2.5 0 1 1 17 20A2.5 2.5 0 1 1 22 20Z",
  road: "M8 3L3 21M16 3L21 21M12 4V7M12 11V14M12 18V21",
  car: "M3 12L6 5H17L21 12V18H3ZM3 12H21M6 18V20M18 18V20M6 15H8M16 15H18",
  bus: "M6 19H18Q20 19 20 17V7Q20 3 16 3H8Q4 3 4 7V17Q4 19 6 19ZM4 8H20M4 13H20M12 8V13M7 16H8M16 16H17M6 19V21M18 19V21",
  train: "M8 18H16Q19 18 19 15V7Q19 3 15 3H9Q5 3 5 7V15Q5 18 8 18ZM5 7H19M5 12H19M12 7V12M8 15H9M15 15H16M9 18L5 22M15 18L19 22M7 20H17",
  footsteps: "M6 3C3 3 3 8 4 11L8 10C9 7 9 3 6 3ZM4.5 14L8.5 13L9 15L5 16ZM17 8C20 8 21 13 20 16L16 16C14 13 14 9 17 8ZM16 19H20L20 21H16Z",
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
  expand: "M14 4H20V10M20 4L13.5 10.5M10 20H4V14M4 20L10.5 13.5",
  collapse: "M20 4L14 10M14 4V10H20M4 20L10 14M10 20V14H4",
  reset: "M4 13A8 8 0 1 0 6.6 6.6L4 9.2M4 4V9.2H9.2",
  relation:
    "M8 5H14A4 4 0 0 1 18 9V11M16 18H10A4 4 0 0 1 6 14V12M19.5 15A3.5 3.5 0 1 1 12.5 15A3.5 3.5 0 1 1 19.5 15ZM10.5 6A3 3 0 1 1 4.5 6A3 3 0 1 1 10.5 6Z",
  memory: "M3 7C3 2 21 2 21 7C21 12 3 12 3 7ZM3 7V16C3 22 21 22 21 16V7M3 12C3 17 21 17 21 12",
  person: "M16 7A4 4 0 1 1 8 7A4 4 0 1 1 16 7ZM3 21V19A7 7 0 0 1 10 12H14A7 7 0 0 1 21 19V21",
  desk: "M3 4H21V16H3ZM12 16V20M7 20H17",
  menu: "M3 6H21M3 12H21M3 18H21",
  search: "M16 10A6 6 0 1 1 4 10A6 6 0 1 1 16 10ZM15 15L21 21",
  eye: "M2 12C4.5 7.5 8 5.5 12 5.5C16 5.5 19.5 7.5 22 12C19.5 16.5 16 18.5 12 18.5C8 18.5 4.5 16.5 2 12ZM15 12A3 3 0 1 1 9 12A3 3 0 1 1 15 12Z",
  team: "M3 21V10L9 7V21M9 21V6L15 3V21M15 21V10L21 7V21ZM3 21H21",
  org: "M2 21H22M4 19V12L8 10V19M10 19V6L14 4V19M16 19V9L20 7V19",
  settings:
    "M3 7H12M17 7H21M3 17H8M13 17H21M16 7A2.5 2.5 0 1 1 11 7A2.5 2.5 0 1 1 16 7ZM13 17A2.5 2.5 0 1 1 8 17A2.5 2.5 0 1 1 13 17",
  cog:
    "M15 12A3 3 0 1 1 9 12A3 3 0 1 1 15 12ZM19.4 15A1.65 1.65 0 0 0 19.73 16.82L19.79 16.88A2 2 0 1 1 16.96 19.71L16.9 19.65A1.65 1.65 0 0 0 15.08 19.32A1.65 1.65 0 0 0 14.08 20.83V21A2 2 0 1 1 10.08 21V20.91A1.65 1.65 0 0 0 9 19.4A1.65 1.65 0 0 0 7.18 19.73L7.12 19.79A2 2 0 1 1 4.29 16.96L4.35 16.9A1.65 1.65 0 0 0 4.68 15.08A1.65 1.65 0 0 0 3.17 14.08H3A2 2 0 1 1 3 10.08H3.09A1.65 1.65 0 0 0 4.6 9A1.65 1.65 0 0 0 4.27 7.18L4.21 7.12A2 2 0 1 1 7.04 4.29L7.1 4.35A1.65 1.65 0 0 0 8.92 4.68H9A1.65 1.65 0 0 0 10 3.17V3A2 2 0 1 1 14 3V3.09A1.65 1.65 0 0 0 15 4.6A1.65 1.65 0 0 0 16.82 4.27L16.88 4.21A2 2 0 1 1 19.71 7.04L19.65 7.1A1.65 1.65 0 0 0 19.32 8.92V9A1.65 1.65 0 0 0 20.83 10H21A2 2 0 1 1 21 14H20.91A1.65 1.65 0 0 0 19.4 15Z",
  document: "M5 2H15L20 7V22H5ZM15 2V8H20M8 12H16M8 16H15",
  arrow: "M5 12H19M14 7L19 12L14 17",
  globe: "M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12ZM3 12H21M12 3C5 8 5 16 12 21C19 16 19 8 12 3Z",
  trash: "M3 6H21M6 6L7 21H17L18 6M9 6V3H15V6",
  undo: "M9 5L4 10L9 15M4 10H14A6 6 0 0 1 20 16V19",
  angle: "M3 18L10 6H17M5 18H21",
  clock: "M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12ZM12 6V12L16 14",
  vitals: "M3 12H7L9.5 5L14.5 19L17 12H21",
  sentiment: "M5 4H19Q21 4 21 6V14Q21 16 19 16H11L6 20V16H5Q3 16 3 14V6Q3 4 5 4ZM9 9.5V10M15 9.5V10M9.5 12.5Q12 14.3 14.5 12.5",
  sun: "M16 12A4 4 0 1 1 8 12A4 4 0 1 1 16 12ZM12 2V4M12 20V22M4.9 4.9L6.3 6.3M17.7 17.7L19.1 19.1M2 12H4M20 12H22M4.9 19.1L6.3 17.7M17.7 6.3L19.1 4.9",
  moon: "M20 14.5A8 8 0 1 1 9.5 4A6.5 6.5 0 0 0 20 14.5Z",
  coin: "M20 12A8 8 0 1 1 4 12A8 8 0 1 1 20 12ZM16 12A4 4 0 1 1 8 12A4 4 0 1 1 16 12Z",
  phone: "M8 2H16A2 2 0 0 1 18 4V20A2 2 0 0 1 16 22H8A2 2 0 0 1 6 20V4A2 2 0 0 1 8 2ZM11 18H13",
  laptop: "M5 5H19V15H5ZM2 19H22L20 15H4Z",
  ticket: "M3 7H21V10A2 2 0 0 0 21 14V17H3V14A2 2 0 0 0 3 10ZM15 7V9M15 11V13M15 15V17",
  key: "M14 9A4 4 0 1 1 6 9A4 4 0 1 1 14 9ZM12.8 11.8L21 20M18 17L20 15M15.5 14.5L17.5 12.5",
  newspaper: "M4 4H17V20H6A2 2 0 0 1 4 18ZM17 8H20V18A2 2 0 0 1 18 20M7 8H14M7 12H14M7 16H11",
  cloud: "M7 18H17A4 4 0 0 0 17 10A6 6 0 0 0 5.6 11.6A3.2 3.2 0 0 0 7 18Z",
  rain: "M7 14H17A4 4 0 0 0 17 6A6 6 0 0 0 5.6 7.6A3.2 3.2 0 0 0 7 14ZM8.5 17L7.5 20M12.5 17L11.5 20M16.5 17L15.5 20",
  copy: "M9 9H20V20H9ZM5 15H4V4H15V5",
  calendar: "M4 6H20V20H4ZM8 3V7M16 3V7M4 11H20",
  alert: "M12 3L22 20H2ZM12 9V14M12 17V17.5",
  meal: "M7 3V11M5 3V8Q5 11 7 11Q9 11 9 8V3M7 11V21M16 3V21M16 3Q19 5 19 11H16",
  timeline: "M3 17L8 12L13 15L21 7M3 20H21M16 7H21V12",
  traffic: "M4 17C7 17 8 11 12 11C16 11 17 7 20 7M4 13C7 13 8 7 12 7C16 7 17 3 20 3M4 21H20",
} as const satisfies Record<string, string>;
export type IconName = keyof typeof iconPaths;

const isIconName = (name: string | undefined): name is IconName => !!name && Object.hasOwn(iconPaths, name);

// Paints one canvas icon at twice its CSS size in the colour it inherits. Reading the computed colour before sizing
// the canvas avoids interleaving DOM attribute writes with style queries.
export function paintIcon(canvas: HTMLCanvasElement, color = getComputedStyle(canvas).color): void {
  const size = 48;
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.scale(2, 2);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.65;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const name = canvas.dataset.icon;
  if (isIconName(name)) ctx.stroke(new Path2D(iconPaths[name]));
}

// Paints every canvas[data-icon] below a root, batching computed-style reads ahead of canvas attribute writes.
export function drawIcons(root: ParentNode = document): void {
  const icons: [HTMLCanvasElement, string][] = [];
  for (const c of root.querySelectorAll("[data-icon]")) if (c instanceof HTMLCanvasElement) icons.push([c, getComputedStyle(c).color]);
  for (const [c, color] of icons) paintIcon(c, color);
}

// Escapes text for markup built as a string (canvas2d overlays not yet ported to React).
export const esc = (value: unknown): string =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);

// A canvas icon as markup, for string-built overlays; drawIcons paints it once it is in the page.
export const iconMarkup = (name: string): string => '<canvas class="icon" data-icon="' + name + '" aria-hidden="true"></canvas>';
