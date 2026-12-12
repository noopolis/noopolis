# rumor

The lockdown rumor experiment: the rumor "the supermarket is running out of toilet paper" spreading through Palacio
Raggio, Avenida Rivadavia 4498, Almagro, from Wednesday 25 March 2020. A dose-threshold contagion (Dodds and Watts
2004; Centola and Macy 2007). Modeled behavior, not validated human behavior.

| File | Holds |
|---|---|
| `building.ts` | The fixed building: 68 invented residents in 36 flats on two stairs plus the encargado's, chat members, dogs, smokers, the planted residents. |
| `decisions.ts` | Validates recorded actions and binds them to the seed, config and observations. |
| `config.ts` | The run settings, the 5 minute clock, places and channels. |
| `schedule.ts` | The seeded day of every resident: shopping, rubbish, dog walks, courtyard, the encargado, meals and chat checks. |
| `encounters.ts` | Who meets whom in a tick: stairs, courtyard, the Dia queue and meals. |
| `world.ts` | `RumorWorld`: the synchronous k-distinct-sources rule, the chat (group post or forwards), shopping and the shelf, snapshots. |
| `run.ts` | `runRumor`, the event hash and the heard and repeating curves. |
| `section.ts` | The cutaway layout: where each resident stands in each tick. |
| `provider.ts` | The Simfile dynamics provider (`simfile.dynamics-provider.v1`); the batch bundles it per run. |

## Rules

- Pure and DOM-free; every draw is a keyed SHA-256 draw on the seed. Same seed and inputs, same events.
- The builder records responses outside Simfile. The provider consumes only fixed data. See Spawnfile specs/ECOSYSTEM_RUNTIME_BOUNDARIES.md.
- Schedules never depend on the rumor, so the contact network of a seed is the same in every condition.
- A tick is synchronous: who repeats is fixed at its start, and hearings apply after every encounter is drawn.
- `provider.ts` keeps its own copy of the Simfile types it uses; the model imports no other package.
