// Room names step back once the camera is near enough to read people's names, and come back where the pointer is: a
// hushed room name within reach of the pointer shows while it stays there. One pointer watch per label layer, however
// often its labels are rebuilt; it ends once the layer leaves the page.

/** A hushed room name and where it stands on the layer, in pixels. */
export interface HushedRoom { el: HTMLElement; x: number; y: number }

// How near the pointer must come to a room's name for it to show.
const REACH_PX = 120;

interface Watch { rooms: readonly HushedRoom[]; near: (rooms: readonly HushedRoom[]) => void }
const watches = new WeakMap<HTMLElement, Watch>();

/** Whether a room name at `room` shows with the pointer at `pointer` (both in layer pixels). */
export const nearPointer = (room: { x: number; y: number }, pointer: { x: number; y: number } | null): boolean =>
  !!pointer && Math.hypot(room.x - pointer.x, room.y - pointer.y) <= REACH_PX;

/** Tells the layer's pointer watch which room names are hushed now, starting the watch on first use. */
export function hushRooms(layer: HTMLElement, rooms: readonly HushedRoom[]): void {
  let watch = watches.get(layer);
  if (!watch) {
    let pointer: { x: number; y: number } | null = null, frame = 0;
    const near = (list: readonly HushedRoom[]): void => {
      for (const room of list) room.el.classList.toggle("is-near", nearPointer(room, pointer));
    };
    const created: Watch = { rooms, near };
    watch = created;
    const space = layer.closest<HTMLElement>(".orbit-space") ?? layer.parentElement;
    const move = (event: PointerEvent): void => {
      if (!layer.isConnected) { stop(); return; }
      const box = layer.getBoundingClientRect();
      pointer = event.type === "pointerleave" ? null : { x: event.clientX - box.left, y: event.clientY - box.top };
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; near(created.rooms); });
    };
    const stop = (): void => {
      space?.removeEventListener("pointermove", move);
      space?.removeEventListener("pointerleave", move);
    };
    space?.addEventListener("pointermove", move, { passive: true });
    space?.addEventListener("pointerleave", move, { passive: true });
    watches.set(layer, watch);
  }
  watch.rooms = rooms;
  watch.near(rooms);
}
