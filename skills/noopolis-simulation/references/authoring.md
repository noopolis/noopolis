# Authoring a noopolis.json

`noopolis.design.v1.schema.json` is the full contract (JSON Schema 2020-12). `example.noopolis.json` is a complete scene.

## Defaults reading fills in (frozen in v1)

| Where | Field | Default |
| --- | --- | --- |
| project | `name` | the id in words: `evening` reads `Evening` |
| project | `description`, `relations` | `""`, `[]` |
| project | `sceneRenderer`, `behavior` | the layout's skin and behavior (`buenos-aires-almagro`: `city`, `behavior/modern-city`) |
| project | `worldFocus` | `{ "place": <the one Household> }` when the design has a world and one home |
| group | `name` | the id in words: `home-mara-julian` reads `Home Mara Julian` |
| group | `parentId`, `color`, `mode`, `description`, `dynamics` | `null`, `blue`, `swarm`, `""`, `""` |
| person | `name` | the id in words |
| person | `role`, `story`, `goal`, `instructions`, `tools` | `Resident`, `""`, `""`, `""`, `[]` |
| person | `teamIds` | `[<the one Household>]` when the design has exactly one |

People are mechanical bodies and adults unless you say otherwise. Values you write always win.

## Allowed values

- `groupType`: `Team`, `Organization`, `Household`, `Circle`, `Mind`.
- `color`: `blue`, `coral`, `green`, `gold`.
- `homeDay.moments[].act`: `applaud` (clap at the window), `window` (look out).
- `liveSession.startMinute`: 0 to 1439. `liveSession.date`: `YYYY-MM-DD`; 2020-03-25 is the first evening of the 2020 applause in Buenos Aires.

In a scene with a lived morning, the amounts you set apply at the start of the day.
At the scene start, the simulation uses what remains after the morning.

## Almagro homes with a real address

`home-mara-julian` is a third-floor flat on Avenida Rivadavia. Other ids take a free building, and `noopolis validate` warns with `no_city_anchor`.

## Project probes

Keep the instruments with the simulation in `noopolis.json`. Use a project with a finite
`society.liveSession.ticks` and declared dynamics. A local queue example is in
`supermarket.noopolis.json`. Keep the original file safe by working on a new design copy.

Add each check under a unique id in `society.dynamics.probes`. For example, these checks
measure two thresholds on the same queue and one final sales count.

```json
{
  "rush": {"when": {"line": {"above": 3}}, "atLeast": 1},
  "busy": {"when": {"line": {"above": 2}}, "atLeast": 1},
  "served": {"when": {"sold": 10}, "atEnd": true}
}
```

- Test one declared queue, stock or source per check. Use equality, strict `above` or strict `below`.
- Choose either `atLeast` for the minimum number of matching samples or `atEnd` for the final state.
- A match count measures samples. It does not count distinct people.
- Keep checks independent of the rules. Never change the simulated behavior to pass a check.
- Report unsupported requests such as distinct message readers or custom sample intervals. Do not invent fields.

Validate the design folder using the pinned CLI. Compile with `<NOOPOLIS> compile <folder> --out <empty-dir>`.
In the compiled directory run `node preview/play.mjs --record --verify`, then `node preview/play.mjs --verify`.
Check that the replay verifies. Read `scene-run/receipt.json`. Match every requested id to its
`scene_` entry in `probes`. A missing entry means the check was not verified. Preserve failed
expectations and report their evidence. Never edit the generated recording.
