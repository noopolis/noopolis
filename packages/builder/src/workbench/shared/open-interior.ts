// Which place the world pane shows inside (its `data-cutaway`), so controls elsewhere can offer one interior toggle
// that matches the pane: "Close interior" while it is open, "Show interior" otherwise.
import * as React from "react";

const paneOf = (): HTMLElement | null => document.querySelector<HTMLElement>(".orbit-pane");

/** The id of the place whose interior the world pane shows, or "" when none is open. */
export function useOpenInterior(): string {
  const [open, setOpen] = React.useState(() => paneOf()?.dataset["cutaway"] ?? "");
  React.useEffect(() => {
    const read = (): void => setOpen(paneOf()?.dataset["cutaway"] ?? "");
    const watcher = new MutationObserver(read);
    watcher.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["data-cutaway"], childList: true });
    read();
    return () => watcher.disconnect();
  }, []);
  return open;
}

/** Closes the open interior through the pane's own control, which flies the camera back. */
export function closeOpenInterior(): void {
  paneOf()?.querySelector<HTMLButtonElement>("[data-close-interior]")?.click();
}
