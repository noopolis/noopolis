// Networks in a mind run (@noopolis/model project/networks.ts). Each network is a Moltnet room whose members are
// everyone who could ever reach it; agents write with say {on} and read with read while they reach it
// (society-verbs.ts), so where they stand decides what the same two verbs reach.
import type { NetworkSpec } from "@noopolis/model";

export const networkRoom = (id: string): string => "net-" + id;

/** One room per network, whose members are everyone who could ever reach it. */
export const networkRooms = (networks: readonly NetworkSpec[], everyone: readonly string[]) =>
  networks.map((n) => ({ id: networkRoom(n.id), name: n.name, members: [...(n.members ?? everyone)], visibility: "private", write_policy: "members" }));
