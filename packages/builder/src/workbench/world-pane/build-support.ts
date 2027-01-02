import * as React from "react";
import type { Society } from "@noopolis/model";
import { populationInfo, readWorldTransport } from "../../simulation/world/index.ts";
import type { BuildWorldSupport } from "./build-configurators.ts";

export function worldSupport(project: Society): BuildWorldSupport {
  try {
    const houses = populationInfo(project).supportsHouses;
    let transit = false;
    try { transit = !!readWorldTransport(project, { capacity: true }); } catch { transit = false; }
    return { houses, transit };
  } catch {
    return { houses: false, transit: false };
  }
}

const PLAYING = '[aria-label="Pause live simulation"]';

/** Whether the live run beside this panel is playing, read from the playback bar's own Play/Pause button. */
export function useRunPlaying(node: React.RefObject<HTMLElement | null>): boolean {
  const [playing, setPlaying] = React.useState(false);
  React.useEffect(() => {
    const pane = node.current?.closest<HTMLElement>(".map-panel");
    if (!pane) return;
    const read = (): void => setPlaying(!!pane.querySelector(PLAYING));
    read();
    const watch = new MutationObserver(read);
    watch.observe(pane, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-label"] });
    return () => watch.disconnect();
  }, [node]);
  return playing;
}
