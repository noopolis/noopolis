// Shared setup for the headless Chrome tests. They skip unless NOOPOLIS_PLAYWRIGHT names the Playwright package.
import type { Server } from "node:http";

export { driver, launchChrome as launch } from "@noopolis/builder/drivers/chrome";

export const closed = (server: Server): Promise<void> => new Promise((resolve) => server.close(() => resolve()));

/** Rectangles keyed by an element attribute, read inside the page. */
export interface Box { x: number; y: number; w: number; h: number }
