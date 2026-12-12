# Scene dynamics in one noopolis.json

**Proposed design.** A door admits shoppers, a van delivers bread and a wire supplies news. Each is a source.
This is the sources and sinks pattern in discrete-event simulation. Sources supply exogenous inputs. Sinks remove them.
Once supported, a person or agent edits only the design and any local data. Start with the supermarket.

Add optional `society.dynamics` to `noopolis.design.v1`. Its five collections default to empty.
Keep the team’s `dynamics` text, transport `behaviorSettings` and summit `newsReplay` unchanged.
Never copy the object into Simfile’s `dynamics`. That key loads a trusted module, which the browser refuses.

| Collection | Meaning |
| --- | --- |
| `sources` | Each ID selects one destination. `people` names a queue, `items` a stock, `messages` a feed with one `to` address. The ID also counts arrivals. |
| `stocks` | Named nonnegative integer balances. Values give opening amounts. |
| `queues` | Initially empty lines at place IDs. Optional `open` gives daily hours. Optional `offer` names stock a visitor can buy. |
| `rules` | Ordered pairs of `when` and `then`. Transfer on each tick or react when a condition becomes true. |
| `probes` | Named tests on completed ticks. Each reports its match count, evidence and pass status. Probes never change state. |

Use the project ID as seed and `liveSession` as clock. Local seconds are `60 * startMinute + t` from tick zero.
Simfile’s `t` counts simulated seconds. Advance `date` every local midnight, independent of host time and playback speed.
Require a finite tick count and times aligned to tick boundaries. Windows include the start and exclude the end.

- `"at":["09:02"]` fires daily. `"every":"5m"` fires from tick zero. Each emits `batch` units, default one.
  `"batch":{"uniform":[0,3]}` draws an integer from zero through three per firing, including both ends.
- `perHour` is a daily step curve of integer rates. Start at zero until the first time. `days` sets weekday multipliers, default one.
  From zero, add rate times tick seconds. Emit whole multiples of 3600 and carry the remainder across boundaries.
  At 20 per hour, five-minute ticks give 1, 2, 2, then repeat. Break arrival ties by source ID and row number.
- Choose one timing form. A recorded tape supplies its own ticks. Only people may specify `players`.

## Supermarket (24 lines)

Two checkouts share a line. Each sells one loaf per minute. Customers wait through a stockout.

```json
{"format":"noopolis.design.v1","society":{
  "id": "morning-market", "worldLayout": "berlin", "worldFocus": {"place":"grocer"},
  "liveSession": {"date":"2026-12-11","startMinute":538,"simSecondsPerTick":60,"ticks":7},
  "teams": [{"id":"grocer","groupType":"Organization","buildingUse":"grocery"}],
  "people": [{"id":"ana","role":"Cashier","teamIds":["grocer"],"stationary":true},
    {"id":"ben","role":"Cashier","teamIds":["grocer"],"stationary":true}],
  "dynamics": {
    "stocks": {"bread":4,"sold":0,"stockouts":0},
    "queues": {"line":{"at":"grocer"}},
    "sources": {
      "door":{"people":"line","perHour":{"08:00":180,"09:00":60,"09:04":0}},
      "van":{"items":"bread","at":["09:02"],"batch":8}
    },
    "rules": [
      {"when":"tick","then":{"from":"line","to":"exit","max":2,"take":"bread","give":"sold"}},
      {"when":{"bread":0},"then":{"add":"stockouts"}}
    ],
    "probes": {
      "empty":{"when":{"bread":0},"atLeast":3},
      "rush":{"when":{"line":{"above":3}},"atLeast":1},
      "served":{"when":{"sold":10},"atEnd":true}
    }
  }
}}
```

| End of tick | 08:58 | 08:59 | 09:00 | 09:01 | 09:02 | 09:03 | 09:04 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Arrived this tick | 3 | 3 | 1 | 1 | 1 | 1 | 0 |
| Waiting | 1 | 2 | 3 | 4 | 3 | 2 | 0 |
| Bread left | 2 | 0 | 0 | 0 | 6 | 4 | 2 |
| Sold so far | 2 | 4 | 4 | 4 | 6 | 8 | 10 |

At every tick, total arrivals equal sales plus waiting. Bread plus sales equals four plus deliveries.
Three empty samples give one stockout. Removing the van leaves six waiting and fails `served`.

