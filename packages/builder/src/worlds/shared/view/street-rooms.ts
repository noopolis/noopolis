// @ts-nocheck
import { esc } from "../../../ui/index.ts";

export function roomIn(building, id, key) {
  if (!building?.childSkin) return;
  const rooms = building.plan.rooms;
  return rooms.find(r => r.groupId === id && r.key === key) || rooms.find(r => r.groupId === id);
}

export function roomLocator(toolbar, state, go, signal) {
  const label = document.createElement("label"), select = document.createElement("select");
  label.className = "city-locator";
  select.setAttribute("aria-label", "Find a room");
  label.append(select);
  toolbar.append(label);
  let previous;
  select.addEventListener("change", () => {
    const room = previous?.plan.rooms.find(r => r.key === select.value);
    if (room) { state.buildingRoom = room.key; go(room.groupId); }
  }, { signal });
  return (building, room) => {
    label.hidden = !building?.childSkin;
    if (label.hidden) { previous = null; return; }
    if (previous !== building) {
      previous = building;
      select.innerHTML = '<option value="">Find a room</option>' + building.plan.rooms.map(r =>
        '<option value="' + esc(r.key) + '">' + esc(r.title) + '</option>').join("");
    }
    select.value = room?.key || "";
  };
}
