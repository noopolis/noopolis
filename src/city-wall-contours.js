const ns = "http://www.w3.org/2000/svg";

// Project the upper, transparent part of a wall from the same corners as its solid base.
export function cityWallContours(space) {
  const svg = document.createElementNS(ns, "svg");
  svg.classList.add("city-wall-contours");
  svg.setAttribute("aria-hidden", "true");
  const paths = ["partition", "facade"].map((kind) => {
    const path = document.createElementNS(ns, "path");
    path.setAttribute("class", kind);
    svg.append(path);
    return path;
  });
  space.insertBefore(svg, space.querySelector(".orbit-nodes"));
  return (camera, overlay) => {
    const opacity = overlay?.outlineOpacity || 0;
    svg.style.display = opacity > 0 ? "" : "none";
    if (!opacity) return;
    svg.style.opacity = String(opacity);
    const strokes = ["", ""];
    for (const wall of overlay.contours) {
      const points = wall.corners.map((v) => {
        const { x, y } = camera.project(v);
        return x.toFixed(1) + "," + y.toFixed(1);
      });
      strokes[wall.exterior ? 1 : 0] += "M" + points.join("L");
    }
    paths.forEach((path, i) => path.setAttribute("d", strokes[i]));
  };
}
