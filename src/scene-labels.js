// Measurements survive pans. A new font, label, viewport or portrait size
// invalidates the matching measurement.
const measurements = new WeakMap();

export function placeLabel(
  el,
  point,
  view,
  occupied,
  { person = false, anchor = 0.82, faceSize = 26, room = false, landing = false } = {},
) {
  const size = person ? Math.round(faceSize * 2) / 2 : 0;
  if (person && el.style.getPropertyValue("--face-size") !== size + "px") el.style.setProperty("--face-size", size + "px");
  const key = [view.w, size, el.textContent, el.classList.contains("short-delegation"), document.fonts?.status].join("/");
  let item = measurements.get(el);
  if (item?.key !== key) measurements.set(el, item = { key });
  let compact = false;
  function box() {
    const slot = compact ? "short" : "full";
    if (!item[slot]) {
      if (el.hidden) el.hidden = false;
      el.classList.toggle("compact", compact);
      item[slot] = { w: el.offsetWidth, h: el.offsetHeight };
    }
    return item[slot];
  }
  const tryAt = (dx, dy) => {
    const { w, h } = box();
    const x = Math.max(2, Math.min(view.w - w - 2, point.x - w / 2 + dx));
    const y = Math.max(1, Math.min(view.h - h - 1, point.y - h * anchor + dy));
    if (occupied.some((a) => x < a.x + a.w + 3 && x + w > a.x - 3 && y < a.y + a.h + 2 && y + h > a.y - 2))
      return false;
    el.classList.toggle("compact", compact);
    if (el.hidden) el.hidden = false;
    el.style.transform = "translate(" + x + "px," + y + "px)";
    occupied.push({ x, y, w, h });
    return true;
  };
  if (tryAt(0, 0)) return;
  if (landing) {
    const w = box().w + 4, h = box().h + 4;
    for (const dy of [1, -1, 0, 2, -2])
      for (const dx of [0, -0.85, 0.85, -1.65, 1.65]) if (tryAt(dx * w, dy * h)) return;
  }
  if (room && (tryAt(0, -box().h * 1.1) || tryAt(0, box().h * 1.1))) return;
  if (el.classList.contains("short-delegation")) {
    const step = box().w + 3, height = box().h + 3;
    for (const offset of [-0.65, 0.65, -1.1, 1.1])
      for (const rise of [0, -0.75, 0.75, -1.25, 1.25]) if (tryAt(offset * step, rise * height)) return;
  }
  if (person) {
    compact = true;
    const step = box().w + 4;
    for (const [x, y] of [
      [0, 0],
      [-0.65, 0],
      [0.65, 0],
      [0, -0.74],
      [0, 0.74],
      [-1, -0.6],
      [1, -0.6],
      [-1, 0.6],
      [1, 0.6],
      [0, -1.5],
      [0, 1.5],
    ])
      if (tryAt(step * x, step * y)) return;
  }
  if (!el.hidden) el.hidden = true;
}
