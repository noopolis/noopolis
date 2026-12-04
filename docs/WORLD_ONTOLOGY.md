# Noopolis World & Polity Ontology Spec (v2, Council-Revised)

This spec defines the evolutionary architecture for composing, compiling, rendering, and simulating societies across geographies and historical eras, cleanly partitioned into **Release v1 (ship now, zero throwaway code)** and **v2+ Extensions (zero-refactor add-ons snapped onto the same seams)**.

## 1. Ecosystem Ownership Table (Strict Repo Boundaries)

Every concept has exactly one authoring owner and one runtime owner. No repo imports another repo's internals.

| Concept | Authoring Owner | Lowered Artifact | Runtime Owner | Status |
|---|---|---|---|---|
| 3-axis blueprint (`Layout`, `Skin`, `Behavior`), Districts, Multi-function Places | **Noopolis** (`@noopolis/model`) | `NavigationSpec`, variables, Spawnfile manifest | Compiled deterministically without DOM | **v1** |
| Clock, tick, weather, movement physics, body needs/wallet variables, mechanical 0-token OS | **Noopolis** declares | `Simfile` YAML + `NavigationSpec` (UTF-16 <= 1,048,576 units) | **Simfile** | **v1** (atomic multi-writer wallet transfers in **v2+**) |
| LLM-Voiced, Agentic LLM, Nested Mind teams (`groupType: "Mind"`), org workspaces & Git harnesses | **Noopolis** declares | `Spawnfile` project + `AGENTS.md` / `TEAM.md` | **Spawnfile** + **Daimon** + **Mneme** | **v1** (LOD handoff & exchange bridge in **v2+**) |
| Org rooms, household chat, typed speech acts, cross-realm directional channels | **Noopolis** declares | Moltnet room config (transport only) | **Moltnet** | **v1** |
| Causal history replay & verification | Emitted by **Simfile** & **Spawnfile** | `noopolis.causal-event.v1` JSONL | **Stele** (read/verify only) | **v1** |
| Agent behavior evaluation & prompt optimization | Declared criteria & datasets | Captured run traces | **Paideia** (never city layout sweeps) | **v2+** |
| Headless layout sweeps & urban optimization | **Noopolis** scoring + **Simfile** headless replay | Deterministic seed + pinned parcel hash | **Simfile** + **Noopolis** | **v2+** |

## 2. Three Independent Axes (Never Conflated)

To preserve the standing rule that **skins are looks only, never behavior**, we keep three orthogonal axes attachable per **District** (so Amsterdam and Tokyo districts can share one Earth):

1. **Layout (`worldLayout` / `DistrictLayout`, DOM-free in `@noopolis/model`):**
   - Terrain, physical morphology, parceling rules, street/alley/canal widths in meters, shared-wall ownership, reserved *steegjes* / *roji* alleys, and stable pinned parcels (adding one resident never re-plots the whole city).
   - **v1 scope:** Opt-in `worldLayout: "amsterdam"` (attached zero-gap canal rows + walkable *steegjes* + shared cutaway wall ownership + mode-specific door-to-lane routing with zero car lanes on alleys), alongside existing `city`, `metropolis`, and `roman-empire` layouts.
   - **v2+ scope:** Non-urban/historical era layouts (Gobekli Tepe limestone hills, Babylon/Egypt river floodplains, Berlin *Blockrand* courtyards, Tokyo *roji*).
2. **Skin (`artSet`, looks only):**
   - Facades, roof profiles, street furniture, foliage, lighting, water tint, and vocabulary (`city`, `amsterdam`, `tokyo`, `berlin`, `roman-empire`).
3. **Behavior (`behaviorSettings`):**
   - Existing `travelModes`, schedules, dwell times, speed limits, and transit services. Era presets are registry bundles combining `(Layout, Skin, Behavior)` with no closed era enums in core unions.

## 3. Normalized Place & Corridor Graph (One-Way References)

All spatial references point **one way** to eliminate dual-source-of-truth bugs:

- `Actor (Agent / Org / Household)` -> `placeId` (optional: only physically embodied entities bind to an address; seasonal or nomadic actors may omit it)
- `PlaceNode` -> `districtId`
- `District` -> `realmId` (defaults to `"primary"` in v1) and optional `polityId`
- `CorridorEdge` lives at the **top level** of the world graph (`fromPlaceId` / `toPlaceId` or district endpoints), so cross-realm portals (e.g. Earth <-> Heaven/Hell) work with zero schema change in v2+.

### Multi-Function Places & Affordances (Replacing English Regexes)

Instead of a single closed `PlaceRole` enum (which breaks a Babylonian temple acting as sanctuary + granary + court + school + employer simultaneously) and instead of regex matching place names (`cafe`, `office`) in the UI:

```ts
export interface PlaceAffordance {
  kind: string;           // registry-extensible: "eat", "sleep", "work", "heal", "worship", "store_goods", "bank", "teach", "enforce", "adjudicate"
  satisfies?: string;     // optional body need key (e.g. "hunger", "energy", "social")
  apparatus?: "ideological" | "repressive" | "economic" | "governance"; // derived default from kind, overridable for dissident press/temples
  doctrine?: string;      // optional institutional doctrine id (independent of polity doctrine)
}

export interface PlaceNode {
  id: string;
  name: string;
  address?: string;
  districtId: string;
  capacity: number;
  affordances: PlaceAffordance[];
  parcel?: { x: number; z: number; width: number; depth: number; sharedWalls?: ("N" | "S" | "E" | "W")[] };
}
```

Separating `store_goods` (granary/warehouse) from `bank` (currency accounts) keeps Resources distinct from Currencies.

