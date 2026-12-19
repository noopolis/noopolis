# src/moltnet

Moltnet as a phone shows it. Moltnet is the one network everything in the world runs on: its rooms are the groups,
its direct conversations the one-to-one threads, and its public room (`PUBLIC_ROOM`) carries the Agora, the public
square from `src/agora`, into the phone. A message in the public room is a post in the square. Data and pure
functions only; the builder draws the phone.

| File | Holds |
|---|---|
| `moltnet-types.ts` | `MOLTNET` (the name), rooms, contacts and messages in Moltnet's wire shape (target, from, parts), the inbox (with its Agora), `networkName`. |
| `moltnet-rooms.ts` | A person's rooms: home, family (with relatives outside the society), building, workplaces, direct conversations, the Agora's public room. Shared ids, so everyone in a room sees one room. |
| `moltnet-lines.ts` | What people write, by room topic and part of the day: each opener with the replies that fit it. |
| `moltnet-seeded.ts` | A mechanical person's seeded talk: exchanges per room, drawn from the society id. |
| `moltnet-trips.ts` | Coordinated shopping-trip talk between real flat residents who share trips to a local shop or market. |
| `moltnet-inbox.ts` | `phoneInbox`: rooms, messages and the Agora at a minute. `registerMoltnetSource` is the one door other features use to add rooms, talk and posts (a crowd's lives, a rumor in `buildingRoom(home)`); `runMessages` and `runPosts` turn a run's chat into Moltnet messages and Agora posts. |

## Rules

- Same seed, same threads: every draw goes through `seededDraw` keyed by the society id and a room id.
- An LLM agent's phone shows only the run's real messages and the square; nothing is seeded in its name.
- A source never edits another's rooms: it adds rooms, messages or posts, and a room with a known id merges by id.
- Posts live in `src/agora`; Moltnet only carries them. The Agora never imports Moltnet.
