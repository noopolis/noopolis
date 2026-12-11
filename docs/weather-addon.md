# Weather add-on

Design, not built. Anything marked **exists** is in the code today; everything else is planned. The climate model
itself is in [weather.md](weather.md).

The add-on turns weather from scenery into something people live with: they feel it, some of them measure or
forecast it, news about it travels and arrives late or wrong, and they change what they wear and how they travel.

## Approved decisions

1. **Truth vs observation.** Simfile holds the true weather as it unfolds, drawn by the KNMI-calibrated
   generator. Agents never read truth; they read senses and instruments. Known practice: an *observing system
   simulation experiment* (OSSE) in meteorology, a "nature run" plus synthetic observations made from it, used to
   test observing networks before building them; for the agents it is *partial observability* (POMDP).
2. **Bodily senses.** Every body feels its current local conditions without instruments: cold or warm, wet or dry,
   wind, cloud, light. Indoors a body sees out of a window (sight only) or senses nothing. Qualitative, coarse,
   present only.
3. **Instruments are world services.** Stations, forecast services and almanacs are installed per world, each with
   its own accuracy, latency and forecast horizon, and skill that decays with lead time. A world may have none.
   Agents reach them as tools, typically MCP.
4. **Wiring decides who knows.** A newsroom wires straight to a station and publishes a column; residents follow
   the news, not the station. Information can be late or wrong. Known practice: *information diffusion*, and this
   exact shape is the *two-step flow of communication* (Katz and Lazarsfeld, 1955): media to opinion leaders to
   the public.
5. **Reactions.** Installing the add-on gives each inhabitant a short weather section: likes and dislikes,
   clothing, travel mode (bike when dry, tram when it rains); the city reacts too (terraces, tram ridership, the
   newsroom's forecast column). Known practice: *mode choice models*, discrete choice (multinomial logit,
   McFadden) from transport planning.
6. **Simple settings.** An installed add-on contributes one section to an entity's page, only while installed
   (components, as in an entity component system). The section opens on a preset ("fair-weather cyclist") with
   details one click away (*progressive disclosure*). Population rules supply defaults; authors override a few.
7. **Skins are looks only.** Rain, fog and sky drawing belong to skins; reactions and instruments are behavior.

## What exists today

- **Exists.** The generator (`packages/model/src/project/weather-generator.ts`) compiles regimes, fronts, shower
  cells, drizzle, temperature, humidity, wind and fog into Simfile variables and generators. The truth lives in
  `global` variables (`temperature`, `weather_rain`, `weather_cloud`, `weather_wind`, `weather_fog` and others),
  including the front and cell state that `weather-field.ts` turns into rain at any point.
- **Exists.** `liveWeather` picks a climate, scripted or weighted forecast (`weather-package.ts`);
  `liveSession.weather: false` turns weather off.
- **Exists, and conflicts with decision 1.** Exports with weather include a stdio MCP server
  (`preview/weather.mcp.cjs`, tool `weather_current`) that returns six truth levels (sun, cloud, rain, wet, wind,
  direction) at the world centre. This design replaces it with a station instrument.
- **Exists.** The street engines draw rain, cloud, fog and ground wetness from the live frame
  (`worlds/shared/layout/city-weather-*.ts`).
- **Exists.** Trips carry a fixed mode, filtered by `behaviorSettings.travelModes` (`live-routines.ts`). The
  `amsterdam-cycle` preset declares `modeShare`, but nothing in the session reads it yet. People carry free-text
  `traits`. There are no population rules for traits, only population placement.
- **Exists in Simfile.** `actors.<participant>` (or a shared `access` set) lists an entity, its senses and affordances. A world surface
  declares senses that project numeric channels (`simfile.numeric-observation.v1`: components, frame, unit).
  The world server exposes `world_status`, `world_capabilities`, `world_observe`, `world_affordances`,
  `world_act` and `world_ledger` over JSON and over MCP at `/mcp`, bearer-authenticated per principal. Each
  stochastic generator draws from its own stream, `SHA-256(seed:generator:tick:draw)`.
