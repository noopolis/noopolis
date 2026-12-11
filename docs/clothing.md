# Clothing

A simulation package. While it is installed, every resident wears an outfit in six body slots, the outfit shows in
their wake, and with weather installed it changes how warm and wet they feel. Built on decisions 5 and 6 of
[weather-addon.md](weather-addon.md): reactions include clothing (a coat below a temperature, an umbrella from
drizzle), and the package adds one section to an agent's page only while installed.

## Data

- **Slots:** head, top, legs, feet, outerwear, accessory. One garment per slot.
- **Garments** (`packages/model/src/project/clothing.ts`): era-neutral (hat, hood, shirt, tunic, sweater, trousers,
  skirt, boots, sandals, coat, cloak, raincoat, umbrella, bag, basket and more). Each has `warmth` (degrees Celsius
  added to how warm its wearer feels) and `rain` (rain bands it keeps off).
- **Presets:** whole outfits (Everyday, Smart, Wrapped up, Light, Skirt and scarf, Tunic, Cloak and hood).
- **Install state:** `liveSession.clothing`, present only while installed: the era (set at install from the world,
  modern or historical) and optional dress thresholds (`coatBelowC`, default 12; `umbrellaFrom`, default 1).
- **Person:** `person.clothes` is sparse: unset means the population's pick, `{ preset }` a chosen preset,
  `{ worn }` every slot by hand. Removing the package keeps it, dormant, until the package comes back.
- **Population default:** a seeded draw `hash(projectId, personId)` against the era's preset shares, so a resident's
  outfit is stable when others are added or removed. Known practice: *stratified sampling with a stable hash*.

## Behavior in a run

- **Wake:** "You wear a sweater, trousers, boots and a coat." Outdoors (walking, an open space, or stepped out) with
  weather, it adds how that feels: "You feel cold and wet." The wake's headings do not change.
- **Felt weather** (`clothing-weather.ts`): air temperature plus the garments' warmth, less 6 degrees at full wind
  and 3 when wet, banded freezing, cold, mild, warm, hot. The rain band (dry, drizzle, rain, pouring) less the
  garments' rain protection gives dry, damp, wet, soaked. A weather with no temperature counts as 15 C.
- **Changing clothes is an action as data.** The `wardrobe` bundle carries `wear <garment>` and `take off <garment>`
  actions (`wears`, `takesOff` in the bundle format; a list param repeats an action per entry). While the package is
  installed every home carries it. Any place given the bundle works the same; no place has its own code path.
- **LLM bodies** see the wardrobe under Things and use it with the `use` verb.
- **Bodies without a model** follow the dress rule over the same actions where they stand: a coat below
  `coatBelowC`, off again 4 degrees above (hysteresis), an umbrella from `umbrellaFrom`, away when dry. Fixed rules
  use the threshold as set; seeded rules shift it by a per-body draw of -3 to 3 degrees.
- **Replay:** every change is a `dress` entry in the world record (agent, thing, garment, place). The rule reads only
  the seed and the observed weather, so the same seed and frames dress the same.

## Editor

- Simulation panel and Add palette: Clothing installs and removes like the other packages.
- Agent Tools tab: an **Outfit** section, only while installed. A paper doll (`Equipment` in `@noopolis/ui`) with a
  tile per slot; click a tile to pick a garment or clear it. A preset select, a Reset back to the population, and a
  strip with the outfit's source and its warmth and rain protection added up.

## Live edits and loadouts

- **Live edits:** while a run plays, the agent's Live tab shows what it wears now on the same paper doll. Click a slot
  to put a garment on or take it off. The change reaches the running world at once, for fixed, seeded and model bodies
  alike, and is an `edit` entry in the world record (by `operator`, the change and the holding it leaves). Changes the
  run makes by itself are `holding` entries. A timeline replay reads the outfit of its moment from the record
  (`holdingAt`), read-only; nothing is recomputed. The Tools tab's starting outfit never changes.
- **Loadouts:** saving an agent to the Library keeps `person.clothes` with it, and adding it to a city brings it along.
  A city without Clothing neither shows nor applies the outfit; it stays on the agent and returns once the package is
  installed.
- Only agents whose mind is set in the Mind tab run in the live world, so only they can be edited live.

## On the figure

- **What shows:** a named agent's outfit draws on its detailed figure: hat, cap, hood or headscarf; a shirt, tunic or
  sweater; trousers, skirt or shorts; shoes, boots or sandals; a coat, raincoat, cloak or jacket; a bag, basket or
  scarf; an umbrella, up only for a walker outdoors in rain (light rain and more), carried furled anywhere else, put away
  seated. Robots and the people look both wear them, in the street and building engines alike.
- **Underwear:** a bra (top), briefs (legs), stockings (feet) and a robe (outerwear), all opaque. The people look
  draws the bra and briefs as fully covering bands over the body's skin, the stockings over the legs and the robe as a
  coat. The figures in Amsterdam's red-light windows wear them (`engines/street/layout/red-window-figures.ts`).
- **Over the era outfit:** a skin's era outfit stays the base. A worn top or legs garment takes the place of the era's
  own, a head garment the era's headwear; outerwear sits a size larger over everything else.
- **Cost:** only the detailed bodies near the camera wear garments; the crowd and far figures stay as they were. Each
  garment is one shared part per garment, posture and chassis (robots) or the people look's own parts recoloured, so
  a dressed street adds a draw per garment kind, never one per agent.
- **Over time:** the mind worker sends each change of clothes the world record gains (`dress`, `edit` and `holding`
  entries, read by `wornChanges` in `clothing-worn.ts`) to the page at its tick; the page adds the outfits of the
  frame's tick to every frame it shows (`worn`), live or replayed, so a change shows from its tick on and a replay
  dresses the figure as the record does. Agents with no change wear their starting outfit.
- Without Clothing nothing is drawn and nothing changes.

## Not yet

- Residents whose mind is left at the default (a mechanical body on fixed rules, no voice) run the world's own
  routine outside the mind run, so they keep their starting outfit.
- Weather is read at the city centre, not the body's position (the rain field in `weather-field.ts` could localise
  it), and indoors a body feels nothing.
- No settings dialog yet for the era or the dress thresholds; they keep their defaults unless edited in the project.
- Garments are not items: they cannot be handed, bought or sold.
- Garments draw only while a run shows frames; the still world before Play keeps its era outfits. A sealed run opened
  for replay (composed run) does not carry outfits yet. People keep their own shoes for boots and sandals in colour only.
