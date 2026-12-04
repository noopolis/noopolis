# Noopolis World & Polity Ontology Spec (v0.1, Council-Locked)

This spec locks down the clean 0.1 architecture for composing, compiling, rendering, and simulating societies across geographies and historical eras, cleanly partitioned into **Release v0.1 (ship now, zero legacy baggage)** and **v0.2+ Extensions (zero-refactor add-ons snapped onto the same seams)**.

## 1. Ecosystem Ownership Table (Strict Single-Owner Boundaries)

Every concept has exactly one authoring owner and one runtime owner. No repo imports another repo's internals.

| Concept | Authoring Owner | Lowered Artifact | Single Runtime Owner | Release |
|---|---|---|---|---|
| 3-axis schema (`Layout`, `Skin`, `Behavior`), Districts, Multi-function Place Affordances, stub `Realm` / `Polity` | **Noopolis** (`@noopolis/model`) | Schema + presets | **Noopolis** (authoring) | **v0.1** |
| Geometry compilation (`Layout` -> parcels, doors, `NavigationSpec`, 3D scene) | **Noopolis** (`@noopolis/builder` in v0.1; DOM-free split when needed) | `Simfile` YAML + `NavigationSpec` (UTF-8 <= 1,048,576 bytes, which guarantees UTF-16 <= 1,048,576 and `fsafe.ts` disk reads) | **Noopolis** (compile-time) | **v0.1** |
| Clock, tick, weather, movement physics, body needs/wallet variables, mechanical 0-token body controller | **Noopolis** declares | `Simfile` YAML + `NavigationSpec` + generic input digest | **Simfile** | **v0.1** (atomic multi-writer wallet transfers in **v0.2+**) |
| LLM-Voiced, Agentic LLM, Nested Mind teams (`groupType: "Mind"`), org workspaces & Git harnesses | **Noopolis** declares | `Spawnfile` project + `AGENTS.md` / `TEAM.md` | **Spawnfile** + **Daimon** | **v0.1** (live exchange bridge in **v0.2+**) |
| Persistent scoped agent memory | **Daimon** / **Spawnfile** | Scoped JSONL + SQLite index | **Mneme** (never written by Simfile) | **v0.1** |
| Org rooms, household chat, typed speech acts (in message payload/metadata) | **Noopolis** declares | Moltnet room config (transport only) | **Moltnet** (per-room write permissions in **v0.2+**) | **v0.1** |
| Causal history replay & verification | Emitted by **Simfile** & **Spawnfile** | `noopolis.causal-event.v1` JSONL | **Stele** (read/verify only) | **v0.1** |
| Agent behavior evaluation & prompt optimization | Declared criteria & datasets | Captured run traces | **Paideia** (never city layout sweeps) | **v0.2+** |
| Headless layout sweeps & urban scoring | **Noopolis** scores results | Seeded Simfile runs + input digest | **Simfile** (executes sweeps) | **v0.2+** |

## 2. Three Independent Axes (Zero Conflation)

Skins remain **looks only, never behavior**. Three clean axes attach per **District** (defaulting from the society):