- **Exists in Simfile, and already enforces decision 1.** `world_observe` refuses any sense that is not in the
  holder's grant (`src/world/observe.ts`), so an agent sees only what it was wired to. The only truth leak today is
  Noopolis's own `weather_current` shortcut above.

## Ownership

| Concern | Declares | Runs | Reaches agents through |
|---|---|---|---|
| True weather as it unfolds | Noopolis (climate preset) | Simfile generators | Nobody reads it directly |
| Bodily senses | Noopolis (sense set, bands) | Simfile world-surface senses, granted per body | `world_observe` (LLM); the mechanical controller reads its own grant |
| Instruments and their readings | Noopolis (instrument entries) | Simfile: readings are generators with their own noise streams, served as senses | World server MCP, attached as a Spawnfile MCP connection |
| Wiring | Noopolis | Simfile grants plus Spawnfile tool grants and Moltnet room membership | Whatever was wired, nothing else |
| Published columns | The newsroom agent writes them | Moltnet carries them as room messages (transport only) | Rooms, follows, boards, as in the Times Square newsroom example |
| Mechanical reactions | Noopolis (traits, presets, rules) | Simfile mechanical controller, seeded | Bodies with no LLM mind |
| LLM reactions | Noopolis writes a weather section into AGENTS.md | Spawnfile and Daimon | Tools only; the mind decides |
| Memory of past weather | | Mneme, through Daimon | Never written by Simfile |
| Rain, fog, sky drawing | Skin | Builder engines | Not agents |

## Data shapes

All planned. Names follow the model's zod style; the compiled form is Simfile YAML plus Spawnfile wiring.

### The add-on on a project and a person

```ts
// project.addons.weather: present only while installed
interface WeatherAddon {
  climate: Forecast;                 // today's liveWeather moves here unchanged
  instruments: WeatherInstrument[];  // may be empty: a world with no instruments
  wiring: WeatherWire[];
  population: WeatherPopulationRule[];
  city?: { terraces?: boolean; tramRidership?: boolean };
}
// person.addons.weather: sparse; only what differs from the population default
interface PersonWeather {
  preset?: string;                   // "fair-weather-cyclist"
  overrides?: Partial<WeatherTraits>;
  reads?: string[];                  // extra wires for this person, e.g. "radar"
}
```

### Bodily senses

Two senses, granted by default to every embodied participant. Simfile senses are numeric, so qualitative bands are
ordinal integers with a `frame` naming the scale; tool adapters and AGENTS.md render them as words.

| Sense | Channel components (band values) | When |
|---|---|---|
| `sense:body-weather` | `warmth` -2..2 (freezing, cold, mild, warm, hot), `wet` 0..3 (dry, damp, drizzle, pouring), `wind` 0..3 (calm, breeze, windy, gale), `cloud` 0..2 (clear, broken, overcast), `light` 0..2 (dark, dim, bright), `fog` 0..1 | Body outdoors |
| `sense:window` | `wet` 0..2 (dry, wet streets, rain falling), `wind` 0..2 (still, swaying, tossing), `cloud`, `light`, `fog` | Body indoors in a place with windows |

Windowless rooms project no channel. Warmth is felt temperature (air temperature with wind chill), banded with fixed
thresholds and a small hysteresis so a body does not flicker between bands. Local means at the body's position:
the sense evaluates the same front and cell field as `weather-field.ts`, so one side of town can be wet while the
other is dry. Senses carry no forecast and no numbers finer than the band.

### Instruments

