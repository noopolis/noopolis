// The credit a real map's data asks for (OpenStreetMap's), shown over the world for as long as it is drawn.
export function mountMapCredit(space: HTMLElement, text: string | undefined, signal: AbortSignal): void {
  if (!text) return;
  const credit = document.createElement("small");
  credit.className = "map-credit";
  credit.textContent = text;
  space.append(credit);
  signal.addEventListener("abort", () => { credit.remove(); }, { once: true });
}