## 4. Spatial Compiler Contracts (Fixing Physics & 1 MB Budget)

1. **Parcels & Shared Cutaway Walls:** Replace hardcoded 35x18 two-row assumptions with explicit parcel footprints and wall ownership so adjoining attached houses cut away independently without deleting a neighbor's wall.
2. **Mode-Specific Corridor Links:** Never attach automatic car lanes to pedestrian-only alleys (*steegjes* / *roji*). Reject unreachable trips loudly during compilation before silent timetable fallback.
3. **UTF-16 Budget Parity:** Validate exported Simfile world size against Simfile's exact `1,048,576` UTF-16 code-unit browser cap (not UTF-8 bytes), indexing intersections and sharing route geometry to stay compact.
4. **Deterministic Layout Sweeps (v2+):** Fix demand, seeds, units, and tie-breaks; pin layout hash in Simfile receipts; score blocked trips alongside commute times with identical headless replay.

## 5. Multi-Polity, Economy & AIE/ARE Legitimacy (v1 Seam -> v2+ Runtime)

- **v1 (Now):** Keep existing `civicsSchema` wrapped under a default Polity with fixed governance (no elections yet) and zero breaking changes to v1 saves, preset ID remapping, or strict registry manifests. Surface AIE (ISA) / ARE (RSA) as a derived analytical lens in the builder UI.
- **v2+ Upstream Simfile Prerequisites (Must Land in Simfile First):**
  1. **Atomic Multi-Writer Wallet Transfers:** Simfile currently enforces one writer per fed variable; payroll and trade require atomic debit/credit conservation across writers. Once available, `Currency` (fiat or commodity resource-backed) and `Bank` (`bank.currencyId`, compile-time validation error if unbound) enable real salaries, taxes, and cross-polity exchange rates.
  2. **Per-Polity Law Namespacing:** Namespace `law_<polity>_<rule>` variables so multiple polities in one world never collide.
  3. **Real AIE/ARE Legitimacy Dynamics (Epstein Civil Violence Loop):** Move needs/legitimacy state into Simfile variables (`legitimacy[polity]`, `ideology`, `grievance`, `detectionOdds`, `sanction`, `polity.treasury`, `enforcementCoverage`). Time at ideological places shifts `ideology` toward institutional `doctrine`; repressive coverage detects violations and applies sanctions; compliance follows `grievance * (1 - legitimacy) - riskAversion * detectionOdds`; low legitimacy reduces tax -> treasury -> coverage (true homeostatic feedback, recorded as ledger events).

## 6. Body vs Mind Contract & Cognitive LOD

- **Body (Simfile) is authoritative; Mind (Mechanical OS or Spawnfile/Daimon) is a pure policy:**
  - **Input (`Percept`):** Current body needs (declared per realm, wallet optional so Gobekli Tepe and Mental realms work cleanly), calendar/season, current place affordances, nearby actors, inbox, active rules, and legal actions this tick.
  - **Output (`Intent`):** One action from the legal set, plus optional **typed speech act** (FIPA-ACL performative + optional natural text so mechanical and LLM agents interoperate) and optional inner thought.
- **Lossless LOD Swaps & Fallback:** Persistent memory lives in **Mneme** (mechanical minds write structured events too so promoted agents have no amnesia). If an LLM turn times out or fails, the body falls back cleanly to the Mechanical OS intent. All chosen intents are recorded in the causal ledger for deterministic replay.
- **Nested Minds & Cross-Realm Channels (Using Existing Primitives):**
  - A nested mind (such as 5-archetype Jungian `luna-mind`) stays a `groupType: "Mind"` team behind a single resident membrane (`Persona` on `#commons`).
  - Cross-realm influence (e.g. Heaven/Hell -> Earth) uses **directional Moltnet rooms** (wired by Spawnfile) for LLM reception + **Simfile rules on body variables** for mechanical reception, avoiding a duplicate `MindChannel` transport primitive and avoiding naming collision with Daimon's `dream` memory consolidation mode.

## 7. Release v1 Plan (Ship Soon, Zero Throwaway Refactor)

1. **Slice 1 (Amsterdam Morphology):** Opt-in `worldLayout: "amsterdam"` with attached zero-gap canal rows, walkable *steegjes* alleys, shared-wall cutaway isolation, mode-specific corridor links, UTF-16 budget parity check, and tests proving real changed Simfile commute ticks + 100% legacy save/export parity.
2. **Slice 2 (Multi-Function Place Affordances):** Replace English regex place classification in `agent-needs.ts` with declarative `PlaceAffordance` metadata on places (supporting multi-function venues and temples cleanly).
3. **Slice 3 (Toggleable Overhead Agent Vitals & Economy Summary):** Crisp toggleable overhead bars (`Energy`, `Hunger`, `Social`, `Mood`, optional `Budget`) above 3D agents plus aggregate totals in the HUD, backed by the same needs schema that later lowers into Simfile variables.

### Acceptance Gate Fixtures (For v2+ Full Universality)
Before declaring v2+ multi-era/multi-realm complete, the exact same schema must compile and run without escape hatches on three stress fixtures:
1. **Gobekli Tepe:** Zero polity, zero currency/wallet, seasonal hilltop sanctuary + valley huts, walk-only footpaths.
2. **Babylonian Temple:** Single multi-function place acting simultaneously as sanctuary, grain store (`store_goods`), school, court, and employer.
3. **Jungian Resident (`luna-mind`):** 5-archetype nested `Mind` team driving one embodied resident inside a Canal Ward / Amsterdam city.
