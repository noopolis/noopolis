// Keep labels attached to their landmarks. Crowded avatars can use nearby, disjoint hit areas.
export function placeLabel(
  el,
  point,
  view,
  occupied,
  { person = false, anchor = 0.82, faceSize = 26, room = false, landing = false } = {},
) {
  el.hidden = false;
  el.classList.remove("compact");
  if (person) el.style.setProperty("--face-size", faceSize + "px");
  const tryAt = (dx, dy) => {
    const w = el.offsetWidth,
      h = el.offsetHeight;
    const x = Math.max(2, Math.min(view.w - w - 2, point.x - w / 2 + dx));
    const y = Math.max(1, Math.min(view.h - h - 1, point.y - h * anchor + dy));
    if (occupied.some((a) => x < a.x + a.w + 3 && x + w > a.x - 3 && y < a.y + a.h + 2 && y + h > a.y - 2))
      return false;
    el.style.transform = "translate(" + x + "px," + y + "px)";
    occupied.push({ x, y, w, h });
    return true;
  };
  if (tryAt(0, 0)) return;
  if (landing) {
    const w = el.offsetWidth + 4,
      h = el.offsetHeight + 4;
    for (const dy of [1, -1, 0, 2, -2])
      for (const dx of [0, -0.85, 0.85, -1.65, 1.65]) if (tryAt(dx * w, dy * h)) return;
  }
  if (room && (tryAt(0, -el.offsetHeight * 1.1) || tryAt(0, el.offsetHeight * 1.1))) return;
  if (el.classList.contains("short-delegation")) {
    const step = el.offsetWidth + 3,
      height = el.offsetHeight + 3;
    for (const offset of [-0.65, 0.65, -1.1, 1.1])
      for (const rise of [0, -0.75, 0.75, -1.25, 1.25]) if (tryAt(offset * step, rise * height)) return;
  }
  if (person) {
    el.classList.add("compact");
    const step = el.offsetWidth + 4;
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
  el.hidden = true;
}
