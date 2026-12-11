// Opens a debug pointer (src/workbench/debug) in headless Chrome on a dev server, the way an engineer reads a bug
// report: it waits for the world and the restore, then saves a screenshot of the world pane and of the page and the
// selected object's details.
//
//   node packages/builder/scripts/open-debug-pointer.ts <pointer> --server http://127.0.0.1:5287 [--out dir]
//
// <pointer> is the copied text block, its link or the bare `dbg` value; `-` reads it from stdin and `@file` from a
// file. The window takes the pointer's size, so the world canvas frames the same view.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { launchChrome } from "./chrome-driver.ts";
import { findPointer, pointerUrl } from "../src/workbench/debug/pointer.ts";

interface Options { pointer: string; server: string; out: string; timeoutMs: number }

function options(argv: readonly string[]): Options {
  const named = (flag: string): string | undefined => { const i = argv.indexOf(flag); return i >= 0 ? argv[i + 1] : undefined; };
  const flags = new Set(["--server", "--out", "--timeout"]);
  const positional = argv.filter((arg, i) => !flags.has(arg) && !flags.has(argv[i - 1] ?? ""));
  const source = positional.join(" ").trim();
  const pointer = source === "-" ? readFileSync(0, "utf8") : source.startsWith("@") ? readFileSync(source.slice(1), "utf8") : source;
  const server = named("--server");
  if (!pointer || !server) throw Error("Usage: open-debug-pointer.ts <pointer | link | - | @file> --server <dev server URL> [--out dir] [--timeout ms]");
  return { pointer, server, out: named("--out") ?? ".local/debug-pointer", timeoutMs: Number(named("--timeout")) || 240_000 };
}

/** The pointer's link moved onto `server`, keeping its page path and view. */
export function serverLink(text: string, server: string): { url: string; viewport: { width: number; height: number } } {
  const found = findPointer(text);
  if (!found) throw Error("No debug pointer in the text given.");
  const page = found.url ? new URL(found.url) : new URL("/canvas#world", server), base = new URL(server);
  page.protocol = base.protocol;
  page.host = base.host;
  const [width = 1440, height = 900] = found.pointer.viewport ?? [];
  return { url: pointerUrl(page.href, found.pointer), viewport: { width, height } };
}

async function main(): Promise<void> {
  const { pointer, server, out, timeoutMs } = options(process.argv.slice(2));
  const { url, viewport } = serverLink(pointer, server);
  mkdirSync(out, { recursive: true });
  const browser = await launchChrome();
  try {
    const page = await browser.newPage({ viewport });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(url);
    const panel = page.locator('.debug-pointer:is([data-restore="done"], [data-restore="partial"])');
    await panel.waitFor({ state: "attached", timeout: timeoutMs });
    const state = await panel.evaluate((el: HTMLElement) => ({
      restore: el.dataset["restore"], problems: el.dataset["problems"] ?? "",
      selection: el.dataset["selection"] ? JSON.parse(el.dataset["selection"]) as unknown : null,
      rows: Array.from(el.querySelectorAll("dt")).map((dt) => [dt.textContent, dt.nextElementSibling?.textContent]),
    }));
    const world = path.join(out, "world.png"), whole = path.join(out, "page.png"), details = path.join(out, "selection.json");
    await page.screenshot({ path: whole });
    // The world alone: the panel steps aside for the shot, the ring over the selection stays.
    await page.locator(".debug-pointer").evaluate((el: HTMLElement) => { el.style.visibility = "hidden"; });
    await page.locator('.map-panel[data-pane="world"]').screenshot({ path: world });
    writeFileSync(details, JSON.stringify({ url, ...state, pageErrors: errors }, null, 2) + "\n");
    console.log(`Opened ${url}\nRestore: ${state.restore}${state.problems ? " (" + state.problems + ")" : ""}`);
    for (const [label, value] of state.rows) console.log(`  ${(label ?? "") + ":"} ${value ?? ""}`);
    console.log(`Saved ${world}, ${whole} and ${details}`);
    if (state.restore !== "done") process.exitCode = 1;
  } finally {
    await browser.close();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
