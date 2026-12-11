// The debug panel (`?debug`): a small dock over the world that reads the page live, picks what is under a click and
// copies a pointer an engineer opens to see the same thing. Alt+click picks; Alt+Shift+C copies.
import * as React from "react";
import type { WorldPoint } from "../../worlds/contract/index.ts";
import { worldSpace, type DebugHost } from "./debug-host.ts";
import { pointerText, readingRows, type DebugReading } from "./pointer-text.ts";
import type { DebugPointer } from "./pointer.ts";
import { takeReading, type Picked } from "./reading.ts";
import { restorePointer } from "./restore.ts";

type RestoreState = "none" | "running" | "done" | "partial";
const READ_MS = 250, CLICK_SLOP = 5;

// Where a mouse event falls on the world canvas, or null off it.
function onWorld(event: MouseEvent): WorldPoint | null {
  const space = worldSpace(), hit = event.target instanceof Element ? event.target : null;
  // A world label (a place or person's name) is part of the picture; other controls over the world keep their clicks.
  const control = hit?.closest("button, a, input, textarea, select, [role=dialog]");
  if (!space || !hit || !space.contains(hit) || (control && !control.closest(".orbit-nodes"))) return null;
  const rect = space.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

async function writeClipboard(text: string, fallback: HTMLTextAreaElement | null): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    if (!fallback) return false;
    fallback.value = text;
    fallback.select();
    return document.execCommand("copy");
  }
}

// Picks with Alt+click, or any plain click while Pick is on; a drag stays a drag.
function usePicking(host: DebugHost, picking: boolean, pick: (picked: Picked) => void): void {
  const latest = React.useRef({ picking, pick });
  latest.current = { picking, pick };
  React.useEffect(() => {
    let down: { x: number; y: number } | null = null;
    const press = (event: PointerEvent): void => { down = { x: event.clientX, y: event.clientY }; };
    const click = (event: MouseEvent): void => {
      const point = onWorld(event), moved = down ? Math.hypot(event.clientX - down.x, event.clientY - down.y) : 0;
      if (!point || moved > CLICK_SLOP || !(event.altKey || latest.current.picking)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const probe = host.world()?.probe(point);
      if (probe) latest.current.pick({ probe, point: [point.x, point.y] });
    };
    window.addEventListener("pointerdown", press, true);
    window.addEventListener("click", click, true);
    return () => { window.removeEventListener("pointerdown", press, true); window.removeEventListener("click", click, true); };
  }, [host]);
}

// Keeps the ring over the selection as the camera and the selection move.
function useMarker(host: DebugHost, picked: Picked | null, marker: React.RefObject<HTMLDivElement | null>): void {
  React.useEffect(() => {
    let frame = 0;
    const place = (): void => {
      const ring = marker.current, space = worldSpace(), world = host.world();
      const found = picked && (world?.where(picked.probe.id) ?? picked.probe.at);
      const at = found && world?.screen(found);
      if (ring) {
        ring.hidden = !at || !space;
        if (at && space) {
          const rect = space.getBoundingClientRect();
          ring.style.transform = `translate(${rect.left + at.x}px, ${rect.top + at.y}px)`;
        }
      }
      frame = requestAnimationFrame(place);
    };
    if (picked) place();
    else if (marker.current) marker.current.hidden = true;
    return () => cancelAnimationFrame(frame);
  }, [host, picked]);
}

export function DebugPanel({ host, initial }: { host: DebugHost; initial?: DebugPointer | undefined }): React.JSX.Element {
  const [reading, setReading] = React.useState<DebugReading | null>(null);
  const [picked, setPicked] = React.useState<Picked | null>(null);
  const [picking, setPicking] = React.useState(false);
  const [restore, setRestore] = React.useState<{ state: RestoreState; problems: string[] }>({ state: initial ? "running" : "none", problems: [] });
  const [copied, setCopied] = React.useState<{ text: string; url: string } | null>(null), [status, setStatus] = React.useState("");
  const cursor = React.useRef<WorldPoint | null>(null), marker = React.useRef<HTMLDivElement | null>(null);
  const fallback = React.useRef<HTMLTextAreaElement | null>(null), state = React.useRef({ picked });
  state.current = { picked };
  usePicking(host, picking, setPicked);
  useMarker(host, picked, marker);
  React.useEffect(() => {
    const read = (): void => setReading(takeReading(host, state.current.picked, cursor.current));
    const move = (event: PointerEvent): void => { cursor.current = onWorld(event); };
    read();
    const timer = setInterval(read, READ_MS);
    window.addEventListener("pointermove", move, { passive: true });
    return () => { clearInterval(timer); window.removeEventListener("pointermove", move); };
  }, [host]);
  // A pick shows at once, not at the next reading.
  React.useEffect(() => { setReading(takeReading(host, picked, cursor.current)); }, [host, picked]);
  React.useEffect(() => {
    if (!initial) return;
    const abort = new AbortController();
    void restorePointer(host, initial, abort.signal).then((report) => {
      if (abort.signal.aborted) return;
      const restored: Picked | null = report.selection ? { probe: report.selection, point: initial.selection?.point } : null;
      if (restored) setPicked(restored);
      // The rows show what was opened by the time the panel says it is done.
      setReading(takeReading(host, restored ?? state.current.picked, cursor.current));
      setRestore({ state: report.problems.length ? "partial" : "done", problems: report.problems });
    });
    return () => abort.abort();
  }, [host, initial]);
  const copy = React.useCallback(async (): Promise<void> => {
    const full = takeReading(host, state.current.picked, cursor.current, true);
    if (!full) return setStatus("Open a project first.");
    const text = pointerText(full);
    setCopied({ text, url: full.url });
    setStatus(await writeClipboard(text, fallback.current) ? "Copied the pointer." : "Select the text below and copy it.");
  }, [host]);
  React.useEffect(() => {
    const key = (event: KeyboardEvent): void => {
      if (!event.altKey || !event.shiftKey || event.code !== "KeyC" || (event.target instanceof Element && event.target.closest("input, textarea"))) return;
      event.preventDefault();
      void copy();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [copy]);
  const rows = reading ? readingRows(reading) : [];
  return (
    <>
      <div className="debug-marker" ref={marker} hidden aria-hidden="true" />
      <aside className="debug-pointer" aria-label="Debug pointer" data-restore={restore.state} data-problems={restore.problems.join(" ") || undefined}
        data-selection={picked ? JSON.stringify(picked.probe) : undefined} data-pointer-url={copied?.url}>
        <header>
          <strong>Debug</strong>
          <button type="button" aria-pressed={picking} title="Pick with a plain click (Alt+click always picks)" onClick={() => setPicking(!picking)}>Pick</button>
          <button type="button" title="Copy a pointer to this view (Alt+Shift+C)" onClick={() => void copy()}>Copy</button>
          {picked && <button type="button" onClick={() => setPicked(null)}>Clear</button>}
        </header>
        {restore.state !== "none" && <p className="debug-status" role="status">
          {restore.state === "running" ? "Opening the pointer…" : restore.state === "done" ? "Opened the pointer." : restore.problems.join(" ")}
        </p>}
        <dl>{rows.map(([label, value]) => <React.Fragment key={label}><dt>{label}</dt><dd>{value}</dd></React.Fragment>)}</dl>
        <p className="debug-hint">{status || "Alt+click picks. Alt+Shift+C copies."}</p>
        <textarea ref={fallback} readOnly aria-label="Last copied pointer" value={copied?.text ?? ""} hidden={!copied} rows={3} />
      </aside>
    </>
  );
}