```ts
interface WeatherInstrument {
  id: string;                        // "schiphol-station", "tower-of-the-winds"
  kind: "station" | "forecast" | "nowcast" | "almanac";
  name: string;
  placeId?: string;                  // where it stands; a station measures truth there
  measures: Measure[];               // temperature, rain, wind, direction, cloud, humidity, fog, time
  resolution: Partial<Record<Measure, number>>;  // rounding: 1 C, 0.1 mm, 8 wind sectors
  error: {
    bias?: Partial<Record<Measure, number>>;
    sd: Partial<Record<Measure, number>>;        // error at lead 0
    growthPerDay?: Partial<Record<Measure, number>>;
    dropout?: number;                // chance a reading is missing
  };
  latencyMinutes: number;            // a reading shows truth this old
  refreshMinutes: number;            // a new reading this often
  horizonHours: number;              // 0 = present only
  skillHalfLifeHours?: number;       // how fast the forecast falls back to climate
  leads?: number[];                  // forecast lead times in hours, each one channel
  hours?: [number, number];          // staffed or readable only then (sundials need sun too)
}
```

**Error model.** This is the data assimilation *observation operator* plus *observation error*. For lead `L`:

```text
skill(L)   = 0.5 ^ (L / skillHalfLife)           (1 at lead 0; a station has L = 0)
expected   = skill(L) * truth(t - latency + L) + (1 - skill(L)) * climate(t + L)
reading    = round(expected + bias + noise(sd + growthPerDay * L / 24), resolution)
```

An almanac is the limit `skill = 0`: climatology for any date, horizon a whole year. A station is lead 0 with
latency. Beyond `horizonHours` there is no reading. Rain also gets a chance channel (the share of noise draws that
come out wet), so a column can say "70 percent chance of showers".

**Exposure.** Each instrument compiles to one world-surface sense, `sense:instrument/<id>`, with one channel per
measure and lead (`frame: "lead:24h"`). Reading it is `world_observe` on that sense through the world server's MCP
endpoint. A thin Noopolis adapter (planned) may rename that to friendly tools (`station_read`,
`forecast_read`) with the same answers.

### Wiring

```ts
interface WeatherWire {
  from: string;                                     // instrument id or outlet id ("parool-column")
  to: { people?: string[]; teams?: string[]; everyone?: boolean };
  via: "mcp" | "room" | "board";
  room?: string;                                    // Moltnet room for via: "room"
  placeId?: string;                                 // the board's place for via: "board"
}
```

- `mcp` compiles to a Simfile grant of the instrument sense to each participant and a Spawnfile MCP connection to
  the world server in their tools. Nobody else gets the grant, so the world server refuses them.
- `room` means the source is an outlet, an agent who publishes: its column travels as Moltnet messages. Readers get
  room membership or a follow, exactly the routes in the Times Square newsroom example.
- `board` is a place that holds the last column; bodies standing there sense it (the bus-stop board route).

Lateness and error come for free: the column is as old as the reading the writer used plus the time to write and
deliver it, and as wrong as the writer's reading and judgement.

### Inhabitant weather traits and presets

```ts
interface WeatherTraits {
  likes: ("sun" | "rain" | "snow" | "wind" | "fog" | "cold" | "heat")[];
  dislikes: WeatherTraits["likes"];
  comfortC: [number, number];        // felt temperature range they call pleasant
  rainTolerance: 0 | 1 | 2 | 3;      // highest wet band they still cycle or walk in
  dryMode: string;                   // a travel mode: "bicycle"
  wetMode: string;                   // "tram"
  coldMode?: string;                 // below comfortC[0] minus 5
  clothing: { coatBelowC: number; umbrellaFrom: 1 | 2 | 3 };
  checksForecast: "never" | "morning" | "before-trips";
}
```

| Preset | Gist |
|---|---|
| `fair-weather-cyclist` | Bikes when dry, tram from drizzle up, checks the morning column |
| `all-weather-cyclist` | Bikes unless pouring and windy; rain gear |
| `tram-regular` | Tram whatever the weather |
| `walker` | Walks; umbrella from drizzle, tram when pouring |
| `sun-seeker` | Likes heat, takes a terrace whenever warm and dry |
| `roman-citizen` | Walks; stays in when pouring; litter or cart if rich (era modes only) |

