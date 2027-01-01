import { useEffect, useRef, type JSX } from "react";
import { readCardData, startPickerFrame } from "./picker-boot.ts";
import { earlyPickerCards } from "./picker-card-markup.ts";
import { loadWorkbench } from "./lazy-workbench.ts";

/** The built-in cards are usable while the full picker resolves the workspace and world settings. */
export function PickerPreview(): JSX.Element {
  const frame = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (frame.current) startPickerFrame(frame.current, () => { void loadWorkbench().catch(() => {}); });
  }, []);
  return <div ref={frame} data-early-picker="" className="ns-root picker-preview">
    <div className="ns-wrap">{earlyPickerCards(readCardData())}</div>
  </div>;
}
