# src/moltnet

Moltnet as a phone shows it. Moltnet is the one network everything in the world runs on: its rooms are the groups,
its direct conversations the one-to-one threads, and a post is a message in a public room with a painted picture
(`MoltnetCard`) attached. Data and pure functions only; the builder draws the phone.

| File | Holds |
|---|---|
| `moltnet-types.ts` | `MOLTNET` (the name), rooms, contacts, cards and messages in Moltnet's wire shape (target, from, parts). |
| `moltnet-rooms.ts` | A person's rooms: home, family (with relatives outside the society), building, workplaces, direct conversations, the public room. Shared ids, so everyone in a room sees one room. |
| `moltnet-lines.ts` | What people write, by room topic and part of the day, and post captions. |
| `moltnet-seeded.ts` | A mechanical person's seeded day: exchanges per room and posts, drawn from the society id. |
| `moltnet-inbox.ts` | `phoneInbox`: rooms and messages at a minute. `registerMoltnetSource` is the one door other features use to add rooms and talk (a crowd's lives, a rumor in `buildingRoom(home)`); `runMessages` turns a run's chat into Moltnet messages. |

## Rules

- Same seed, same threads: every draw goes through `seededDraw` keyed by the society id and a room or author id.
- An LLM agent's phone shows only the run's real messages and public posts; nothing is seeded in its name.
- A source never edits another's rooms: it adds rooms or messages, and a room with a known id merges by id.