```ts
interface WeatherPopulationRule {
  match: { teams?: string[]; roles?: string[]; civicRoles?: string[]; traits?: string[] };
  presets: Record<string, number>;   // shares adding to 1
}
```

A person's preset comes from the first matching rule, chosen by `hash(seed, personId)` against the shares, so it is
stable when people are added or removed. Only overrides are stored on the person.

## How bodies decide

**Mechanical bodies (no LLM).** The Simfile mechanical controller decides at each departure from what that body
knows: its bodily sense now and its belief, an `agent:` variable holding the last forecast it read through its
wires (updated when `checksForecast` says it looks). Mode choice is a multinomial logit:

```text
U(mode) = base(mode) + traits terms (rain band beyond tolerance, felt cold, wind against bike, belief of rain)
P(mode) = exp(U(mode)) / sum over permitted modes
pick    = draw from SHA-256(seed : "mode" : bodyId : tripIndex : day)
```

Bases are fitted so a year in the preset climate reproduces the behavior preset's `modeShare`. Clothing and
terrace choices are deterministic thresholds on the same inputs. Every pick is a seeded, replayable mechanical
event.

**LLM agents** get only tools: their bodily sense via `world_observe`, the instruments they are wired to, and the
rooms they are in. Their AGENTS.md gains a short "Weather" section written from their traits ("You like sun and
hate getting wet. You cycle when it is dry and take the tram when it rains."). They decide for themselves, on their
own clock; Simfile never waits for them, and a silent agent keeps its current plan. Choosing a mode is a
`world_act` once the live binding lands in Simfile.

## Determinism and replay

- Truth never depends on instruments: each instrument's noise is its own generator id, so its own stream. Adding,
  removing or retuning an instrument changes no truth value and no other instrument.
- A published reading (each `refreshMinutes`) is a ledger event whose cause names the instrument, the truth tick it
  sampled and the draw index. Reads stay unrecorded, per Simfile's ambient rule.
- A column message carries the event id of the reading it used in its metadata, so the chain station, column,
  resident, trip is traceable in replay.
- Mechanical choices replay byte-identical; LLM choices replay from the recorded agentic stream, as today.
- **No forecast peeks at the future.** Once agents can change the atmosphere (pollution, heat, fires) the future
  does not exist until they act, so nobody can precompute it. A forecast service runs its own copy of the weather
  model forward from its own past readings, many times with its own seeds (ensemble forecasting after data
  assimilation, an "imperfect model" setup in OSSE terms), and reports probabilities (7 of 10 runs rain: 70%).
  Skill is not configured: it emerges from instrument density and model quality, so a crude era forecasts a day
  and a modern network a week. Forecasts use only past readings and their own seeds, so replays repeat them, and
  a probe can score each forecast against what later happened (forecast verification).

## Settings UI

One section per installed add-on on each entity page. Removing the add-on removes the section.

```text
Person: Anouk de Vries
  Overview | Routine | Tools | Weather
  Weather: Fair-weather cyclist [change]
    Bikes when dry, tram when it rains. Reads the morning column.
    > Details   (collapsed: comfort 12 to 24 C, rain tolerance, dry and wet modes, clothing, wires)
    From population rule "Jordaan residents"   [reset to default]

World: Weather   Climate: Amsterdam (KNMI 1991 to 2020), from mid-April
    Instruments: Schiphol station, weather service (14 days), rain radar   [+ add]
    Wiring: instrument -> outlet -> rooms -> people   Population: 50/25/15/10 by preset
```

## Amsterdam preset

- **Climate:** `amsterdam` (exists).
- **Instruments:** Schiphol station (temperature sd 0.2 C, wind 0.5 m/s, rain 0.1 mm, latency and refresh 10 min);
  weather service (hourly to 48 h, daily to 14 days, skill half-life 3 days); rain radar nowcast (2 h horizon,
  5 min refresh, rain only, local to the reader's place).
- **Wiring:** the newsroom reads station and service by MCP and posts a forecast column at 07:00 in `#city-news`;
  residents follow the room; tram stops are boards; residents with the `checks-radar` trait get the radar.
- **Population:** 50 fair-weather cyclist, 25 all-weather cyclist, 15 tram regular, 10 walker; bases fitted to
  `amsterdam-cycle`'s `modeShare`.
- **City:** cafe terraces open when warm and dry; tram ridership rises with rain; the newsroom's column.

## Roman preset

- **Climate:** `temperate` until a Mediterranean preset is calibrated (planned).
- **Instruments:** a horologium in the Tower of the Winds style (Athens, 1st century BC): wind vane over eight wind
  faces (direction in 8 sectors, present only), sundials (time, only in sun), a water clock (time, always).
  Plus a parapegma, the ancient star-and-weather calendar: an almanac, climatology only.
- **Wiring:** no newsroom. The forum board (acta diurna) and word of mouth in rooms carry news.
- **Population:** `roman-citizen` for everyone; travel modes from `historical-rome` (walk, horse, cart, boat).
- **City:** markets thin out in heavy rain; the baths fill on cold days.

## Build order

Each slice lands as its own PR with its tests beside the code.

1. **Truth in Simfile, reachable only through grants.** `weather_current` is retired or becomes a
   perfect-station instrument, so no agent tool returns truth; agents reach weather only through granted senses.
   Tests: an agent without a weather grant is refused; same seed gives identical truth with and without
   instruments; no forecast code path reads a truth value later than the current tick.
   *Done when* no agent tool returns truth and the climate test (`climate-weather.test.ts`) still passes.
2. **Bodily senses.** `sense:body-weather` and `sense:window`, granted to every body, local via the field. Tests:
   band thresholds and hysteresis; indoors with and without windows; two bodies under and outside a shower cell
   sense different `wet`. *Done when* a recorded run shows a body's bands changing as a front passes.
3. **Instruments and wiring.** Instrument schema, error model, per-instrument senses on the world server MCP,
   wiring compiled to grants, Spawnfile connections and rooms. Tests: error statistics over a year match `sd` and
   skill decay; an unwired agent is refused; a reading event names its cause; the newsroom's column cites a reading
   event id. *Done when* the press-shift newsroom (now a test design, `press-shift-test-support.ts`) posts a forecast column from a station it reaches only by MCP,
   and a resident learns it only from the room.
4. **Reactions and mode choice.** Traits, presets, population rules, the logit with seeded picks, clothing,
   terraces, tram ridership, the AGENTS.md weather section. Tests: fixed seed gives fixed picks; a year of
   Amsterdam matches `modeShare` within sampling noise; wet days raise tram share; a fair-weather cyclist who read a
   wrong forecast cycles into rain. *Done when* Amsterdam's tram ridership visibly follows the weather in a replay.
5. **Settings UI.** The add-on installs and removes; a Weather section on person and world pages with presets,
   details on click, override badges. Tests: headless browser tests for install, preset change, override and
   reset; the section is absent when uninstalled. *Done when* an author sets up the Amsterdam preset and overrides
   one person in under a minute.

## Open questions

1. **Resolved: no future truth.** Forecasts run the model forward from past readings (see Determinism and
   replay); Simfile needs no lookahead.
2. **Resolved: truth is already hidden.** Simfile grants gate every sense; only Noopolis's shortcut tool leaked.
3. **Do senses read YAML variables?** World-surface senses project from the dynamics provider; the weather lives in
   YAML generators. Either the provider reads them, or the weather moves into a dynamics module.
4. Does the mechanical controller support choosing among compiled route alternatives at departure, or must Noopolis
   compile one route per mode and gate them by rule?
5. On uninstall, is the person's weather data dropped (true component removal) or kept dormant?
6. Should word of mouth between mechanical bodies spread beliefs (a contagion rule), or only LLM agents talk?
