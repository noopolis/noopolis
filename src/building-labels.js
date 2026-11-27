import { placeLabel } from "./scene-labels.js";
import { avatar } from "./elements.js";
import { drawRobotAvatars } from "./robot-avatars.js";
import { esc } from "./visuals.js";

export function buildingLabels(layer, s, u, b, scene, focus) {
  const nodes = [];
  const used = new Set();
  for (const deck of scene.decks || [])
    nodes.push({
      at: deck.label,
      id: deck.key,
      title: "Zoom to floor " + (deck.index + 1),
      text: "Floor " + (deck.index + 1),
      style: "summit-floor",
      floor: true,
    });
  const singleTeam = new Set(scene.labels.map((n) => n.room.groupId)).size === 1;
  for (const { room, at, center, color } of scene.labels) {
    const full = singleTeam && room.office ? room.office : room.title;
    const words = full.trim().split(/\s+/);
    let short =
      room.shortLabel ||
      (words.length > 1 ? words.map((word) => word[0]).join("") : full.slice(0, 3)).toUpperCase();
    if (used.has(short)) {
      const base = full.replace(/\s/g, "").toUpperCase();
      let size = 3;
      while (size < base.length && used.has(base.slice(0, size))) size++;
      short = base.slice(0, size);
    }
    used.add(short);
    nodes.push({
      at,
      center,
      id: room.key,
      title: "Open " + room.title,
      text: esc(full),
      full,
      short,
      style: "building-room",
      color,
      roomData: room,
    });
  }
  if (b.summit)
    nodes.push({
      at: scene.plenary || [0, 0.57 + scene.labels[0].room.floor * b.story + 1.12, 0],
      text: "Plenary",
      style: "building-plenary",
    });
  for (const seat of scene.seats) {
    const p = seat.p;
    nodes.push({
      at: seat.at,
      id: p.id,
      room: seat.room,
      title: "Inspect " + p.name,
      station: seat.station,
      text: avatar(s, p) + "<b>" + esc(p.name) + "</b>",
      style: "city-resident" + (u.selected === p.id ? " chosen" : ""),
      person: true,
      bodyScale: p.householdRole === "child" || seat.child ? .77 : 1,
    });
  }
  layer.innerHTML = nodes
    .map((n) =>
      n.id
        ? '<button type="button" data-orbit-id="' +
          esc(n.id) +
          '" class="' +
          n.style +
          '" aria-label="' +
          esc(n.title) +
          '"' +
          (n.station ? ' aria-description="' + esc(n.station) + '" title="' + esc(n.station) + '"' : "") +
          (n.color ? ' style="--room-color:' + n.color + '"' : "") +
          ">" +
          n.text +
          "</button>"
        : '<span class="' + n.style + '">' + n.text + "</span>",
    )
    .join("");
  nodes.forEach((n, i) => (n.el = layer.children[i]));
  drawRobotAvatars(layer);
  return (cam, away) => {
    const accepted = [];
    const smallRooms = scene.decks?.length && cam.w < 600 && cam.scale * b.rw < 100;
    const items = nodes.map((n) => ({
      ...n,
      ...cam.project(smallRooms && n.roomData?.delegation ? n.center : n.at),
    }));
    for (const n of items)
      n.priority = n.floor
        ? 6
        : n.id === u.selected || (focus && n.room === focus.key)
          ? 4
          : n.person
            ? 1
            : n.roomData?.depth === 1
              ? 3
              : 2;
    items.sort(
      (a, b) =>
        b.priority - a.priority ||
        Math.hypot(a.x - cam.w / 2, a.y - cam.h / 2) - Math.hypot(b.x - cam.w / 2, b.y - cam.h / 2),
    );
    for (const n of items) {
      const el = n.el;
      el.hidden = true;
      if (n.roomData?.delegation && scene.decks?.length) {
        const compact = !!smallRooms;
        const label = compact ? n.short : n.full;
        if (el.textContent !== label) el.textContent = label;
        el.classList.toggle("short-delegation", compact);
        el.title = n.full;
      }
      if (
        b.summit &&
        n.roomData?.depth > 1 &&
        n.roomData.path[0] !== focus?.path[0] &&
        cam.scale * b.rw < 145 + (n.roomData.depth - 2) * 70
      )
        continue;
      if (n.x < 3 || n.x > cam.w - 3 || n.y < 3 || n.y > cam.h - 3) continue;
      // A live agent away from this desk is drawn where it is now.
      if (n.person && away?.has(n.id)) continue;
      if (
        n.person &&
        !(
          n.room === focus?.key ||
          n.id === u.selected ||
          cam.scale > 25 ||
          (s.people.length <= 5 && cam.scale > 15)
        )
      )
        continue;
      placeLabel(el, n, cam, accepted, {
        person: n.person,
        room: !n.person && !!n.id,
        anchor: n.person ? 0.94 : 0.52,
        faceSize: cam.scale * .49 * (n.bodyScale || 1),
      });
    }
    return accepted;
  };
}
