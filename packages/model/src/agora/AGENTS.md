# src/agora

The Agora: the public square, the same one ancient Athens had. Anyone may post there. The people near the square and
those who follow the author see a post and answer it; how many can see it is its reach. Data and pure functions only.

The core knows no device. In a modern city the square lives in a phone: `src/moltnet` carries it and the builder's
Phone tab shows it. In Athens the square is a real place where people speak in person; that view passes its own
`near` (who stands in the place at that minute) to `agoraView` and draws the square, with no phone.

| File | Holds |
|---|---|
| `agora-types.ts` | `AGORA` (the name), posts, answers, painted cards (`AgoraCard`), and `SeenPost` (a post with its reach). |
| `agora-square.ts` | A person's square (their home's district), who they follow, `canSee`, `audienceOf`, and the `Near` test a view may replace. |
| `agora-lines.ts` | Captions under each kind of picture and the answers that fit them. |
| `agora-seeded.ts` | A mechanical person's posts and the answers they get, drawn from the society id. |
| `agora.ts` | `agoraView`: what one person finds in the square at a minute. |

## Rules

- Never import a device or a network: no `src/moltnet`, no phone, no transport. The dependency check enforces it.
- Same seed, same square: every draw goes through `seededDraw` keyed by the society id and the author or post id.
- An LLM agent's posts come only from the run; nothing is seeded in its name.