1. **Layout (`worldLayout` / `DistrictLayout`):**
   - Physical morphology, terrain, parcel footprints (with rotation), street/alley/canal widths in meters, independent inner half-walls per attached parcel (so adjoining cutaways never delete a neighbor's wall), and pinned parcels.
   - **v0.1:** `worldLayout: "amsterdam"` compiles directly into attached zero-gap canal-house rows, narrow pedestrian-only *steegjes* alleys (no car lanes), tighter clinker streets, and real changed Simfile commute ticks; registered cleanly in `townSkin` with an explicit Layout vs Skin selector.
   - **v0.2+:** Historical/non-urban layouts (Gobekli Tepe limestone hills, Babylon/Egypt floodplains, Berlin *Blockrand*, Tokyo *roji*).
2. **Skin (`artSet`, looks only):**
   - Facades, roof profiles, street furniture, foliage, lighting, water tint, and vocabulary (`city`, `amsterdam`, `tokyo`, `berlin`, `roman-empire`).
3. **Behavior (`behaviorSettings`):**
   - Existing `travelModes`, schedules, dwell times, speed limits, and transit services. Era presets are registry bundles of `(Layout, Skin, Behavior)` with no closed era enums.

## 3. Normalized Place & Corridor Graph (One-Way References)

All spatial references point **one way**:

- `Actor (Agent / Org / Household)` -> optional `placeId` (only physically embodied entities bind to an address; seasonal/nomadic actors may omit it)
- `PlaceNode` -> `districtId`
- `District` -> `realmId` (default `"primary"`) and optional `polityId`
- `CorridorEdge` lives at the **top level** and connects **places only** (`fromPlaceId`, `toPlaceId`, allowing endpoints in different realms for portals); district links are derived.
- Stub nodes defined now with v0.1 defaults:
  - `Realm { id: string; name: string; kind: string }`
  - `Polity { id: string; name: string; realmId?: string }`

### Unified Multi-Function Place Affordances

Instead of a parallel ontology or English name regexes (`cafe`, `office`), **extend the existing `place-kinds.ts` / `place-purposes.ts` registry** into multi-need affordances with per-affordance open hours and a single unified need vocabulary:

```ts
export interface PlaceAffordance {
  kind: string;               // registry-extensible: "home", "work", "eating", "care", "worship", "store_goods", "bank", "teach", "enforce", "adjudicate", "social"
  satisfies: string[];        // multi-need list (e.g. a cafe satisfies ["hunger", "social"])
  hours?: [number, number];   // optional open window in minutes of day
  apparatus?: string;         // open registry string ("ideological", "repressive", "economic", "governance")
  doctrine?: string;          // optional institutional doctrine (independent of polity doctrine)
}
```

Separating `store_goods` (granary/warehouse) from `bank` (currency accounts) keeps Resources cleanly separated from Currencies.

## 4. Spatial Compiler Contracts

1. **Attached Parcels & Half-Wall Cutaways:** Attached row houses own their own inner half-wall inside their mesh span so opening either house's cutaway leaves its neighbor completely intact.
2. **Mode-Specific Corridor Links:** Never generate automatic car lanes on pedestrian alleys (*steegjes* / *roji*). Reject unreachable mode trips during compilation rather than silently falling back to timetables.
3. **Strict 1 MB UTF-8 Cap:** Validate final serialized Simfile `utf8Bytes <= 1,048,576`, which mathematically guarantees both Simfile's `1,048,576` UTF-16 code-unit browser limit and `fsafe.ts`'s `1,048,576`-byte folder re-open limit for all multi-byte scripts (Dutch, German, Japanese, Turkish).

## 5. Multi-Polity, Economy & AIE/ARE Legitimacy (v0.1 Seam -> v0.2+ Runtime)

- **v0.1:** Existing `civicsSchema` stays under the default Polity with fixed governance. AIE (ISA) / ARE (RSA) appear as a derived analytical lens from place affordances.
- **v0.2+ Upstream Simfile & Moltnet Prerequisites:**
  1. **Atomic Multi-Writer Transfers (Simfile):** Required before Currency -> Bank -> Payroll so employers and markets can transfer funds atomically with conservation of money.
  2. **Per-Polity Law Namespacing (Simfile):** Namespace `law_<polity>_<rule>` so multiple polities in one world never collide.
  3. **Epstein Legitimacy & Homeostasis (Simfile):** Variables `legitimacy[polity]`, `ideology`, `hardship`, `detectionOdds`, `sanction`, `treasury`, `coverage`; compliance follows `hardship * (1 - legitimacy) - riskAversion * detectionOdds`, paired with a balancing legitimacy/service loop recorded in the causal ledger.
  4. **Per-Room Write Permissions (Moltnet):** Required for directional cross-realm channels (Heaven/Hell -> Earth) while keeping Moltnet transport-only.

## 6. Body vs Mind Contract & Cognitive LOD (Strict Runtime Boundaries)

- **Body (Simfile) is authoritative; Agent Minds (Spawnfile / Daimon) run on their own clock:**
  - Simfile **never waits** for an LLM decision and **never turns agent silence or timeout into a scripted fallback action** (`ECOSYSTEM_RUNTIME_BOUNDARIES.md` §2.2). If a live agent stays silent on a tick, its body simply performs no new decision that tick.
  - A **mechanical controller** in Simfile drives ONLY bodies that have no assigned LLM mind; its intents are explicitly tagged as mechanical and never counted as live-agent evidence.
- **Memory & Lossless Promotion:**
  - Simfile **never writes to Mneme**. Mechanical body events are written only to the Simfile causal ledger. When a mechanical body is promoted to a Spawnfile/Daimon agent, Daimon hydrates Mneme from that causal ledger.
- **Needs Keyed by Body & Typed Speech Acts:**
  - Needs are declared as a keyed list per realm and tracked by **body id** (so a 5-archetype nested `Mind` team like `luna-mind` shares one physical body's vitals, and eras without money omit the wallet cleanly).
  - Utterances carry optional FIPA-ACL typed performative metadata inside existing Moltnet message payloads so mechanical and LLM agents interoperate without changing Moltnet wire schemas.

## 7. Release v0.1 Execution Slices (Building Now)

1. **Slice 1, True Amsterdam Morphology (`worldLayout: "amsterdam"`):** The real OpenStreetMap map of the old centre: places take real buildings by address or landmark, and the walk, road and tram networks are the mapped ways. Only a whole world runs on it; a district asking for it inside a grid world is laid out as any grid district. Clean Layout/Skin selection and a strict UTF-8 1 MB cap check. It replaced the earlier generated canal rows.
2. **Slice 2, Unified Multi-Function Place Affordances:** Extend `place-kinds.ts` / `place-purposes.ts` with multi-need `affordances` (including hours + optional `apparatus` / `doctrine`), resolve places cleanly via `routine-places.ts`, and delete English name regex heuristics from `agent-needs.ts`.
3. **Slice 3, Seek-Deterministic Overhead Vitals & Economy HUD:** Refactor `agent-needs.ts` to compute vitals deterministically by `(bodyId, tick)` (zero scrubbing drift, optional budget), add a **Vitals** toggle chip in the left dock's `VIEW` footer rendering crisp distance-culled overhead bars above 3D agents, and add a society budget aggregate readout in the HUD/Session Activity.
