# Agent configuration map

Every agent setting lives in one place in the inspector sidebar. Short values are edited in place; long text
opens the focused editor (`openTextEditor`), which is only an editor for the sidebar field. The canvas has no
agent edit dialog: **Add agent** creates the agent and opens its Profile tab, and edits save as they are made
(`editProject` in `workbench/shared/project-edits.ts`). Library profiles keep their own form, which writes
runtime and memory through the same `applyAgentSettings` as the Mind tab.

Bodies: **M** mechanical, **L** LLM agent, **V** narrator voice.

Every agent in a sim is a mechanical NPC until its Mind tab makes it an LLM agent. A mechanical agent has no runtime,
model, memory or documents, and the deployable Spawnfile leaves it out; making it an LLM agent gives it Daimon, and
only then do those settings show and export. The browser preview (`preview/organization/`) still seats every agent,
the NPCs on the browser-only `mechanical` runtime. Organizations and teams have no world, so their members are LLM
agents.

| Setting | Tab | Editor | Compiles to | Read by | Bodies |
|---|---|---|---|---|---|
| Name | Profile | inline | design `name`; AGENTS.md title; team `members` labels | Spawnfile, Simfile | all |
| Job | Profile | inline | design `role`; AGENTS.md Role; agent Spawnfile `description` | runtime | all |
| Role | Profile | inline select of the role catalog (workplace and civic roles) | design `civicRole`; picking one starts the project's civic order | Simfile civics, skin dress | all |
| Portrait | Profile | inline picker | `noopolis.json` only | builder drawing | all |
| Household role | Profile | inline select | `noopolis.json`; household layout | builder world | all |
| Traits | Profile | inline chips | AGENTS.md Personality | runtime | L, V |
| Goal | Profile | inline | AGENTS.md Goal | runtime | L, V |
| Story | Profile | long-text editor | AGENTS.md Story | runtime | L, V |
| Standing instructions | Profile | long-text editor | AGENTS.md Instructions | runtime | L |
| Places and groups | Profile | inline list | team Spawnfile `members`; AGENTS.md Teams; Simfile places | Spawnfile, Simfile | all |
| Thinks with | Mind | segmented (Simple rules, AI model) | design `mind.body` (mechanical when unset); only L agents export to the Spawnfile | in-browser mind run, export | all |
| Rules | Mind | inline select | design `mind.rules` | in-browser mind run | M |
| Narrator | Mind | switch | design `mind.voice` | in-browser mind run | all |
| Runtime | none: "Runs on Daimon" note | agent Spawnfile `runtime`, Daimon (an imported runtime is kept) | Spawnfile compiler | L |
| Engine | none: follows the model | `runtime.options.engine` from the model's provider on export (`exportedRuntime`: xAI Grok, Google Antigravity, else Codex) | Daimon | L |
| Speaking lines | Mind, older designs only | long-text editor | `runtime.options.lines` | scripted-voice harness | scripted voice |
| Model | Mind, beside the AI model switch | one select of the models set up in Settings > Providers (provider and model id only) | `execution.model.primary` | runtime adapter | L |
| Memory | Mind | switch | agent Spawnfile `memory` bank | Mneme through the runtime | L |
| Dreaming and interval | Mind | switch and inline | `memory[].consolidation` | Mneme through the runtime | L |
| Full instructions (AGENTS.md) | Mind | long-text editor (mono) | `agents/<id>/AGENTS.md`; generated when unset | runtime | L |
| Voice (SOUL.md) | Mind | Library voice select and long-text editor (mono) | `agents/<id>/SOUL.md`, `docs.soul`; in a browser run, the agent's turns, room talk and narration | runtime, in-browser mind run | all |
| Starting memories (MEMORY.md) | Memory | one list with learned memories, added and edited in place, and a Library set to start from | `agents/<id>/MEMORY.md`, `docs.memory`; planted once per text in the browser Mneme bank, one memory per point, when a run starts | runtime, in-browser mind run | all |
| Learned memories | Memory | the same list, edited in place, secrets marked | not exported (IndexedDB ledger) | in-browser mind run | L |
| Daily trips | Routine | trip form | design `trips`; AGENTS.md Daily journeys | Simfile world, runtime | all |
| Relationships | Ties | inline rows | AGENTS.md and TEAM.md Relations | runtime | L, V |
| Relationship strength | Ties | inline (1 to 5) | Relations line, "strength N of 5" | runtime | L, V |
| Relationship context | Ties | long-text editor | Relations line note | runtime | L, V |
| Starting items | Look | item rows (cash, phone, ticket...) | design `items` | in-browser mind run (hand, take and use move them; a phone reaches the internet anywhere) | L |
| Body | Look | body look select (World mix names the look the mix gives) | design `bodyLook` | builder world | all |
| Hears like | Look | select (person, dog, robot), set from the body look; robot hearing range and gist | design `senses` | in-browser mind run (the hearing rule) | L |
| Outfit | Look | paper doll and preset; the first pick installs the Clothing package | design `clothes` | in-browser mind run, dress rule | all |
| Talked to and messages | Talk | read-only list: each line said or heard, by whom, when | not exported (this browser's run) | in-browser mind run | all |
| Networks reached | Look | read-only list, from the places' network-access bundles and carried items | design `bundles` on places | in-browser mind run (read and say {on} while in reach) | L |
| Imported tools | Look | rows, only when an imported project has them | Spawnfile MCP servers and skills | runtime | L |

## Flags

- **In the browser only:** browser memories drive this browser's mind runs and are not exported. Body, rules and
  narrator voice are saved in the design (`noopolis.json`), so they travel with the export.
- **Builder only:** portrait and household role shape the drawing and the household layout, not the agent.
- **Supported by the stack, not yet in the sidebar:** agent `schedule` (cron, every, disabled), `execution.sandbox`,
  model fallbacks and the `identity` and `heartbeat` documents. An imported agent keeps them on export.

## The removed edit dialog

| Dialog field | Now |
|---|---|
| Full name or call sign | Profile, Identity |
| Suggest call sign | New agents get a suggested call sign in robot skins |
| Role | Profile, Identity |
| Household role | Profile, Identity |
| Portrait | Profile, Identity |
| Personality traits | Profile, Personality |
| Storyline | Profile, Purpose |
| Current goal | Profile, Purpose |
| Groups | Profile, Places and groups |
| Runtime | Mind, Exported agent |
| Speaking lines | Mind, Exported agent |
| Use Mneme memory | Mind, Exported agent |
| Dream on a schedule | Mind, Exported agent |
| Dream interval | Mind, Exported agent |
| AGENTS.md | Mind, Documents |
| SOUL.md | Mind, Voice |
| MEMORY.md | Mind, Starting memory |
| Remove | Profile footer, Remove agent |

`agent-settings.test.ts` proves the Mind tab's writes export the same project as the old dialog for the same
settings, and that each setting changes the compiled output where this table says.
