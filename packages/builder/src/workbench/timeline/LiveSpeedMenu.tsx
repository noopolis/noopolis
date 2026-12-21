// V33 single speed control with upward-docked speed popover menu.
import * as React from "react";
import { Icon } from "@noopolis/ui/react";
import { formatSpeedOption, formatSpeedShort, speedSegments } from "./live-speed.ts";
import { speedLabel } from "./live-speed-meter.ts";

export interface LiveSpeedMenuProps {
  speed: number;
  runningSpeed?: number | undefined;
  onSpeedChange(speed: number): void;
}

export function LiveSpeedMenu({ speed, runningSpeed, onSpeedChange }: LiveSpeedMenuProps): React.JSX.Element {
  const [open, setOpen] = React.useState(false);
  const wrapRef = React.useRef<HTMLDivElement>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus({ preventScroll: true });
    };
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target instanceof Node ? event.target : null;
      if (target && wrapRef.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, [open]);

  const limited = runningSpeed !== undefined;
  const label = limited ? `${runningSpeed}×` : formatSpeedShort(speed);

  return (
    <div ref={wrapRef} className="v33-speed-wrap" data-escape-local="true">
      {open && (
        <div
          className="v33-speed-menu"
          role="radiogroup"
          aria-label="Playback speed"
          data-dock-direction="up"
        >
          {speedSegments(speed).map((rate) => {
            const active = rate === speed;
            return (
              <button
                key={rate}
                type="button"
                role="radio"
                aria-checked={active}
                aria-label={active ? speedLabel(rate, runningSpeed) : formatSpeedOption(rate)}
                title={formatSpeedOption(rate)}
                onClick={() => {
                  onSpeedChange(rate);
                  setOpen(false);
                }}
              >
                <span>{formatSpeedShort(rate)}</span>
                {active && <Icon name="check" />}
              </button>
            );
          })}
        </div>
      )}
      <button
        ref={triggerRef}
        type="button"
        className={"v33-speed-trigger" + (limited ? " is-limited" : "")}
        aria-label={"Playback speed: " + speedLabel(speed, runningSpeed)}
        title={speedLabel(speed, runningSpeed)}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span>{label}</span>
        <Icon name="down" />
      </button>
    </div>
  );
}
