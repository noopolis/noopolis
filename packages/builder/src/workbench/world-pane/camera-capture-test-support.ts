// When a camera screenshot may be taken: the intended place is open and finished in the main world and in every feed
// tile, and both panes really look the intended way, which is read from each pane's own rendered projection and held
// against the heading it publishes and the heading expected from the design. The reading must then hold for eight
// drawn frames in a row; any frame that is invalid, or any change to a pane's stamps between frames, starts the run again.
// Test support only: the checks read the panes' own data attributes.
import type { Page } from "playwright-core";

/** A plan direction (x, z) a lens looks along. */
export type Heading = readonly [number, number];
/** What the shot must show: the place, the pose, and the heading each pane must look along (the main world's is left open when it frames the place from above on its own bearing). */
export interface CaptureWant { place: string; eye: boolean; tile: Heading; main?: Heading | undefined }
export interface CaptureRead { ok: boolean; why: string; key: string; /** Frames read so far. */ frames: number; /** Clock time the settled run began. */ since: number; /** Frames in that run. */ run: number }

export const STILL_FRAMES = 8;
const OPEN_DEPTH = 0.72, ANGLE_TOLERANCE = 2;

type Args = { want: CaptureWant; depth: number; tolerance: number; still: number; mode: "read" | "wait"; timeout: number };

const asArgs = (args: Args): Args => args;

