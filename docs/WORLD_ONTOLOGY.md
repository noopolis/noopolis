# Noopolis World & Polity Ontology Spec

This spec defines the four-layer cybernetic architecture for composing, compiling, rendering, and simulating societies across any geography, historical era, or multi-plane cosmology, from Neolithic sanctuaries like Gobekli Tepe and river kingdoms like Babylon and Egypt to Amsterdam, Tokyo, Berlin, and multi-realm worlds (Earth, Heaven, Hell, or Inner Mind planes).

## 1. Core Design Principle

A world separates **abstract social, institutional, and topological intent** from **geometric and visual realization**, while ensuring that the compiled 3D geometry feeds directly back into simulation physics (commutes, crowding, collisions, encounters, trade, and microclimate).

```
WORLD (Clock, Tick, History Ledger [stele], Global Events)
 ├── REALMS (1..N decoupled spatial topologies: e.g. Earth, Heaven, Hell, Inner Mind)
 │    ├── Urban / Era Typology (Morphology + Terrain + Ecology + Allowed Mobility + Art Set)
 │    └── Place & Corridor Graph (Districts -> Addresses/Places + Corridors/Borders)
 ├── POLITIES (0..N states/wards/countries sharing or dividing realms)
 │    ├── Rulebook (Laws & Votes) <---enforces--- ARE (Police, Courts, Jails, Borders)
 │    ├── Currency (0..N)         <---requires--- Economic (Banks, Payroll, Markets, Resources)
 │    └── AIE (Ideological: Schools, Press/Media, Sanctuaries/Culture, Households)
 └── ACTORS (Physically grounded via Address bindings inside a Realm)
      ├── Organizations (Teams, Rooms, Repos, Services -> occupies Place)
      ├── Households (Family, Ties -> occupies Place)
      └── Agent Body (Position, Needs, Wallet -> occupies Place, citizen of Polity)
           └── Mind (Swappable Cognitive LOD: Mechanical OS | LLM-Voiced | Agentic LLM | Nested Mind)
                └── Mind Channels (Cross-realm observation, dreams, thoughts, nudges)
```

## 2. Layer 1: Realms, Ecology & Timeless Place Graph

A **World** hosts **1..N Realms**. Each Realm is an independent spatial topology with its own Terrain/Ecology, Urban/Era Typology, and Place & Corridor Graph. Bodies cannot walk between disconnected Realms unless a portal corridor links them, whereas Minds can communicate across Realms via **Mind Channels**.

### Core Primitives

```ts
export type CorridorKind =
  | "footpath"
  | "alley"
  | "street"
  | "avenue"
  | "canal"
  | "river"
  | "caravan_track"
  | "rail"
  | "border_crossing"
  | "portal";

export type PlaceRole =
  | "dwelling"
  | "workplace"
  | "market"
  | "sanctuary"
  | "assembly"
  | "granary_or_bank"
  | "enforcement"
  | "court"
  | "detention"
  | "school"
  | "media"
  | "clinic"
  | "leisure"
  | "transit_hub";

export type ApparatusKind = "economic" | "governance" | "are" | "aie" | "civic";

export interface Realm {
  id: string;
  name: string;
  kind: "physical" | "metaphysical" | "mental" | "digital";
  typologyId: string;
  ecology?: {
    climate: "temperate" | "arid" | "riverine" | "alpine" | "ethereal";
    weatherEnabled: boolean;
  };
  places: PlaceNode[];
  corridors: CorridorEdge[];
}

export interface PlaceNode {
  id: string;
  realmId: string;
  name: string;
  address?: string;
  districtId: string;
  polityId?: string;
  role: PlaceRole;
  apparatus?: ApparatusKind;
  capacity: number;
  occupantIds?: string[]; // Org, Household, or Institution ids bound to this address
}

export interface CorridorEdge {
  id: string;
  realmId: string;
  from: string;
  to: string;
  kind: CorridorKind;
  polityBoundary?: boolean;
  allowedModes?: readonly string[];
}
```

### Physical Grounding Rule

Anything that occupies physical space (**Government Assembly**, **Bank**, **Police Station**, **Court**, **Jail**, **School**, **Press**, **Organization**, **Household**, **Agent Body**) binds to a real **Address (`PlaceNode`)** inside a Realm. Abstract objects (**Currencies**, **Rulebooks**, **Mind Channels**) do not require an address.