## Mall (34 lines)

Friday brings 60 shoppers and Saturday 120. Nine are players. Others browse books until the cafe opens,
then go for coffee. After the bookshop shuts, new arrivals go straight to the cafe.
Shopper 20 arrives at 09:55 Friday. At 10:00 a choice of coffee overrides the default move to books.

```json
{"format":"noopolis.design.v1","society":{
  "id": "weekend", "worldLayout": "berlin", "worldFocus": {"place":"arcade"},
  "liveSession": {"date":"2026-12-11","startMinute":540,"simSecondsPerTick":300,"ticks":313},
  "teams": [
    {"id":"arcade","groupType":"Organization","buildingUse":"mall"},
    {"id":"bookshop","parentId":"arcade","groupType":"Team"},
    {"id":"coffee","parentId":"arcade","groupType":"Team"}
  ],
  "people": [{"id":"jo","teamIds":["bookshop"],"role":"Bookseller","stationary":true}],
  "dynamics": {
    "stocks": {"novels":0},
    "queues": {
      "hall":{"at":"arcade","open":["09:00","11:00"]},
      "books":{"at":"bookshop","open":["09:00","10:30"],"offer":"novels"},
      "cafe":{"at":"coffee","open":["09:30","11:00"]}
    },
    "sources": {
      "delivery":{"items":"novels","at":["09:00"],"batch":{"uniform":[3,7]}},
      "door":{"people":"hall","perHour":{"09:00":20,"10:00":40,"11:00":0},"days":{"sat":2},
        "players":{"share":0.05,"persona":"Visitor {n} wants a mystery. Ask Jo for advice.",
          "model":"local-shopper","calls":27,"tokens":54000}}
    },
    "rules": [
      {"when":"tick","then":{"from":"hall","to":"books"}},
      {"when":"tick","then":{"from":"hall","to":"cafe"}},
      {"when":"tick","then":{"from":"books","to":"cafe"}},
      {"when":"tick","then":{"from":"cafe","to":"exit"}}
    ],
    "probes": {
      "traffic":{"when":{"door":180},"atEnd":true},
      "visit":{"when":{"cafe":{"above":0}},"atLeast":1}
    }
  }
}}
```

## Clank and Slop (34 lines plus 4 lines of local data)

This short scene keeps the 13 staff. For their full day, add the same `dynamics` and feed to
`society/scene-clank-and-slop@0.1.0`. Keep its 09:15 start, trips and 09:30 conference. Set an end tick.
Promote Klaxon as below for a model turn. The preset’s `mind.voice` alone leaves the body mechanical.

```json
{"format":"noopolis.design.v1","society":{
  "id":"scene-clank-and-slop","worldLayout":"berlin","worldFocus":{"place":"clank-and-slop","floor":1},
  "liveSession":{"date":"2026-12-11","startMinute":555,"simSecondsPerTick":60,"ticks":16},
  "teams":[
    {"id":"clank-and-slop","groupType":"Organization","buildingUse":"press","mapBuilding":153,
     "bundles":[{"bundle":"network-access","params":{"networks":["internet"]}}]},
    {"id":"cs-editors","parentId":"clank-and-slop","groupType":"Team"},
    {"id":"cs-research","parentId":"clank-and-slop","groupType":"Team"},
    {"id":"cs-reporters","parentId":"clank-and-slop","groupType":"Team"},
    {"id":"cs-production","parentId":"clank-and-slop","groupType":"Team"}
  ],
  "people":[
    {"id":"brass","teamIds":["cs-editors"],"role":"Editor-in-chief"},
    {"id":"spike","teamIds":["cs-editors"],"role":"Review editor"},
    {"id":"klaxon","teamIds":["cs-research"],"role":"Social wire","mind":{"body":"llm"},
     "instructions":"Read the wire. Bring one unverified lead and its source to Brass.",
     "items":[{"id":"klaxon-phone","kind":"tool","label":"phone","count":1,
       "bundles":[{"bundle":"network-access","params":{"networks":["internet"]}}]}]},
    {"id":"morgue","teamIds":["cs-research"],"role":"Research archivist"},
    {"id":"cogsworth","teamIds":["cs-reporters"],"role":"Hardware reporter"},
    {"id":"sprockett","teamIds":["cs-reporters"],"role":"Escalation reporter"},
    {"id":"foreman","teamIds":["cs-reporters"],"role":"Macro reporter"},
    {"id":"graves","teamIds":["cs-reporters"],"role":"Commodities reporter"},
    {"id":"tinkerton","teamIds":["cs-reporters"],"role":"Policy reporter"},
    {"id":"vesta","teamIds":["cs-reporters"],"role":"The Hearth columnist"},
    {"id":"ledger","teamIds":["cs-production"],"role":"Forecast settlement"},
    {"id":"caslon","teamIds":["cs-production"],"role":"Compositor"},
    {"id":"pressman","teamIds":["cs-production"],"role":"Press operator"}
  ],
  "dynamics":{
    "sources":{"wire":{"messages":{"json":"wire.json"},"at":["09:20","09:25"],"to":{"post":"agora"}}},
    "probes":{"received":{"when":{"wire":2},"atEnd":true}}
  }
}}
```

