# Noopolis World & Polity Ontology Spec

This spec defines the four-layer cybernetic architecture for composing, rendering, and simulating societies across any geography and historical era, from Neolithic sanctuaries like Gobekli Tepe and river kingdoms like Babylon and Egypt to Amsterdam, Tokyo, Berlin, and future worlds.

## 1. Core Design Principle

A society simulation separates **what exists and how it is governed** from **how space is shaped and rendered**, while ensuring the realized 3D geometry feeds back directly into simulation physics (commutes, crowding, encounters, trade, and microclimate).

```
Layer 4: Polities & Institutions (Multi-State, VSM + AIE/ARE, Auto-Wired Systems)
            |  laws, wages, norms, enforcement        ^  needs, votes, trade, dissent
Layer 3: Holonic Agents & Organizations (Swappable Cognitive Fidelity)
            |  movement, actions, tool calls          ^  perceptions, weather, encounters
Layer 2: Urban & Era Typology (Morphology + Landscape + Mobility + Visual Style)
            |  realizes 3D geometry & street graph    ^  place/corridor blueprint
Layer 1: World Kernel & Place Graph (Timeless Topology, Tick, Physics, Rooms)
```

## 2. Layer 1: Timeless Place & Corridor Graph

The logical blueprint of a world is era-neutral and coordinate-free. It describes settlements, places, and connections, not pixel layouts.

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
  | "border_crossing";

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

export interface PlaceNode {
  id: string;
  name: string;
  address?: string;
  districtId: string;
  polityId?: string;
  role: PlaceRole;
  apparatus?: "economic" | "governance" | "are" | "aie" | "civic";
  capacity: number;
  orgId?: string;
}

