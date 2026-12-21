// The clock's jump control: the current time as a chip in the speed row. It opens a small picker: an hour or a quarter
// hour jumps there in one press, and an exact time field jumps with its Jump button.
import * as React from "react";
import { timeText } from "./live-log.ts";
import { parseTimeInput } from "./live-speed.ts";

export interface TimeJumpProps {
  minute: number | undefined;
  /** "Jumping to 18:30…" while a seek runs, else empty. */
  seekingLabel?: string | undefined;
  onSeek(minute: number): void;
}

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const QUARTERS = [0, 15, 30, 45] as const;
const two = (value: number): string => String(value).padStart(2, "0");

export function TimeJump({ minute, seekingLabel, onSeek }: TimeJumpProps): React.JSX.Element {
  const [open, setOpen] = React.useState(false);
  const [draft, setDraft] = React.useState("");
  const root = React.useRef<HTMLDivElement>(null), chip = React.useRef<HTMLButtonElement>(null);
  const now = minute !== undefined ? timeText(minute) : "--:--";
  const picked = parseTimeInput(draft), hour = picked === undefined ? -1 : Math.floor(picked / 60), quarter = picked === undefined ? -1 : picked % 60;
  const close = (focus = true): void => { setOpen(false); if (focus) chip.current?.focus(); };
  React.useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent): void => { if (!(event.target instanceof Node && root.current?.contains(event.target))) close(false); };
    document.addEventListener("pointerdown", outside, true);
    return () => document.removeEventListener("pointerdown", outside, true);
  }, [open]);
  const toggle = (): void => {
    if (!open) setDraft(minute !== undefined ? timeText(Math.floor(minute)) : "12:00");
    setOpen(!open);
  };
  const jump = (h: number, m: number): void => { onSeek(h * 60 + m); close(); };
  return (
    <div className="activity-time-jump" ref={root} data-escape-local onKeyDown={(event) => { if (event.key === "Escape" && open) { event.stopPropagation(); close(); } }}>
      <button
        type="button"
        ref={chip}
        className="activity-time-chip"
        aria-label={"Jump to time, now " + now}
        title="Jump to another time"
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={!!seekingLabel}
        onClick={toggle}
      >
        {seekingLabel ? "…" : now}
      </button>
      {open && (
        <form
          className="activity-time-menu"
          role="dialog"
          aria-label="Jump to time"
          onSubmit={(event) => {
            event.preventDefault();
            if (picked === undefined) return;
            onSeek(picked);
            close();
          }}
        >
          <input
            type="time"
            className="activity-time-input"
            aria-label="Target time"
            value={draft}
            required
            autoFocus
            onChange={(event) => setDraft(event.target.value)}
          />
          <div className="activity-hour-grid" role="group" aria-label="Hour">
            {HOURS.map((h) => (
              <button key={h} type="button" aria-pressed={h === hour} aria-label={"Jump to " + two(h) + ":00"} onClick={() => jump(h, 0)}>
                {two(h)}
              </button>
            ))}
          </div>
          <div className="activity-quarter-row" role="group" aria-label="Minute">
            {QUARTERS.map((m) => (
              <button key={m} type="button" aria-pressed={m === quarter} aria-label={"Jump to " + two(hour < 0 ? 12 : hour) + ":" + two(m)} onClick={() => jump(hour < 0 ? 12 : hour, m)}>
                :{two(m)}
              </button>
            ))}
          </div>
          <div className="activity-time-actions">
            <button type="button" className="button quiet" onClick={() => close()}>Cancel</button>
            <button type="submit" className="activity-jump-btn" disabled={picked === undefined}>Jump</button>
          </div>
        </form>
      )}
    </div>
  );
}
