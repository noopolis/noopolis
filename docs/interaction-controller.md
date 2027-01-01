# Who decides where a resident goes?

An autonomous resident chooses a destination and can change it while walking. An invitation cannot move somebody else. The body settles travel, spacing, access and collisions. Other residents can follow a timetable. The view must draw the outcome of a decision. Opening a cutaway, looking at a shop window, or seeing a café customer must never assign work to an autonomous person.

The compiler selects the walking build for generated, mind-steered pedestrian sessions without real transit, road traffic, cohorts, group flows or external inputs. Other sessions keep the city package. The selection travels in `live-session.json` and keys the worker, exports, recording and headless runs. The two builds share the controller.

In Amsterdam with traffic, Anneke and Pieter left for Dam Square at step 80. Changing Anneke's route at step 90 got her back home at 103 or to work at 117. Pieter still reached the square at 127. The [city test](../packages/builder/src/simulation/scenarios/city-steered.test.ts) and [offline worker](../packages/builder/src/simulation/scenarios/steered-walk-browser.test.ts) cover the return home.

**Walking together is still limited in the city package.** When both kept going they reached the square a step apart. The recorded positions put them in encounter range for one of 46 shared walking steps, even when both named the other as a companion. Arrival times alone cannot establish a shared walk. Measure the separation in metres. One unit on this map spans 2.4 metres. Preserve the observed distance even when the walkers have the same plan.

## Rebuild the walking engine

The pedestrian build comes from fixed source commits of Simfile and Spawnfile. Its file names them under `provenance`. Build the model from current sources first. From the Noopolis root run

```sh
pnpm --filter @noopolis/model build
node packages/builder/scripts/build-browser-engines.ts --walking ../simfile ../spawnfile
git diff --exit-code -- packages/builder/src/simulation/live/browser-walking-payload.json
```

Without `--walking` the command builds the city package. The [city package correction](../packages/builder/scripts/forward-city-redirects.ts) forwards an explicit `replan: true` to the pinned city package. It refuses any other input. Retire it when the city engine is rebuilt from source.

## Who sets the pace?

A meeting can inform a resident of a plan. Each resident still controls whether to travel. An authored group in which one departure moves everyone is suitable only where the scenario actually delegates that decision. A person walking alone may head for the same place as a friend. They can share a pace only after each names the other in a current request. A change of destination can end the agreement.

To repeat the [city experiment](../packages/builder/scripts/measure-city-walks.ts), run the command below. Optionally add city names such as `amsterdam tokyo`. It uses the compiled module on each intact map. The two residents stay home until second 120. The driver then submits a request from each with the other as a companion. Both requests must succeed. A trip is measured only while both are walking, ending at the first arrival. The [walking tests](../packages/builder/src/simulation/live/live-steered-navigation.test.ts) compare complete paths. The [observer](../packages/model/src/measure/walking-pairs.ts) compares positions using the map scale. It counts missing coordinates separately and links to the first sample outside encounter range. The live encounter tracker supplies a separate check. At most 6.5 metres horizontally and 2.6 metres vertically counts as in range. This is a simulation convention. It cannot establish that two people heard each other.

```sh
node --conditions=noopolis-source packages/builder/scripts/measure-city-walks.ts
```

| Map | Step in seconds | Shared frames | Outside range | Longest stretch in frames | Greatest recorded gap in metres |
| --- | ---: | ---: | ---: | ---: | ---: |
| Amsterdam | 15 | 46 | 45 | 45 | 16.6 |
| Berlin | 15 | 117 | 114 | 83 | 56.3 |
| Florence | 20 | 15 | 14 | 14 | 20.0 |
| Paris | 15 | 14 | 9 | 8 | 8.9 |
| Rome | 30 | 28 | 28 | 28 | 39.4 |
| Tokyo | 20 | 36 | 25 | 12 | 167.0 |

Both people arrived on each route. An independent calculation using raw coordinates agreed on all 256 sampled frames and a repeat reproduced the six reports. Coarse observations miss events between samples. Only one route per map was checked. These results are evidence against treating two accepted requests as proof of walking together.

## Does the destination lead to the right front door?

- [Resident destinations](../packages/builder/src/simulation/live/live-goals.ts) can share an exit when the building identifier and the actual door coordinates agree. The four Almagro flats retain a common front door and separate indoor destinations.
- [Transit stops](../packages/builder/src/worlds/engines/street/layout/city-transit-lower.ts) attach to a connected public path. Exclude the final approach to a door and paths to a visitor's standing spot. Keep those paths for people visiting the place.

A stop beyond the mapped pedestrian network uses a reachable access point. Its walking distance is not exact.

## What the view shows

- Scheduled meals and calls apply only to residents controlled by the timetable. Where a replay has no phone observation, the action stays unknown.
- A new action replaces the previous pose within a room after a walk ends. Resting on a sofa does not imply using a phone.
- A rejected choice stays visible next to a successful one. Drafting, sending, waiting, taking no action and an empty reply have different evidence.
- The personal conversation view uses the words that reached that listener, at the time they arrived. Walking away in the middle of a sentence can leave only its start. Older saves can lack these records. They keep their own lines, and nothing is inferred about what others heard.
