# Population by rules

Design, not built. Anything marked **exists** is in the code today; everything else is planned. Weather reactions
plug in as described in [weather-addon.md](weather-addon.md); the body and mind contract is section 6 of
[WORLD_ONTOLOGY.md](WORLD_ONTOLOGY.md).

Today every inhabitant is written out by hand or by a generator, one person, one presence entry and one course
each. This design describes a city's people by rules instead: who lives here, what they do, where they go and who
passes through, so a society can hold 5,000 inhabitants around a handful of characters with stories.

## Approved decisions

1. **Profiles from categories.** Traits come in categories: hobbies, jobs and employers (city government, post
   office, red-light district work, bartending), preferences (likes ice cream, likes rain, hates crowds). Each
   trait value has a share and is spread across the population by seeded draws. Known practice: *synthetic
   population generation*, usually by *iterative proportional fitting* (IPF) of a joint table to census marginals,
   used by transport and epidemic models to build realistic people from aggregate statistics.
2. **Groups and subgroups.** Groups nest (residents > workers > bartenders). Each level adds routines and place
   choices. Inhabitants go to bars, groceries, church, work and school. Known practice: *activity-based travel
   demand models* (MATSim, ActivitySim), where each agent carries a day plan of activities with time windows and
   picks places by a destination choice model.
3. **Tourists.** Visitors arrive and leave over the day. One-time visitors are discarded after they leave, at zero
   cost; a share are regulars who come back.
4. **Players.** A few hand-curated characters with their own stories get LLM minds and more compute. The
   statistical crowd runs mechanically around them, and mechanical bodies never count as agent evidence. A crowd
   member can be promoted to a player. Known practice: *cognitive level of detail* (simulation LOD), from games and
   crowd simulation, where detail of thought follows importance to the player.
5. **Settings stay simple.** As with weather: each installed add-on contributes a section to entity pages, groups
   set defaults, authors override a few people, presets come first and details are one click away.

6. **One behavior contract for every kind of mind** (decided 2026-12-05). Everything built here must work for
   three kinds of actor through the same senses, schedules and actions: a deterministic mechanical policy (the same
   sensed situation always gives the same action), a stochastic mechanical policy (seeded randomness), and an LLM
   or other reasoning agent (not repeatable; its decisions are recorded). Determinism is judged from the actor's own
   point of view: a deterministic actor may sense a world that is not (live weather) and still react the same way to
   the same situation. Known practice: a *policy* in reinforcement learning, deterministic or stochastic, mapping
   observations to actions; Assembly's Observerfile (sense, store, compute, act) is one way to write such a policy.
7. **Traits stay in Noopolis** (decided 2026-12-05, open question 1 below resolved). Noopolis turns traits into
   plain groups with counts before compiling; Simfile sees only groups, schedules and numbers and stays genre-neutral.
