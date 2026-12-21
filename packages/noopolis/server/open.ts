// `noopolis open <folder>`: the launcher on a free port in 46000 to 46999 and a deep link straight into the project's
// world, framed on its focus. The link selects a loaded project by id, never by path.
import type { Server } from "node:http";
import type { Society } from "@noopolis/model";
import { BoundaryError } from "@noopolis/model/folder";
import { currentSociety } from "./compile.ts";
import { resolveFolder, startNoopolis } from "./server.ts";

export const OPEN_PORTS = { first: 46000, last: 46999 } as const;
// Ports other local tools own. The launcher never probes or binds them, whatever is asked.
const RESERVED = new Set([4321, 55531]);

/** The place a project's link frames: its world focus, else its one household. */
export function focusPlace(society: Society): string | undefined {
  const focus = society.worldFocus?.place;
  if (focus) return focus;
  const homes = society.teams.filter((team) => team.groupType === "Household");
  return homes.length === 1 ? homes[0]?.id : undefined;
}

/** The deep link into a project's world on a launcher at `origin`. */
export function worldLink(origin: string, society: Society): string {
  const url = new URL("canvas", origin);
  url.searchParams.set("project", society.id);
  const place = focusPlace(society);
  if (place) url.searchParams.set("place", place);
  url.hash = "world";
  return url.href;
}

const inUse = (error: unknown): boolean => error instanceof Error && "code" in error && error.code === "EADDRINUSE";

/** Starts the launcher on `port`, or on the first free port of the open range from a random start. */
export async function openFolder(folder: string, port?: number): Promise<{ server: Server; root: string; url: string; link: string; society: Society }> {
  const root = await resolveFolder(folder);
  const { society } = await currentSociety(root);
  if (port !== undefined && RESERVED.has(port)) throw new BoundaryError(`Port ${port} is reserved. Choose a port from ${OPEN_PORTS.first} to ${OPEN_PORTS.last}.`);
  const span = OPEN_PORTS.last - OPEN_PORTS.first + 1, offset = Math.floor(Math.random() * span);
  const candidates = port !== undefined ? [port] : Array.from({ length: span }, (_, i) => OPEN_PORTS.first + (offset + i) % span);
  for (const candidate of candidates) {
    try {
      const { server, url } = await startNoopolis({ folder: root, port: candidate });
      return { server, root, url, link: worldLink(url, society), society };
    } catch (error) {
      if (!inUse(error) || port !== undefined) throw error;
    }
  }
  throw new BoundaryError(`No free port from ${OPEN_PORTS.first} to ${OPEN_PORTS.last}.`);
}