/** The page side: judges the panes, and in `wait` mode samples every drawn frame until a run holds. */
function inPage({ want, depth, tolerance, still, mode, timeout }: Args): Promise<CaptureRead> {
  const WATCHED = ["data-camera", "data-lens", "data-camera-low", "data-cutaway", "data-cut-depth", "data-world-layer"];
  const NUMBER = /^-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i;
  const numbers = (text: string | undefined, count: number): number[] | null => {
    const parts = (text ?? "").trim().split(/\s+/);
    return parts.length === count && parts.every((p) => NUMBER.test(p) && Number.isFinite(Number(p))) ? parts.map(Number) : null;
  };
  const unit = (v: number[] | readonly number[] | null): number[] | null => {
    const [x = 0, z = 0] = v ?? [];
    const n = Math.hypot(x, z);
    return v && n > 1e-6 ? [x / n, z / n] : null;
  };
  const apart = (a: number[], b: readonly number[]): number => Math.abs(Math.atan2((a[0] ?? 0) * (b[1] ?? 0) - (a[1] ?? 0) * (b[0] ?? 0), (a[0] ?? 0) * (b[0] ?? 0) + (a[1] ?? 0) * (b[1] ?? 0))) * 180 / Math.PI;
  // The heading the pane really renders: the ground direction of the camera's front, from the right and down axes of its projection.
  const rendered = (el: HTMLElement): number[] | null => {
    const text = el.dataset["camera"], k = numbers(text, (text ?? "").trim().split(/\s+/).length);
    if (!k || (k.length !== 11 && k.length !== 15)) return null;
    const [rx = 0, ry = 0, rz = 0, dx = 0, dy = 0] = k.slice(5, 10), dz = k[10] ?? 0;
    return unit([ry * dz - rz * dy, rx * dy - ry * dx]);
  };
  const judge = (): { ok: boolean; why: string; key: string } => {
    const panes = [...document.querySelectorAll<HTMLElement>(".orbit-pane")];
    const main = panes.find((el) => !el.closest(".v33-cam-render"));
    const tiles = panes.filter((el) => !!el.closest(".v33-cam-render"));
    const key = [main, ...tiles].map((el) => `${el?.dataset["camera"] ?? ""}|${el?.dataset["lens"] ?? ""}|${el?.hasAttribute("data-camera-low") ? "low" : "sky"}|${el?.dataset["cutaway"] ?? ""}|${el?.dataset["cutDepth"] ?? ""}`).join(" / ");
    const fail = (why: string) => ({ ok: false, why, key });
    if (!main) return fail("no main world");
    if (main.dataset["worldLayer"] !== "meshes") return fail("the main world is still drawing");
    if (main.dataset["cutaway"] !== want.place) return fail(`the main world has ${main.dataset["cutaway"] || "no place"} open, not ${want.place}`);
    if (!(Number(main.dataset["cutDepth"]) > depth)) return fail("the main cutaway is still opening");
    if (!tiles.length) return fail("no feed tile");
    const heading = (el: HTMLElement, name: string, expected: Heading | undefined): string | null => {
      if (el.hasAttribute("data-camera-low") !== want.eye) return `${name} is ${want.eye ? "not yet at eye level" : "still at eye level"}`;
      const published = numbers(el.dataset["lens"], 2), shown = rendered(el);
      if (!published) return `${name} publishes no well-formed heading`;
      if (Math.abs(Math.hypot(published[0] ?? 0, published[1] ?? 0) - 1) > 0.02) return `${name} publishes a heading that is not a direction`;
      if (!shown) return `${name} renders no readable camera`;
      if (apart(published, shown) > tolerance) return `${name} publishes a heading other than the one it renders`;
      if (expected && apart(shown, expected) > tolerance) return `${name} renders a heading other than the one expected`;
      return null;
    };
    const bad = heading(main, "the main world", want.main);
    if (bad) return fail(bad);
    for (const tile of tiles) {
      if (tile.dataset["cutaway"] !== want.place) return fail("a tile has another place open");
      if (!(Number(tile.dataset["cutDepth"]) > depth)) return fail("a tile cutaway is still opening");
      const off = heading(tile, "a tile", want.tile);
      if (off) return fail(off);
    }
    return { ok: true, why: "", key };
  };
  if (mode === "read") return Promise.resolve({ ...judge(), frames: 1, since: performance.now(), run: 0 });
  return new Promise((resolve) => {
    let dirty = false, run = 0, previous = "", frames = 0, since = performance.now(), last = judge();
    const watch = new MutationObserver((records) => { if (records.some((r) => r.target instanceof HTMLElement && r.target.classList.contains("orbit-pane"))) dirty = true; });
    watch.observe(document.body, { subtree: true, attributes: true, attributeFilter: WATCHED });
    const end = performance.now() + timeout;
    const frame = (now: number): void => {
      frames++;
      const changed = dirty;
      dirty = false;
      last = judge();
      if (!last.ok) run = 0;
      else if (changed || last.key !== previous) { run = 1; since = now; }
      else run++;
      previous = last.ok ? last.key : "";
      if (run >= still) { watch.disconnect(); resolve({ ...last, frames, since, run }); return; }
      if (now > end) { watch.disconnect(); resolve({ ...last, ok: false, frames, since, run }); return; }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
}

/** One reading of both panes against what the shot should show. `why` names the first thing that is not yet true. */
export const readCapture = (page: Page, want: CaptureWant): Promise<CaptureRead> =>
  page.evaluate(inPage, asArgs({ want, depth: OPEN_DEPTH, tolerance: ANGLE_TOLERANCE, still: STILL_FRAMES, mode: "read", timeout: 0 }));

const timeoutFactor = Math.max(1, Number(process.env.NOOPOLIS_TIMEOUT_FACTOR) || 1);

/** Waits until the panes hold a valid reading for eight drawn frames in a row; throws the last reason on timeout. */
export async function waitForCapture(page: Page, want: CaptureWant, timeoutMs = 90_000): Promise<CaptureRead> {
  const scaled = Math.round(timeoutMs * timeoutFactor);
  const read = await page.evaluate(inPage, asArgs({ want, depth: OPEN_DEPTH, tolerance: ANGLE_TOLERANCE, still: STILL_FRAMES, mode: "wait", timeout: scaled }));
  if (!read.ok) throw new Error(`The camera view was not ready for its shot: ${read.why || `only ${read.run}/${STILL_FRAMES} steady frames in ${scaled}ms`}`);
  return read;
}