## 3. Layer 2: Urban & Era Typologies (Geometry + Style Together)

Skins are upgraded from **paint-only costumes** into full **Urban & Era Typologies**. A typology declares BOTH physical morphology (which genuinely alters simulation distances, density, mobility, and encounters) AND visual art direction.

```ts
export interface UrbanTypology {
  id: string;
  name: string;
  era: "neolithic" | "ancient" | "early_modern" | "modern" | "speculative";
  terrain: "limestone_hills" | "river_floodplain" | "canal_belt" | "dense_grid" | "perimeter_blocks" | "astral";
  morphology: {
    blockGrain: "clustered_huts" | "courtyard_compounds" | "attached_rows" | "fine_roji" | "perimeter_block" | "detached_plots";
    lotGapMeters: number;       // 0 for Amsterdam rows / Berlin Blockrand; >0 for detached plots
    streetWidthMeters: number;  // real carriageway width
    alleyWidthMeters: number;   // steegjes, roji, or footpaths
    sidewalkWidthMeters: number;
    canalWidthMeters?: number;
    maxFloors: number;
  };
  mobility: {
    allowedModes: readonly ("walk" | "boat" | "barge" | "cart" | "bicycle" | "tram" | "bus" | "train" | "car")[];
    bikePriority?: boolean;
  };
  artSet: string;
}
```

### Comparative Typology Matrix

| Typology | Terrain | Block Grain | Lot Gap | Street / Alley Width | Mobility | Signature Elements |
|---|---|---|---|---|---|---|
| **Gobekli Tepe** | Limestone hills | Clustered huts + hilltop enclosures | Organic | 1.8m footpaths | Walk only | Circular T-pillar sanctuaries, stone walls, valley huts |
| **Babylon / Egypt** | River floodplain | Courtyard compounds | 0 to 1m | 3m lanes, 14m river | Walk, barge, cart | Ziggurats/temples, reed boats, grain ledgers |
| **Amsterdam** | Canal belt | Zero-gap attached rows | 0m | 3.2m clinker, 1.8m *steegjes* | Walk, bike, tram, boat | *Grachtenpanden* gables, arched brick bridges, houseboats |
| **Tokyo** | Dense urban grid | Fine *roji* + mid-rise avenues | 0.4m | 6m avenues, 2.2m *roji* | Walk, bike, train, bus, car | Concrete balconies, *kanban* signs, *tenji* strips, *sakura* |
| **Berlin** | Perimeter blocks | Closed *Blockrand* + *Hinterhof* | 0m | 7.5m boulevards, wide granite walks | Walk, bike, tram, bus, car | Pastel *Altbau* cornices, mansard roofs, BVG yellow stops |

## 4. The Four-Step Spatial Compiler Pipeline

Compiling a declarative Place Graph + Typology into a runnable 3D city and `simfile` world follows four deterministic steps:

1. **Sizing:** Each embodied entity's `(role, capacity)` plus the Realm's `UrbanTypology` computes its real 3D footprint (`width x depth x floors`). Four residents become a narrow 3-story Amsterdam row house, a Berlin perimeter wing, or a circular Gobekli Tepe hut.
2. **Plotting:** The layout compiler assigns every `PlaceNode` (address) to a parcel inside its `District` according to `morphology` rules (zero-gap canal rows along canals, perimeter *Blockrand* walls around *Hinterhof* courtyards, civic seats on central squares), generating exact 3D doorway coordinates.
3. **Corridor & NavGraph Generation:** Corridors connect every doorway into sidewalks, alleys, crossings, road lanes, bike racks, canals, and rail tracks, measuring exact physical path lengths in meters from Address A to Address B.
4. **Live Physics & Travel Time (`simfile`):** Base travel time is `distance / modeSpeedLimit`, and `simfile` simulates live dynamic delays on top (congestion, signals, bike-rack clearance, transit dwell, and weather).

Because this compilation is purely declarative and deterministic, one enabled capability is **generative urban design**: generating candidate street/zoning/transit layouts for the same society, running parallel headless `simfile` evaluations, scoring commutes, congestion, encounters, and mood, and optimizing plans automatically (for example through `paideia`).

## 5. Layer 3: Multi-Polity, Resources & Dependency-Wired Systems (VSM + AIE/ARE)

