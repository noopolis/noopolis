# population

Population by rules (docs/population.md): trait categories and values, nested
group trees, routine activities, merge rules, seeded trait draws and lowering to
Simfile 0.2 cohorts, policies, access sets and route planner instruments.

| File | Holds |
|---|---|
| `sha256.ts` | Pure TypeScript SHA-256 and seeded unit draws matching Simfile's stream convention. |
| `schema.ts` | Zod schemas and inferred types for `PopulationSettings`, `TraitCategory`, `PopulationGroup`, `Activity`, `RoutePlannerSpec` and `population/<slug>` references. |
| `validate.ts` | Share sums, group tree partition and cycle checks, `given` conditioning checks and activity reference checks. |
| `merge.ts` | Preset-plus-project merge (`mergePopulation`, `projectPopulation`) and root-to-leaf group tree inheritance (`resolvePopulationGroups`). |
| `draws.ts` | Seeded member trait draws (`drawMemberTraits`), keyed per category so adding a category leaves all other draws unchanged. |
| `buckets.ts` | A leaf's members drawn into cohort buckets (`memberBuckets`), kept for the last few leaves so a recompile draws nobody again. |
| `lower.ts` | Pure lowering helpers for spreads, walk speeds, anchors, place choices, modes and goals. |
| `rail-goals.ts` | Station connections on habitual trips between an off-map rail stop and city activities. |
| `compile.ts` | Lowering of resolved groups, categories and activities to genre-neutral Simfile 0.2 `instruments`, `access`, `policies` and `cohorts`. |
| `travel-groups.ts` | Splits one cohort bucket into solo travellers and travel groups by largest remainder. |
| `catalog.ts` | `createPopulationCatalog` and `registryPopulationCatalog` over registry `population` entries. |

## Rules

- Keep everything pure and DOM-free (no `node:*` imports; runs in both Node and browsers).
- Traits stay in Noopolis: `compilePopulation` emits only Simfile 0.2 counts, policies, access sets, instruments, numeric parameters, anchors and goals.
- Deterministic output: sort all emitted keys so the same seed always compiles byte-identically.