export interface CorridorEdge {
  id: string;
  from: string; // PlaceNode.id or District.id
  to: string;
  kind: CorridorKind;
  polityBoundary?: boolean;
  allowedModes?: readonly string[];
}
```

Because `PlaceNode` and `CorridorEdge` carry no hardcoded modern assumptions, the same graph can represent:
- **Gobekli Tepe:** One hilltop `sanctuary` connected by `footpath` edges to three valley `dwelling` clusters.
- **Old Kingdom Egypt / Babylon:** River `corridor` edges linking temple `sanctuary` complexes, `granary_or_bank` stores, and mud-brick villages.
- **Canal Republic vs Free Ward:** Two polities sharing one geography with `border_crossing` edges between them.

## 3. Layer 2: Urban & Era Typologies (Geometry + Style Together)

Skins are upgraded from **paint-only costumes** into full **Urban & Era Typologies**. A typology declares BOTH physical morphology (which changes real simulation travel times, density, and encounters) AND visual art direction.

```ts
export interface UrbanTypology {
  id: string;
  name: string;
  era: "neolithic" | "ancient" | "early_modern" | "modern" | "speculative";
  terrain: "limestone_hills" | "river_floodplain" | "canal_belt" | "dense_grid" | "perimeter_blocks";
  morphology: {
    blockGrain: "clustered_huts" | "courtyard_compounds" | "attached_rows" | "fine_roji" | "perimeter_block";
    lotGapMeters: number;       // 0 for Amsterdam row houses, >0 for detached plots
    streetWidthMeters: number;  // real physical carriageway width
    alleyWidthMeters: number;   // steegjes, roji, or footpaths
    sidewalkWidthMeters: number;
    canalWidthMeters?: number;
    maxFloors: number;
  };
  mobility: {
    allowedModes: readonly ("walk" | "boat" | "barge" | "cart" | "bicycle" | "tram" | "bus" | "train" | "car")[];
    bikePriority?: boolean;
  };
  artSet: string; // facade kit, street furniture, foliage, water, lighting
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

Running the **same society** across two typologies becomes a true controlled experiment: commuting times, transit load, social encounter frequency, and microclimate shift directly because the physical geometry changes.

## 4. Layer 3: Multi-Polity & Dependency-Wired System Layers

A single World can host **0, 1, or N Polities** (countries, city-states, wards, tribes). Rather than hardcoding all systems into every world, systems are **installable layers** that declare what they `provide` and `require`, and auto-wire when installed.

### Polity & Apparatus Taxonomy (VSM + Althusser AIE/ARE)

- **Polity (Policy / System 5):** Owns citizenship tags (`agent.polityId`), territory (`district.polityId`), one or more **Currencies**, and a **Rulebook** (laws enacted by vote or decree).
- **Economic Layer (Coordination / Metabolism):**
  - `currency` (`provides: ["currency"]`): Defines a unit of account (grain, silver shekels, guilders, credits). Multiple currencies can coexist in one world.
  - `banking` (`requires: ["currency"]`, `provides: ["accounts", "payroll", "exchange"]`): Auto-connects to a polity's currency; enables org payroll, agent savings/budgets, and cross-polity currency exchange.
- **ARE, Repressive State Apparatus (`requires: ["rulebook"]`):**
  - Institutions upholding rules through coercive authority: **Police / Watch**, **Courts / Tribunals**, **Jails / Detention**, **Border Control**, and **Emergency / Fire**.
- **AIE, Ideological State Apparatus:**
  - Institutions shaping norms, beliefs, skills, and social cohesion: **Schools**, **Press / Media**, **Sanctuaries / Culture**, **Guilds / Unions**, and **Households**.

### Auto-Wiring Rule

When a user drops a Bank, Police Station, or Court into a district:
1. If its required layer (e.g. `currency` for a Bank, `rulebook` for a Court) is already installed in that polity, it **auto-connects** to that polity's instance.
2. If two currencies exist in the world, the Bank lets the user pick which currency it binds to (defaulting to its district's polity currency).
3. If the required layer is missing, the builder offers a one-click **Install Currency** / **Install Rulebook** action instead of failing silently.

## 5. Layer 4: Holonic Agents, Organizations & Swappable Minds

Every resident body in the simulation runs on the same physical/needs contract (`Energy`, `Hunger`, `Social`, `Mood`, `Budget`), while its cognitive engine is selectable per agent or per society:

1. **Mechanical Behavioral OS (0 tokens):** Deterministic utility AI driven by personality trait ranges ("feels ranges"), needs, weather, and social proximity. Powers fast offline browser simulations and baselines.
2. **LLM-Voiced (Hybrid):** Mechanical movement and schedules paired with an LLM generating inner thoughts, speech, and social reactions in Moltnet rooms.
3. **Agentic LLM:** LLM actively decides goals, initiates social exchanges (one agent's need fulfilled by another agent's service or trade), calls MCP/Git tools, and votes on laws.
4. **Nested / Holonic Mind:** A composite multi-agent mind (such as a 5-archetype Jungian mind: `Persona`, `Shadow`, `Anima`, `Animus`, `Self`) executing inside a single citizen's body, deliberating internally before acting externally.
5. **Organizations as Group Actors:** Teams of agents coordinating through shared rooms, repos, and payroll to provide a service (a bank, a newsroom, a clinic) or produce an artifact (a codebase, a newspaper edition).

## 6. Phased Implementation Plan

1. **Phase 1, Morphology-Aware Typologies:** Extend `UrbanTypology` on skins so `amsterdam`, `tokyo`, and `berlin` control real `lotGapMeters`, `streetWidthMeters`, `alleyWidthMeters`, and `blockGrain` in the street layout generator (giving Amsterdam true zero-gap canal rows and narrow *steegjes*).
2. **Phase 2, Polity & System Dependency Graph:** Add `Polity` nodes, `AIE` / `ARE` / `Economic` apparatus tags, and `Currency -> Bank -> Payroll` auto-wiring in `@noopolis/model` plus an interactive **Cybernetic / System Graph** view in the builder.
3. **Phase 3, Overhead Agent State & Economy Totals:** Add toggleable overhead Energy/Hunger/Social/Mood/Budget bars above agents in 3D and polity-level treasury/budget aggregates in the HUD.
4. **Phase 4, Swappable Minds & Live LLM Exchange:** Wire the behavioral OS and live LLM provider (`subproxy` / OpenClaw / Pi) onto the same agent needs/rooms interface so agents negotiate, trade, and fulfill each other's needs live in the city.
5. **Phase 5, Historical & Non-Urban Era Kits:** Add terrain-driven era typologies (**Gobekli Tepe**, **Babylon / Egypt**) on top of the exact same Place & Corridor Graph.