A World hosts **0, 1, or N Polities** (countries, city-states, wards, tribes). Systems are installable modules declaring `provides` and `requires` so they auto-wire cleanly:

- **Polity (Policy / System 5):** Owns citizenship (`agent.polityId`), territory (`district.polityId`), **Currencies** (0..N), and a **Rulebook** (enacted laws & votes). Two polities can share one Realm separated by `border_crossing` corridors.
- **Resources & Goods:** Physical or digital goods (food, grain, energy, code, services) produced by workplaces, stored in granaries/warehouses/repos, and exchanged in markets.
- **Economic Layer:**
  - `currency` (`provides: ["currency"]`): Unit of account (grain, shekels, guilders, credits).
  - `banking` (`requires: ["currency"]`, `provides: ["accounts", "payroll", "exchange"]`): Auto-wires to its polity's currency (or prompts when multiple currencies exist), enabling org payroll, agent wallets, and cross-polity exchange.
- **ARE, Repressive State Apparatus (`requires: ["rulebook"]`):** Police/Watch, Courts/Tribunals, Jails/Detention, Border Control, Fire/Emergency.
- **AIE, Ideological State Apparatus:** Schools, Press/Media, Sanctuaries/Culture, Guilds/Unions, Households.
- **Events & History (`stele`):** Exogenous shocks (storms, elections, treaties, strikes) and the causal event ledger recording what happened.

## 6. Layer 4: Holonic Agents, Swappable Minds & Cross-Realm Mind Channels

Every resident body runs on the same physical/needs contract (`Energy`, `Hunger`, `Social`, `Mood`, `Budget`) and binds to a swappable Mind:

1. **Mechanical Behavioral OS (0 tokens):** Utility AI driven by personality/mood ranges, needs, weather, and social proximity.
2. **LLM-Voiced:** Mechanical body paired with an LLM generating inner thoughts, speech, and social reactions.
3. **Agentic LLM:** LLM actively decides goals, initiates need-to-provider social exchanges, calls tools/repos, and votes on laws.
4. **Nested / Holonic Mind:** A composite multi-agent mind (such as a 5-archetype Jungian mind in its own `mental` Realm) deliberating internally inside one resident's body.
5. **Cross-Realm Mind Channels (`MindChannel`):** Decoupled Realms connect cognitively without physical travel:
   ```ts
   export interface MindChannel {
     id: string;
     fromRealmId: string;
     toRealmId: string;
     sourceIds: string[];   // e.g. celestial entities, daemons, or inner archetypes
     targetIds: string[];   // e.g. mortal residents on Earth
     mode: "observe" | "inject_thought" | "dream" | "nudge_mood";
     intensity: number;     // 0..1 influence weight
   }
   ```
   This enables cosmological setups (Heaven / Earth / Hell) and psychological setups (Jungian council inside one resident) using the exact same primitive.

## 7. Phased Refactor Plan

1. **Phase 1, Core Ontology & Typology Model (`@noopolis/model`):** Add `Realm`, `PlaceNode`, `CorridorEdge`, `UrbanTypology`, `Polity`, `CurrencyDef`, `ApparatusKind`, `MindChannel`, and `resolveSystemDependencies` as backwards-compatible first-class types in `packages/model/src/ontology/`.
2. **Phase 2, Morphology-Driven Street Compiler (`@noopolis/builder`):** Upgrade the street layout compiler so `amsterdam`, `tokyo`, and `berlin` drive real geometry (Amsterdam zero-gap canal rows + *steegjes* alleys, Berlin closed *Blockrand* perimeter courtyards + wide boulevards, Tokyo dense *roji* alleys + wide avenues) while preserving default `city` / `metropolis` / `roman-empire`.
3. **Phase 3, Overhead Agent Vitals & Economy HUD:** Add toggleable overhead Energy/Hunger/Social/Mood/Budget bars above agents in 3D plus society-wide budget aggregates.
4. **Phase 4, Polity / AIE / ARE System Graph UI & Live LLM Exchange:** Add an interactive Cybernetic System view and wire real LLM social exchange onto the shared needs and Moltnet rooms.
5. **Phase 5, Historical & Multi-Realm Era Kits:** Add terrain-driven typologies (Gobekli Tepe, Babylon/Egypt) and multi-realm Heaven/Earth/Inner-Mind worlds on the same Place Graph compiler.
