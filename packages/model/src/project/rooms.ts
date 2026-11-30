import type { Network, Person, Society, Team } from "./schema.ts";

const text = (value: unknown): string => (typeof value === "string" ? value : "");

// A preset can own a private server. Give each placed copy a free network name and listen port.
export function separateLocalRoomServers(destination: Society, teams: Team[], people: Person[]): void {
  const incoming = teams.flatMap((t) => t.networks || []);
  const owned = new Set(
    teams
      .filter((t) => t.localRoomServers === true)
      .flatMap((t) => (t.networks || []).filter((n) => n.server?.mode === "managed").map((n) => n.id)),
  );
  if (!owned.size) return;
  const existing = [destination, ...destination.teams].flatMap((t) => t.networks || []);
  const reserved = [...existing, ...incoming.filter((n) => !owned.has(n.id))];
  const names = new Set(reserved.map((n) => n.id));
  const originalNames = new Set(incoming.map((n) => n.id));
  const ports = new Set(reserved.map((n) => n.server?.listen?.port).filter((port) => Number.isInteger(port)));
  const copies = new Map<string | undefined, { id: string | undefined; port: number | undefined }>();
  for (const n of incoming) {
    if (!owned.has(n.id) || !n.server?.listen || copies.has(n.id)) continue;
    let id = n.id;
    for (let i = 2; names.has(id) || (id !== n.id && originalNames.has(id)); i++) id = n.id + "-" + i;
    names.add(id);
    let port = n.server.listen.port;
    while (ports.has(port)) {
      port = (Number(port) % 65535) + 1;
      if (port === n.server.listen.port) throw Error("No free port for the local room server.");
    }
    ports.add(port);
    copies.set(n.id, { id, port });
  }
  for (const n of incoming) {
    const copy = copies.get(n.id);
    if (!copy) continue;
    n.id = copy.id;
    if (n.server?.mode === "managed" && n.server.listen) n.server.listen.port = copy.port;
  }
  for (const person of people)
    for (const a of person.surfaces?.moltnet || []) { const copy = copies.get(a.network); if (copy) a.network = copy.id; }
}

// Show declared access in the inspector without copying server credentials into a design.
export interface RoomSummary { teamId: string; network: string; room: string; visibility: string; publicRead: boolean | null; writePolicy: string; members: string[] }
export function roomSummaries(networks: unknown, teamId: string): RoomSummary[] {
  const rooms: RoomSummary[] = [];
  for (const network of (Array.isArray(networks) ? networks : []) as Partial<Network>[]) {
    if (network?.provider !== "moltnet" || !text(network.id) || !Array.isArray(network.rooms)) continue;
    const auth = network.server?.mode === "managed" ? network.server.auth : null;
    for (const room of network.rooms) {
      if (!room?.id || !text(room.id)) continue;
      rooms.push({
        teamId,
        network: network.id as string,
        room: room.id,
        visibility: text(room.visibility),
        publicRead: auth ? (auth.public_read ?? auth.mode === "open") === true : null,
        writePolicy: text(room.write_policy),
        members: Array.isArray(room.members) ? room.members.filter((id: unknown) => typeof id === "string") : [],
      });
    }
  }
  return rooms;
}
