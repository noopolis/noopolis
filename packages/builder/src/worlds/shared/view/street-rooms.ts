import type { NavBuilding } from "../layout/street-site-navigation.ts";

// A room the finder can open: its group, its own key and the title the list shows.
interface RoomChoice { key: string; title: string; groupId: string }
const isChoice = (room: unknown): room is RoomChoice =>
  typeof room === "object" && room !== null && "key" in room && typeof room.key === "string" &&
  "title" in room && typeof room.title === "string" && "groupId" in room && typeof room.groupId === "string";
const roomsOf = (building: NavBuilding): RoomChoice[] => (building.plan.rooms ?? []).filter(isChoice);

export function roomLocator(toolbar: HTMLElement, state: { buildingRoom?: string | null }, go: (groupId: string) => void,
  signal: AbortSignal): (building: NavBuilding | null | undefined, room?: { key: string } | null) => void {
  const label = document.createElement("label"), select = document.createElement("select");
  label.className = "city-locator";
  select.setAttribute("aria-label", "Find a room");
  label.append(select);
  toolbar.append(label);
  let previous: NavBuilding | null | undefined;
  select.addEventListener("change", () => {
    const room = previous && roomsOf(previous).find(r => r.key === select.value);
    if (room) { state.buildingRoom = room.key; go(room.groupId); }
  }, { signal });
  return (building, room) => {
    label.hidden = !building?.childSkin;
    if (!building || label.hidden) { previous = null; return; }
    if (previous !== building) {
      previous = building;
      select.replaceChildren(new Option("Find a room", ""), ...roomsOf(building).map(r => new Option(r.title, r.key)));
    }
    select.value = room?.key || "";
  };
}
