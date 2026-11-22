import { avatar } from "./elements.js";
import { drawRobotAvatars } from "./robot-avatars.js";
import { drawIcons, esc, icon } from "./visuals.js";

export const citySymbols = { house: "home", school: "book", office: "org" };
export function cityLabels(layer, s, u, city, inside, whole, sectionPlaces) {
  const places = [...city.places.values()],
    symbols = citySymbols;
  let labels = [],
    mode = "";
  function setLabels(nextMode) {
    mode = nextMode;
    labels = [];
    const add = (id, at, style, title, content, type, priority = 0) =>
      labels.push({ id, at, style, title, content, type, priority });
    if (inside) {
      for (const seat of inside.seats)
        add(
          seat.p.id,
          seat.at,
          "city-resident" + (seat.p.id === u.selected ? " chosen" : ""),
          "Inspect " + seat.p.name,
          avatar(s, seat.p) + "<b>" + esc(seat.p.name) + "</b>",
          "person",
          seat.p.id === u.selected ? 5 : 3,
        );
      inside.labels.forEach((r) => add(null, r.at, "city-room", "", esc(r.name), "room", 1));
    } else {
      if (whole && city.districts.size > 1)
        for (const d of city.districts.values()) {
          if (d.id === s.id) continue;
          const [l, r, b, t] = d.bounds;
          add(
            d.id,
            [(l + r) / 2, 3.3, (b + t) / 2],
            "city-district",
            "Explore " + d.name,
            "<i></i>" + esc(d.name),
            "district",
            mode === "districts" ? 5 : 1,
          );
        }
      const sites = whole ? places : sectionPlaces;
      for (const p of sites) {
        const style = "city-building " + p.kind,
          priority = p.kind === "house" ? 2 : 3;
        add(
          p.id,
          p.anchor,
          style,
          "Open " + p.name,
          icon(symbols[p.kind]) + "<span>" + esc(p.name) + "</span>",
          p.kind,
          priority,
        );
      }
    }
    layer.innerHTML = labels
      .map((n) =>
        n.id
          ? '<button type="button" class="' +
            n.style +
            '" data-orbit-id="' +
            esc(n.id) +
            '" data-place-kind="' +
            n.type +
            '" aria-label="' +
            esc(n.title) +
            '">' +
            n.content +
            "</button>"
          : '<span class="' + n.style + '">' + n.content + "</span>",
      )
      .join("");
    labels.forEach((n, i) => (n.el = layer.children[i]));
    drawIcons(layer);
    drawRobotAvatars(layer);
  }
  function positionLabels(camera, w, h) {
    const nextMode = inside
      ? "inside"
      : whole && city.districts.size > 1 && u.zoom < 1.32
        ? "districts"
        : "places";
    if (mode !== nextMode) setLabels(nextMode);
    const accepted = [];
    const at = labels.map((n) => ({ ...n, ...camera.project(n.at) }));
    const distance = (n) => Math.hypot(n.x - w / 2, n.y - h / 2);
    at.sort((a, b) => b.priority - a.priority || distance(a) - distance(b));
    for (const n of at) {
      const el = n.el;
      const reveal =
        mode !== "districts" || n.type === "district" || (n.type === "office" && w > 640 && places.length <= 90);
      if (!reveal || n.x < 2 || n.y < 2 || n.x > w - 2 || n.y > h - 2) {
        el.hidden = true;
        continue;
      }
      el.hidden = false;
      if (n.type === "person")
        el.style.setProperty("--face-size", Math.min(38, Math.max(17, camera.scale * 0.9)) + "px");
      const bw = el.offsetWidth,
        bh = el.offsetHeight;
      const x = Math.min(w - bw - 2, Math.max(2, n.x - bw / 2)),
        y = Math.max(1, Math.min(h - bh - 1, n.y - (n.type === "room" ? 0 : bh * 0.82)));
      if (accepted.some((v) => x < v.x + v.w + 4 && x + bw > v.x - 4 && y < v.y + v.h + 2 && y + bh > v.y - 2)) {
        if (n.type !== "person") {
          el.hidden = true;
          continue;
        }
        el.classList.add("compact"); // The same resident remains selectable through the directory and the actual desk.
      } else el.classList.remove("compact");
      el.style.transform = "translate(" + x + "px," + y + "px)";
      accepted.push({ x, y, w: bw, h: bh });
    }
  }
  return positionLabels;
}