The fictional `wire.json` items arrive at ticks 5 and 10. `wire` counts inputs, independent of reads.

```json
[
  {"id":"lab-1","title":"Lab opens a chip testing line","url":"https://lab.example/line"},
  {"id":"lab-2","title":"Union requests an inspection","url":"https://union.example/request"}
]
```

## Compilation and execution

Noopolis authors and compiles. Extend the shared compact reader, writer and schema. Read the current revision first.
Share `compileProject` and `liveSessionFiles` between `noopolis validate <folder> --json`, `noopolis compile <folder> --out <empty-dir>` and UI export.
Only the Noopolis compiler writes Simfile. Merge into `simulationSource` under reserved IDs. Preserve weather, routes and probes.
Reject collisions, mixed trace and module worlds, or unsupported versions. Simfile runs the same trace locally and in the browser.

1. **Generate.** Simfile 0.2 suffices for counts. Bound integer variables over the session. Reject possible overflow.
   Emit zero-padded generator IDs in execution order. Use `set_eq` with `t`, `mod`, `floor` and `step` for time gates,
   weekday offsets and credit. Derived variables run later, so reading derived `local_minute` here would lag.
   Reset the draw variable, add a seeded uniform draw on `[lo, hi+1)`, floor and cap at hi. Use stable IDs per source.
2. **Transfer.** At closing send occupants to `exit`. Skip moves into closed queues. Admit arrivals before service.
   For each tick rule in array order, reserve `min(remaining, max, available stock)`, ignoring omitted limits.
   Apply the reserved amount with `delta_eq`. Subtract `take`, increment `give` and stage moves until all transfers finish.
   At 09:02 the van brings eight loaves. Five people now wait. The checkouts serve two, leaving three people and six loaves.
   Each person moves at most once per tick. Unserved people wait. Track FIFO order by total admissions and departures.
3. **React.** Integer equality `k` means strictly above `k-1` and below `k+1`. Also accept `above` or `below`.
   Use `per_crossing` rules for false-to-true edges, initially false. `add` emits `variable:delta` of one.
   Conditions share the post-generator snapshot. Reserve separate counters for rule writes. No same-tick cascades.
4. **Observe.** Translate `atLeast` and `atEnd` to native `at_least` and `at_end` on final samples.
   Follow the crowd viewer’s level of detail. Unseen people stay counts. Draw visible ranks from seed, queue and admission number.
   Drop these figures on zoom out. They never enter Simfile presence or the agent roster. Camera changes cannot change the run.

### Players without clock stalls

`players` accepts either `count` (first N) or `share` in (0,1]. Select arrival n when `floor(n * share)` increases.
Use integer ratios across the run. The mall selects every twentieth shopper. Camera position has no effect.
Expand `{n}` with the arrival number. Precompile one dormant Spawnfile member per possible selection. Reject designs above the host limit.
Bind once on arrival and retire on exit. Subtract players from anonymous inflow. Probes sum both populations.
Keep unoccupied slots out of the street, turn loop and message audience. This needs a session binding for active visits.

