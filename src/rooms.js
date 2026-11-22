const text = (value) => (typeof value === "string" ? value : "");

// A preset can own a private server. Give each placed copy a free network name and listen port.
export function separateLocalRoomServers(destination, teams, people) {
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
  const ports = new Set(reserved.map((n) => n.server?.listen?.port).filter(Number.isInteger));
  const copies = new Map();
  for (const n of incoming) {
    if (!owned.has(n.id) || !n.server?.listen || copies.has(n.id)) continue;
    let id = n.id;
    for (let i = 2; names.has(id) || (id !== n.id && originalNames.has(id)); i++) id = n.id + "-" + i;
    names.add(id);
    let port = n.server.listen.port;
    while (ports.has(port)) {
      port = (port % 65535) + 1;
      if (port === n.server.listen.port) throw Error("No free port for the local room server.");
    }
    ports.add(port);
    copies.set(n.id, { id, port });
  }
  for (const n of incoming) {
    const copy = copies.get(n.id);
    if (!copy) continue;
    n.id = copy.id;
    if (n.server?.mode === "managed") n.server.listen.port = copy.port;
  }
  for (const person of people)
    for (const a of person.surfaces?.moltnet || []) if (copies.has(a.network)) a.network = copies.get(a.network).id;
}

// Show declared access in the inspector without copying server credentials into a design.
export function roomSummaries(networks, teamId) {
  const rooms = [];
  for (const network of Array.isArray(networks) ? networks : []) {
    if (network?.provider !== "moltnet" || !text(network.id) || !Array.isArray(network.rooms)) continue;
    const auth = network.server?.mode === "managed" ? network.server.auth : null;
    for (const room of network.rooms) {
      if (!text(room?.id)) continue;
      rooms.push({
        teamId,
        network: network.id,
        room: room.id,
        visibility: text(room.visibility),
        publicRead: auth ? (auth.public_read ?? auth.mode === "open") === true : null,
        writePolicy: text(room.write_policy),
        members: Array.isArray(room.members) ? room.members.filter((id) => typeof id === "string") : [],
      });
    }
  }
  return rooms;
}
