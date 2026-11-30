// Shared setup for the headless Chrome tests. They skip unless NOOPOLIS_PLAYWRIGHT names the Playwright package.
import type { Server } from "node:http";
import type { Browser } from "playwright-core";

type Playwright = typeof import("playwright-core");

export const driver = process.env.NOOPOLIS_PLAYWRIGHT;

export async function launch(): Promise<Browser> {
  const { chromium } = await import(driver ?? "playwright-core") as Playwright;
  return chromium.launch({ channel: "chrome", headless: true });
}

export const closed = (server: Server): Promise<void> => new Promise((resolve) => server.close(() => resolve()));

/** Rectangles keyed by an element attribute, read inside the page. */
export interface Box { x: number; y: number; w: number; h: number }
