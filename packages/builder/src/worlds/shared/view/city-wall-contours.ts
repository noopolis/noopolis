// @ts-nocheck
const ns = "http://www.w3.org/2000/svg";

export function cityWallContours(space) {
  const svg = document.createElementNS(ns, "svg");
  svg.classList.add("city-wall-contours");
  svg.setAttribute("aria-hidden", "true");
  space.insertBefore(svg, space.querySelector(".orbit-nodes"));
  return (camera, sections) => {
    const visible = (sections || []).filter((section) => section.outlineOpacity > 0);
    svg.style.display = visible.length ? "" : "none";
    const line = (points) =>
      "M" +
      points
        .map((v) => {
          const p = camera.project(v);
          return p.x.toFixed(1) + "," + p.y.toFixed(1);
        })
        .join("L");
    visible.forEach((section, i) => {
      let group = svg.children[i];
      if (!group) {
        group = document.createElementNS(ns, "g");
        for (const kind of ["partition", "facade", "perimeter"]) {
          const path = document.createElementNS(ns, "path");
          path.setAttribute("class", kind);
          group.append(path);
        }
        svg.append(group);
      }
      group.style.opacity = String(section.outlineOpacity);
      const strokes = ["", "", line(section.perimeter) + "Z"];
      for (const wall of section.contours) strokes[wall.exterior ? 1 : 0] += line(wall.corners);
      strokes.forEach((d, j) => group.children[j].setAttribute("d", d));
    });
    while (svg.children.length > visible.length) svg.lastChild.remove();
  };
}