8. **Trips are goals, not scripts** (decided 2026-12-05). An actor needs to be somewhere by a time ("at work by
   09:00"); it decides when to leave from its own estimate of the travel time, the way people check a journey
   planner, and the trip can run late because of what happens on the way. An actor may prefer intermediate places
   ("through the park"), so a trip from A to B can carry required waypoints. The estimate comes from whatever the
   actor can sense or query (its own habit, a journey-planner service wired as an instrument), never from the
   simulation's truth. Known practice: *departure time choice* with arrival time windows in activity-based models
   (MATSim plans with activity end times), and journey planners.

## What exists today

- **Exists.** Amsterdam is 63 hand-written residents in 20 households across five districts
  (`simulation/catalog/amsterdam-residents.ts`), each with a role, a daytime place, a commute mode, one free-text
  trait and an optional shift. `amsterdam-society.ts` turns them into people and trips: out, lunch for every third
  adult, home, and an evening or afternoon outing picked by index, not by preference. Every resident gets a
  `picoclaw` runtime, so all 63 are potential LLM agents.
- **Exists.** People carry free-text `traits` (`model/src/project/schema.ts`), drawn from no shares. Places carry
  multi-need affordances with hours (`model/src/project/place-kinds.ts`); affordance kinds are an open registry.
- **Exists.** Procedural worlds place a generated population (`simulation/world/world-population-*.ts`, saved as
  `worldPopulation` version 1, ids `population-<type>-<n>`). It places people; it has no traits or routine rules.
- **Exists.** Behavior presets (`model/src/behavior/`) merge preset then project, field by field. The compiled
  Simfile must fit `MAX_WORLD_UTF8_BYTES` (1 MiB, `model/src/export/street-world-source.ts`).
- **Exists.** The street view draws bodies instanced (`worlds/shared/three/body-draws.ts`: one instanced geometry per
  body shape, 13 floats per instance) and dresses civilians by agent id.
- **Exists in Simfile.** Foot traffic interest management (`docs/FOOT_INTEREST.md`): walkers nobody can reach step
  coarse, with a bit-identical run. Seeded draws use one stream per generator. Dynamics events carry
  `provenance: "mechanical"`.
- **On Simfile's branch, not merged.** A `map` with named points and short-form way chains, inline or as a GeoJSON
  file that does not count toward the 1 MiB cap (PR #15, `reference/navigation.md`).
- **Planned in Simfile, not built.** Cohorts, generated courses, sampled schedules, derived ids `cohort:index` and lazy
  materialization (FOOT_INTEREST, "Next phase: populations described by rules").

## Ownership

| Concern | Declares | Runs | Notes |
|---|---|---|---|
| Categories, traits, shares, groups, routines, place choice, visitor streams, presets | Noopolis (`@noopolis/model`) | | Authoring only |
| Expanding cohorts into members, trait and schedule draws, routes, arrivals | Noopolis compiles cohort rules | Simfile, at run time, seeded | The file holds rules, never member lists, so it stays under 1 MiB |
| Crowd bodies' decisions | Noopolis (rules) | Simfile mechanical controller (planned) | Events tagged mechanical, never agent evidence |
| Players' minds | Noopolis writes AGENTS.md sections from their profile | Spawnfile and Daimon | Bodies stay in Simfile; the mind acts through tools |
| Players' memory | | Mneme, through Daimon | Hydrated from the causal ledger on promotion; Simfile never writes it |
| Players' rooms | Noopolis | Moltnet (transport only) | The crowd joins no rooms in v1 |
| Drawing the crowd | Skin (outfits) | Builder engines, instanced | Never read by the session |
| Census and visitor numbers | Noopolis bake scripts | Nobody at run time | Baked once, like the OSM map |

## Data shapes

All planned. Names follow the model's zod style. A project gains `population`, or references a registry preset
(`population: "population/amsterdam-centre"`, a new registry kind beside `behaviors/`) and overrides it field by
field, the way `behaviorSettings` overrides a behavior.

### Categories and traits

```ts
interface TraitCategory {
  id: string;                         // "hobby", "likes", "faith", "weather"
  label: string;
  pick: "one" | "some";               // one value whose shares add to 1, or each value on its own chance
  values: TraitValue[];
  given?: { category: string; shares: Record<string, Record<string, number>> };  // v1: one parent category
  addon?: string;                     // the add-on that contributed it, e.g. "weather"
}
interface TraitValue {
  id: string;                         // "ice-cream", "rain", "crowds"
  label: string;
  share: number;                      // "one": share of the group; "some": chance per member
  likes?: Record<string, number>;     // utility bonus for places offering these affordance kinds
  crowdAversion?: number;             // "hates crowds": penalty per unit of a place's busyness
}
```

E.g. `hobby` (some: football 0.12, choir 0.05, rowing 0.03), `likes` (some: ice cream 0.4 with
`likes: { "ice-cream": 1.5 }`, rain 0.08, crowds as a dislike 0.2 with `crowdAversion: 1`), `faith` (one:
practising 0.12, none 0.88, practising raises `worship`).

**Correlation, kept small.** Two ways only in v1. A subgroup overrides shares (bartenders are 0.8 night owls,
residents 0.2), and a category may be conditioned on one other category with `given` (faith given age band). Any
richer joint table is fitted offline by IPF in a preset's bake script and lands as groups and `given` tables; the
run never fits anything.

### Groups

```ts
interface PopulationGroup {
  id: string;                         // "residents", "workers", "bartenders"
  label: string;
  parent?: string;
  size: { count: number } | { share: number };  // count at a root, share of the parent below
  traits?: Record<string, Record<string, number>>; // category id -> value shares, replacing the parent's
  home?: Anchor;                      // drawn once per member
  work?: Anchor;                      // the employer: drawn once per member
  routine?: { preset?: string; activities?: ActivityChange[] };
  dress?: string;                     // a civic role id, so skins dress the group as they dress roles
  addons?: Record<string, unknown>;   // each installed add-on's section, e.g. weather preset shares
}
interface Anchor {
  affordance: string;                 // "home", "work", "school", "lodging"
  kinds?: string[];                   // building uses: "post-office", "city-hall", "bar"
  districts?: string[];               // "de-wallen" for red-light district work
  weightBy?: "capacity" | "even";
}
```

The tree is a partition: each member sits in exactly one leaf and inherits every ancestor. Jobs are the leaves under
`workers`; employers are their `work` anchors (city government is `kinds: ["city-hall"]`, the post office
`["post-office"]`, window work `districts: ["de-wallen"]` on window places, bartenders `["bar", "cafe"]`).
Cross-cutting facts such as churchgoing or hobbies are traits, not groups, so the tree never multiplies.

### Routines

```ts
interface Activity {
  id: string;                         // "work", "lunch", "groceries", "evening-bar", "mass", "school"
  need: string;                       // from placeNeeds
  at: "home" | "work" | PlaceChoice;
  start: Spread;                      // when it begins
  stay: Spread;                       // how long, in minutes
  chance?: number;                    // per day, default 1
  days?: Weekday[];                   // default every day
  when?: Record<string, string[]>;    // only members holding these trait values
}
type Spread = { mean: string; sd: number; min?: string; max?: string }  // "08:30", 20 minutes
            | { from: string; to: string };                             // uniform window
type ActivityChange = Activity | { id: string; remove: true } | (Partial<Activity> & { id: string });
```

A member's day is the chain of its leaf's activities after merging root to leaf by `id` (add, change fields,
remove), as behavior merges. Each kept activity draws its start and stay from the member's day stream, is sorted
by start, slides after the previous one if they overlap, and is dropped if the place is closed when it would begin.
The day ends at home. Bartenders move `work` to `16:00 ±30`; practising members gain Sunday `mass` via `when`.

### Place choice

```ts
interface PlaceChoice {
  affordance: string[];               // kinds that satisfy it: ["eating", "ice-cream"]
  maxMinutes?: number;                // reachable by the member's mode within this
  distance?: number;                  // utility lost per minute of travel, default 0.1
  candidates?: number;                // nearest open places considered, default 12
}
```

```text
U(place) = sum of the member's trait likes for the kinds the place offers
         - distance * travel minutes - crowdAversion * busyness(place)
P(place) = exp(U) / sum over open candidates
pick     = draw from SHA-256(seed : "place" : cohort : index : day : activity)
```

A destination choice (logit gravity) model. A place counts only if an affordance is open at arrival. Busyness in v1
is a static per-place figure, not live occupancy, so no member's choice depends on another's.

### Visitors

```ts
interface VisitorStream {
  id: string;                         // "tourists"
  group: string;                      // the group whose traits and routine visitors use
  perDay: number;                     // mean arrivals a day
  byHour: number[];                   // 24 relative arrival weights
  enter: string[];                    // gateway places: Centraal station, coach park, ferry
  stay: Spread;                       // time in town, in minutes
  lodging?: { share: number };        // stay overnight at a place offering "lodging"
  regulars?: { share: number; everyDays: Spread };
}
```

- Arrivals are a non-homogeneous Poisson process: the count for each hour is drawn from
  `SHA-256(seed : "arrive" : stream : day : hour)` with mean `perDay * (1 - regulars.share) * byHour[h] / sum`.
- One-time visitors get ids `tourists:<n>`, numbered in arrival order over the run. After they leave through a
  gateway their state is freed; only their ledger events remain, and a replay regenerates them from the seed.
- Regulars are a fixed pool, `tourists-regulars:<n>`, sized so the pool divided by the mean return interval gives
  `perDay * regulars.share`. Each regular's visiting days come from its own stream, so their traits, lodging and
  favourite places stay the same across visits.

### Ids, determinism and replay

- Every crowd member is `cohort:index`. A leaf group lowers to one cohort; a visitor stream to one cohort of
  one-timers and one of regulars.
- Each draw has its own stream: `SHA-256(seed : kind : cohort : index : key)` with kind `trait`, `anchor`,
  `day`, `place` or `mode`. Adding a category, a group or a stream changes no other draw.
- Growing a cohort from 2,000 to 3,000 keeps the first 2,000 members exactly as they were (prefix stability).
- Members exist from their first departure (lazy materialization); at home they cost nothing.
- Viewer and event payloads name members by derived id, so traces diff. Mechanical choices replay byte-identical;
  players replay from their recorded agentic stream, as today.

## Players and the crowd

| Level | Who | Mind | Cost |
|---|---|---|---|
| Asleep | Crowd member at home or not yet arrived | None | Nothing |
| Crowd | Crowd member moving or at a place | Simfile mechanical controller | Coarse or full foot detail by interest |
| Named | Explicit person with a story, no runtime | Mechanical, from their group | One explicit entry |
| Player | Explicit person with a runtime | LLM through Spawnfile and Daimon | Tokens, container, memory |

- Players stay explicit entries, as FOOT_INTEREST says. A player may name a `group`: it supplies their trait
  profile, written into AGENTS.md as a short "Who you are" section, and their default trips, but their body moves
  only by authored trips and their own `world_act` decisions. Simfile never waits for them.
- Mechanical intents are tagged mechanical and never count as agent evidence (WORLD_ONTOLOGY section 6): Paideia,
  probes and agent metrics read players only.
- **Promotion in the editor (v1).** Pick a crowd member in the inspector, choose Make player: Noopolis writes an
  explicit person with the drawn traits, home, work and routine as trips, records `promotedFrom: "residents:1432"`,
  and the cohort lists that index as excluded, so no duplicate body walks.
- **Promotion during a run (later).** The body keeps its id; Daimon hydrates Mneme from that body's causal ledger.
- Amsterdam's 63 residents become named people in their 20 households; the preset makes six of them players and
  fills the five districts with about 5,000 crowd members and a tourist stream.

## Data sources for presets

Baked once by scripts beside the map bake (`scripts/city-map-fetch.ts` and `-bake.ts` exist), committed as
preset data, never fetched at run time. Each baked file records source, year, licence and the scale factor
(a 5,000 crowd is a sample of the real centre, and the preset says one in how many).

- **Amsterdam centre.** CBS key figures for districts and neighbourhoods (Kerncijfers wijken en buurten) for the
  neighbourhoods inside the map: residents by age band, household types, households with children. Employment and
  jobs by sector from CBS and the city's research office (Onderzoek en Statistiek). IPF fits age band by household
  type by work status to those marginals per neighbourhood, then rounds to whole groups. Tourist volumes and the
  hourly arrival profile from CBS accommodation statistics and the city's visitor figures. Bars, groceries,
  ice cream and lodging come from OSM `amenity` and `shop` tags added to the map bake. Licences are checked at bake.
- **Roman.** No census exists. Shares come from published scholarly estimates (Roman life tables, household size,
  slaves and freedmen), each cited in the preset file, and are hand-tuned rather than fitted. Groups: citizens,
  freedmen, slaves, soldiers, priests; workers include bakers, fullers, bath attendants, scribes. Visitors are
  traders through Ostia and festival crowds on feast days. Routines follow the Roman day: morning salutatio,
  business to midday, baths in the afternoon, dinner at dusk; modes from `historical-rome`.

## Mode choice

A planner-using member takes the journey whose door-to-door time, divided by the weight of its first ridden mode,
is least. Every member of a cohort shares its few home and work places and its weights, so one weight set sends a
whole cohort down one mode. The real-city presets therefore keep two taste classes (a *latent class* mode choice
model) in their `planning` category: most planner users weigh a tram as a metro and a bus a tenth less, while a
quarter keep to trams and buses (`surface-planner`: no stairs, a view, step-free boarding), weighing a metro or
rail ride no better than a walk. The planner also adds
a perception error of up to three minutes per answer (`errorMinutes`), so near ties split between modes as in a
random utility model.

## Weather as one category

When the weather add-on is installed it contributes a `weather` category whose values are its presets
(`fair-weather-cyclist`, `all-weather-cyclist`, `tram-regular`, `walker`, `sun-seeker`, `roman-citizen`) with
their `WeatherTraits`. Its `WeatherPopulationRule` becomes ordinary group shares, so one mechanism assigns it,
seeded the same way. "Likes rain" lives there, and its likes feed place choice (terraces in sun). Mode choice stays
the weather add-on's logit, reading the member's drawn weather value. Uninstalling removes the category and the
section.

## Rendering and performance

- **Simulation.** Rules, not lists: the Amsterdam population section should compile to tens of kilobytes, with the
  map in its own file off the cap. Asleep members cost nothing; moving members step coarse unless someone is near
  (interest management). Place choice scans a fixed candidate count, so a decision costs the same at any city size.
- **Frames.** A live frame carries only materialized bodies. At a 5,000 crowd, expect 1,000 to 2,000 moving at the
  morning and evening peaks.
- **Drawing.** The existing instanced body draw holds thousands of instances per shape. Planned: a cheaper body
  shape beyond a distance, outfits by member id as today, and culling to the camera in the view only. The camera
  never reaches Simfile, so watching never changes the run.

## Settings UI

```text
Group: Bartenders            (Residents > Workers > Bartenders)   412 people
  Overview | Routine | Traits | Weather
  Routine: Evening shift [change]       work 16:00 to 01:00, drinks after on Fridays   > Details
  Work: bars and cafes in the five districts                                           > Details
  Traits: hobby Amsterdam mix, likes Amsterdam mix, night owl 80% (overrides Workers)  [reset]
  Weather: 60/30/10 by preset (from Residents)

Crowd member: residents:1432 (Bartenders)                         read only
  Home Bloemstraat, works at Cafe 't Mandje, likes ice cream, hates crowds
  Today: home > work 16:12 > home 01:20                  [Make player]

World: Population   Preset: Amsterdam centre (CBS 2024, 1 in 10)   5,000 residents, 3,000 tourists a day
  Groups (tree with counts)   Categories (shares)   Visitors (arrivals by hour)   Players: 6
```


## Build order

Each slice lands with tests beside the code. Slice 1 is Simfile's, after the map syntax (PR #15) merges.

1. **Simfile cohorts.** Count, seed stream, anchors as weighted point lists, activity templates with spreads,
   generated courses on the navigation graph, derived ids, lazy materialization. Tests: same seed same day; prefix
   stability; adaptive and full foot detail give identical traces with a 5,000 cohort. *Done when* a 5,000-member
   Simfile under 64 KB runs identically in the browser and the CLI.
2. **Model and compile.** `population` schema, registry kind, merge, lowering of groups and categories to cohorts.
   Tests: share and tree validation; golden compile; adding a category leaves other draws unchanged. *Done when*
   Amsterdam opens with its 63 named residents plus 2,000 crowd members, under the cap.
3. **Routines and place choice.** Chains, merges, `when`, the choice logit. Tests: nobody arrives at a closed place;
   visits fall off with distance; ice cream lovers choose ice cream more; bartenders leave after 16:00. *Done when* a
   replay shows bars filling at night and groceries busiest after work.
4. **Visitors.** Arrival process, one-timers, regulars. Tests: hourly counts match the profile within sampling
   noise; memory flat across a seven-day run; a regular returns with the same id and traits. *Done when* the Dam
   fills with tourists by midday and empties at night.
5. **Players and promotion.** Group-backed players, editor promotion, exclusion, evidence filter. Tests: a promoted
   member never walks twice; its traits reach AGENTS.md; mechanical events never count in agent metrics. *Done when*
   an author promotes a bartender and runs them as a player in the same afternoon.
6. **Presets from data.** Amsterdam bake (CBS, visitors, OSM amenities) and the Roman preset. Tests: the bake is
   reproducible to the byte; fitted marginals within 1 percent; no run-time code path fetches. *Done when* both
   presets open from the Library.
7. **Settings UI and weather.** Group, member and world sections; the weather category. Headless browser tests for
   preset change, override, reset and Make player. *Done when* an author sets up Amsterdam and overrides one group in
   under a minute.
8. **Scale.** Far body shape, view culling, an opt-in scale test. *Done when* 5,000 inhabitants keep the session's
   real-time speed and a steady frame rate in headless Chrome, measured by the existing loading measure.

## Open questions

1. **Resolved (decision 7): traits stay in Noopolis.** Was: where do trait draws run? Simfile is genre-neutral and holds numbers. Either Simfile cohorts gain categorical
   attributes (codes, labels kept in Noopolis) and a documented pure `member(cohort, index)` the inspector can call,
   or Noopolis splits groups into sub-cohorts per routine-changing trait and Simfile never sees traits. The second
   multiplies cohorts; the first widens Simfile's schema.
2. **Households in v1?** CBS speaks in household types, and children walk with parents. v1 draws homes per member;
   real households need linked members (shared home, school runs as companion moves).
3. **Live busyness.** "Hates crowds" against live occupancy makes choices depend on order; v1 uses static figures.
   Is that enough?
4. **Can the crowd talk?** When a player speaks to a crowd member, does it answer (a cheap voiced level, as the
   ontology's LLM-voiced tier), and does that answer count as evidence?
5. **Population as a registry kind,** or a section of behavior presets?