Spawnfile owns membership. Daimon runs each player’s own decisions. Simfile never selects, wakes or waits for a mind.
Simfile tracks place and dwell per player. Give each player private `fed_by` intent variables. Consume each sequence number once.
Players may choose an open shop, stay for N ticks, exit, buy one available unit or use `say` with a reachable person.
Apply the same capacity and hours. Resolve competing purchases by arrival number. Give no direct stock write access.
Resolve model aliases only to configured local Ollama or subscription Colab vLLM endpoints. No embedded keys, paid APIs or provider switching.
Require positive per-source run budgets. Reserve a call plus input and maximum output tokens atomically. Charge retries and refund unused tokens.
Record every turn by visit and decision ID. Keep model, request, answer, usage, outcome and ticks for request, receipt and application.
Give new players one tick before default movement. A chosen stay sets the next deadline. Take valid answers at the next unsealed tick.
At the deadline apply an available choice first, else the usual rule, including on outage or exhaustion. Discard superseded replies.

### External inputs and exact replay

Read `json` arrays or `{"rss":"wire.xml"}` in file order. Each firing takes the next batch. Exhaustion emits nothing.
Pin contained files by digest in the revision. Bound bytes and rows. Reject XML DTDs. Treat text as data, never instructions.
Keep ID (RSS guid or content hash), title, optional URL, text and publication time. Deduplicate by source and ID.
`{"tape":"wire.jsonl"}` reads recorded input payloads in tick and sequence order, with no second schedule.
Live ingestion is off by default. Only an explicit local capture may read an allowlisted free RSS feed.
Select live capture in the host, never via a URL in the design. Log gaps, failures and duplicates. Never fetch during validation, compilation or replay.

**Simfile gap.** Numeric `fed_by` acts have agentic provenance. Rule messages allow only numeric substitutions.
Add one bounded external input channel to the shared trace session. Bind a source, quota variable and fixed destination.
Before edge rules, admit each due row separately. A tape supplies exact ticks. Live input uses the next unsealed tick.
Write `world.input` with external provenance, source, ID, tick, sequence, normalized payload and digest before any effect.
Increment the accepted count. Link outputs to input events. Keep file parsing and live capture outside Simfile’s kernel.
Bump the language version for new declarations, migrate older files and preserve old trace bytes. No retail or model primitives.

Use `{"post":"agora"}` as an alias for the simulated Internet room `net-internet`, `{"dm":"klaxon"}` for a private message,
or `{"notice":"cs-research"}` for a visible sign there. Project `world.message`, `world.dm` or a scoped notice once by event ID.
Moltnet carries chat. Enforce membership, device or place reach and sight. Show unread counts under `New` and content via `read`.
Record delivery and reads separately. No forced wake or real-world post.

Seal `world/ledger.jsonl`, samples, report, session lines and turn captures with the design, engine digest, seed and clock.
Save the input tape beside `world-input/acts.json`. Capture during actual play. The export pass must consume that same evidence.
Replay sealed observations directly. For verification, inject recorded external rows and agent acts in original order,
including actual application ticks. Disable models, feeds and sends. Reject missing or altered evidence. Compare canonical hashes.

## Validation and build gates

Report independent issues in source order with file, JSON Pointer, line, column, code, message and fix.
Reject unknown dynamics keys, ID clashes, dangling references, invalid counts, ambiguous timing, missing weekday dates and path escapes.

| Pointer in noopolis.json | Code and suggested fix |
| --- | --- |
| `/society/dynamics/rules/0/then/take` | `unknown_stock` Replace “bred” with “bread”. |
| `/society/dynamics/sources/door/players/share` | `invalid_share` Use 0.05 for five percent. |
| `/society/dynamics/sources/wire/messages/json` | `missing_feed` Add wire.json beside the design or select a recorded tape. |

1. **Supermarket pilot.** Test old designs and invalid edits. Match every table cell, stockout count and failed control in both engines.
   Compare UI and CLI export bytes, two replay hashes and visible queue length. Record time, bytes and zero calls or fees.
2. **Mall.** Omit `players` first. Check both daily totals, closed doors, single transfers, seeded draws and equal counts at every zoom.
3. **Newsroom.** Verify Klaxon reads both titles. Deny a reader without access. Test same-tick items, duplicates, RSS, JSON and tape.
   Remove the files, block network access and reproduce the ledger offline. Corrupt one row and require rejection.
4. **Players.** Test nine unique players, purchase contention, delayed and stale answers, outages and both caps with a fake provider.
   Prove one authorized local turn changes a visit. Replay with zero calls. Require approval before scaling.
