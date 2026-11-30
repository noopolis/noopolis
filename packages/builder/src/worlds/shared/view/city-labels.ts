// @ts-nocheck
import { placeLabel } from "./scene-labels.ts";
import { drawIcons, esc, iconMarkup as icon } from "../../../ui/index.ts";

export const citySymbols = { house: "home", school: "book", office: "org", park: "park" };
export function cityLabels(layer, s, u, city, whole, sectionPlaces, agentPose) {
  const people = new Map(s.people.map(p => [p.id, p]));
  const places = [...city.places.values()],
    symbols = citySymbols;
  let labels = [],
    mode = "";
  function setLabels(nextMode, inside) {
    mode = nextMode;
    labels = [];
    const add = (id, at, style, title, content, type, priority = 0, station, roomKey) =>
      labels.push({ id, at, style, title, content, type, priority, station, roomKey });
    if (inside) {
      const seated = new Set(inside.seats.map(seat => seat.p.id));
      const upperBeds = (inside.beds || []).filter(bed => !seated.has(bed.id) && people.has(bed.id))
        .map(bed => ({ p: people.get(bed.id), at: bed.at, bedOnly: true }));
      for (const seat of [...inside.seats, ...upperBeds]) {
        add(
          seat.p.id,
          seat.at,
          "city-resident" + (seat.p.id === u.selected ? " chosen" : ""),
          "Inspect " + seat.p.name,
          "<b>" + esc(seat.p.name) + "</b>",
          "person",
          seat.p.id === u.selected ? 5 : 3,
          seat.station,
        );
        labels.at(-1).bedOnly = seat.bedOnly;
      }
      for (const r of inside.labels)
        add(r.id, r.at, r.shortLabel ? "city-room short-delegation" : "city-room", "Open " + r.name,
          esc(r.shortLabel || r.name), "room", r.id && !u.buildingRoom ? 4 : 1, null, r.key);
    }
    {
      if (!inside && whole && city.districts.size > 1)
        for (const d of city.districts.values()) {
          if (d.id === s.id || city.footprints?.has(d.id)) continue;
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
        if (p.id === inside?.id) continue;
        const sign = p.parkSign || p.roofSign;
        const style = "city-building " + p.kind + (sign ? " city-world-label" : ""),
          priority = inside ? 0 : p.kind === "house" ? 2 : 3;
        add(
          p.id,
          p.anchor,
          style,
          "Open " + p.name,
          icon(symbols[p.kind]) + "<span>" + esc(p.name) + "</span>",
          p.kind,
          priority,
        );
        labels.at(-1).place = p;
        labels.at(-1).sign = sign;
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
            '"' + (n.roomKey ? ' data-room-key="' + esc(n.roomKey) + '"' : "") +
            (n.station ? ' aria-description="' + esc(n.station) + '" title="' + esc(n.station) + '"' :
              n.place ? ' title="' + esc(n.place.name) + '"' : "") + '>' +
            n.content +
            "</button>"
          : '<span class="' + n.style + '">' + n.content + "</span>",
      )
      .join("");
    labels.forEach((n, i) => (n.el = layer.children[i]));
    drawIcons(layer);
  }
  function positionLabels(camera, w, h, inside, away, reserved) {
    const useSigns = !u.cityPlan;
    layer.classList.toggle("physical-place-names", useSigns);
    const nextMode = inside
      ? "inside:" + inside.id + "/" + inside.index + "/" + u.selected + "/" + (u.buildingRoom || "")
      : whole && city.districts.size > 1 && u.zoom < 1.32
        ? "districts"
        : "places";
    if (mode !== nextMode) setLabels(nextMode, inside);
    const accepted = [...(reserved || [])], focusOnly = [];
    const at = labels.map(n => {
      const pose = n.type === "person" && agentPose?.(n.id);
      const asleep = pose?.posture === "sleeping" && pose.inside.id === inside.id && pose.inside.floor === inside.index;
      const anchor = asleep ? [pose.at[0], pose.at[1] + .55 * pose.scale, pose.at[2]] : useSigns && n.sign ? n.sign.at : n.at;
      return { ...n, asleep, ...camera.project(anchor) };
    });
    const distance = (n) => Math.hypot(n.x - w / 2, n.y - h / 2);
    at.sort((a, b) => b.priority - a.priority || distance(a) - distance(b));
    for (const n of at) {
      const el = n.el;
      const sign = useSigns && n.sign;
      const reveal = sign || mode !== "districts" || n.type === "district" || (n.type === "office" && w > 640 && places.length <= 90);
      // A live agent away from this seat is drawn where it is now.
      const absent = n.type === "person" && !n.asleep && (n.bedOnly || away?.has(n.id));
      if (absent || !reveal || n.x < 2 || n.y < 2 || n.x > w - 2 || n.y > h - 2) {
        if (!el.hidden) el.hidden = true;
        continue;
      }
      // Pointer selection belongs to the lettering in the mesh. Its keyboard
      // button appears on focus and leaves nearby district labels free.
      focusOnly.length = 0;
      placeLabel(el, n, camera, sign ? focusOnly : accepted, {
        person: n.type === "person",
        room: n.type === "room",
        anchor: n.type === "room" ? 0 : 0.82,
      });
    }
    return accepted;
  }
  return positionLabels;
}
