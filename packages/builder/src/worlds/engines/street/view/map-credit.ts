// The credit a real map's data asks for (OpenStreetMap's), shown for as long as the map is drawn: along the bottom of
// the minimap in the pane's map dock, where no other panel covers it, or over the world when the pane has no dock.
export function mountMapCredit(space: HTMLElement, text: string | undefined, signal: AbortSignal): void {
  if (!text) return;
  const credit = document.createElement("small");
  credit.className = "map-credit";
  credit.textContent = text;
  (space.parentElement?.querySelector(".map-dock-map") ?? space).append(credit);
  signal.addEventListener("abort", () => { credit.remove(); }, { once: true });
}
