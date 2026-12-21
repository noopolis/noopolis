# Events console

The clock panel's Events view: every event a session's records hold, in one filterable list, with one event in full
beside it. It reads records; it keeps no log of its own.

| Source | Record | Rows |
|---|---|---|
| `simfile-events.ts` | The session recording, one `noopolis.world-live-frame.v1` line per tick (`session-recording.ts`, read off the main thread with `scan`) | ticks, arrivals, departures, transit, rule firings, acts and their results, roads, world messages, organization messages, other Simfile events |
| `world-events.ts` | The mind run's world record, `world.jsonl` (`scripts/society-world.ts`), and its observer record's model calls (`scripts/society-lines.ts`), read through the mind worker's `records` ask | world verbs (`verb`), world changes, purchases, wages, talk, wakes, decisions, model calls (`model` entries) |
| `ledger-events.ts` | Each LLM body's Mneme ledger (`memory/events.jsonl`) and Daimon causal ledger (`telemetry/causal.jsonl`, `noopolis.causal-event.v1`) | memory writes, recalls, turns |
| `event-feed.ts` (`tourRow`) | The tour storyteller's and the tour film's family message calls (`workbench/shared/tour-storyteller.ts`, `tourCalls`) | model calls |

- Every model call of a mind run is recorded once, as a `model` entry in the run's observer record beside its councils
  and line traces (`scripts/society-model-calls.ts`, `society-lines.ts`), never in the world record, which agents read
  and inner parts must not reach: provider, model, the current wake it was shown, reply, tool calls, tokens, latency,
  the tick asked and the tick applied, and errors. Pages carry it without its prompt; the detail pane reads the entry
  whole (`record` ask).
- Ledger lines carry wall clock times, not ticks: `WallTicks` maps them to the tick the dock showed then
  (`live-replay.ts` notes each live tick).
- `EventStore` keeps at most `ROWS_KEPT` rows in tick order and the filtered rows beside them; a new batch only
  refilters the rows it lands among. `EventList` draws only the rows in view.
- Polls are bounded (`TICKS_PER_POLL` ticks, one world record page), so catching up on a long run never blocks a frame.
- Filters combine (`event-filter.ts`): types, agents, one place, a tick range and words.
