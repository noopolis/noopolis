# Noopolis worklog

## Status

The World view is a full-size render with soft floating controls (2026-11-28,
owner direction). The world toolbox at the top left holds the name, live
figures (travelling, in place, vehicles) with their change over the last
simulated hour and a Trends switch that charts each figure over the run, a
search bar that opens the place finder, the tools for the place in view, and
a folding Intervene list grouped by what it touches (Streets: close a road,
close a walkway); future events like a fire belong there. Ways of showing the
world (street or floor plan, walkways) are layer toggles beside Pan and Orbit
at the bottom. No information repeats (2026-11-28, owner direction): the view
picker lives only in the page header, there is one Add node button (the
canvas half owns it in split view), and the canvas shows a title only inside
an opened group, since the page header already names the project. Floating
controls block the pointer, so roads under them cannot be picked. Open
follow-up: frame the camera inside the area the toolbox leaves free, so
nothing starts hidden behind it.

Direction (2026-11-28, owner): every place needs a reason to exist, and the
example catalog must be well organized. Proposed, awaiting sign-off: places
declare the needs they serve (work, school, shopping, eating, leisure) and
their opening hours, and routines come from those needs, including weekends.
New places: a mall for afternoon and weekend strolls, restaurants for meals
with friends or family. Catalog: a city society (families, offices, schools,
parks, mall, restaurants), a standalone company building running 24/7 shifts,
a standalone household with family dynamics, and a mind: Spawnfile's Jungian
example (spawnfile/examples/jungian-daimon-org, archetype agents in an inner
council, the representative as persona) drawn as a robot head whose
compartments hold the inner robots. Each is an agent team with a skin, the
same mechanism as a house or a building. Recommended fixes approved: buses
skip an unreachable stop until it reopens.

Transit depots are one simulation mechanism with skins (2026-11-28, owner
direction). The engine gains service hours and per-vehicle parking stalls;
outside its hours a service returns to its depot and parks off the street.
The depot is a real place riders walk through. Each skin draws it its own way:
a bus or tram terminal with bays and a turnaround loop in the metropolis, a
relay station with post coaches (and river barges for rail) in the Roman
Empire. Order: engine walker self-repair first (in progress), then service
hours and stalls in Simfile, then the depot in noopolis.

Open (2026-11-28): closing some roads strands a bus. Probing all 260 Canal
Metropolis sections, 10 closures leave a bus waiting forever. Cause: its next
stop sits on a one-way side of an edge block whose only way in is the closed
road, and the engine (Simfile browser session) has no U-turn or stop skip, so
`refreshNavigation` finds no route and holds the bus. Fix options waiting on
the owner: skip an unreachable stop until it reopens, or allow a last-resort
U-turn. The Add panel now floats over the render instead of docking.

Schools and parks are optional plugs in the World builder (2026-11-28,
decided by the owner). Each plug has a fallback, so a world works with or
without it. With a school, children study there and one adult per home can
walk them over or drop them off by car. Without one, children stay home, and
an optional home-lessons plug keeps a parent home until noon. With a park,
every second commuter can take a lunch break there. Without one, lunch stays
at work. Children never drive. Plugs rewrite only unedited routine trips, and
switching one off restores them. A full day of an 18-agent town with every
plug runs in the Simfile engine and each agent reaches every stop.

Direction from the owner: every organization and city template should reach
the same depth of behavior and rendering. The project is a library of skins,
causal rules and physical constraints that compose into any simulation and
society. Canal Metropolis still uses its own hard-coded school runs and park
breaks; moving it and the other presets onto the shared plugs is next.
The shopping mall example still awaits clarification.

Simfile reserves space for each pedestrian through streets, parks, station
forecourts, rooms, doorways and stairs. Spawnfile supplies the scripted
residents. Noopolis draws their steps and elevations from the observations.
Green arrows follow moving feet and amber rings mark people who are waiting.
The city exposes these marks under Show walkways. A standalone building
exposes them under Show pedestrian flow. Both use the same two instanced
meshes, respect the visible floor and stop moving feet when a walker stops.

Walkers share the sidewalk and stair approach in either direction. An
upstairs-bound worker in the print workshop waits inside a doorway so the
others can leave the flight. Sidewalk routes cross the canals on the actual
graded bridge treads. Outbound and returning passengers share standing
space on the same forecourt and keep their places while others board.
The ordinary station finder shows all 19 riders at Lockside at 08:50.
They board at 09:50 in one simulation tick. Across the first 60 ticks,
pedestrians made 31 complete crossings on three bridges. The bridge
recording follows Dimple-175 from the Quartz household to Reedbank Works.
A passenger leaving a car can also wait on board for a
walker to clear the sidewalk. The downloaded verifier checks the whole
movement between observations, including the instant of a vehicle transfer.

Canal Metropolis completed 407 departures and 407 arrivals over 288 ticks.
All 200 residents reached a destination and ended the day stationary. The
completed trips included 150 walks, 72 bicycle trips, 19 car trips, 90 bus
trips and 76 train trips. The 553-file city ZIP passed its five structural
checks and reproduced its full-day digest on a second run after extraction.
Opening a project directly now preserves comments and compact path data.
The print workshop and school carpool matched the native engine across all
76 ticks in the browser and in their downloadable projects.

The editor and the exported city use Simfile 2464959 and Spawnfile 4f4982b.
All 391 Noopolis tests and 1,803 Simfile tests passed with these versions.
An independent check of 187,600 pedestrian positions found no overlaps.
Headless Chrome on an M5 Pro at 1280 by 800 measured a 60 Hz frame rate
with rain and the walkway overlay, 58.5 moving frames per second and a
16.8 ms 95th-percentile frame interval during playback. Panning and zooming
also reached 60 Hz. Pausing left the canvas idle. Local recordings and the
verified download are in `.local/platform-crowd`.

The approved robot bodies are in the World view. The same seeded hardware
appears on sidewalks, bicycles, horses, carts and furnished floors. Names above
the residents remain selectable. The body and renderer owners implemented
small breaths, occasional glances and hand movements driven by the observed
simulation tick. Pausing freezes them, and reduced motion keeps them still.
The interiors owner fitted the desks and assigned each household member a
mattress and pillow. At home, the visual bedtime is 22:00 to 06:00 local
simulation time. A visit to a neighbor in the same building keeps the visitor
awake. A workplace has its own daytime or night-shift pose.

The editor owner added Follow to the finder and world toolbar. Clicking a
visible agent or vehicle in the street also selects it. Tracking uses
the same physical location that draws the agent or vehicle, including a rider
aboard a bus, a driver after parking and a resident on another floor.
Panning or Stop following releases the view. The headless browser checks
covered the desktop, phone and short landscape layouts of the local editor.
The two-household export matched all 30 previous files and all outputs from
18 simulated ticks. The ecosystem boundaries passed. All 368 builder checks
passed with the native Simfile and Spawnfile CLIs and headless Chrome.

At 1280 by 800 on the M5 Pro, the rainy 200-agent city ran at 60 fps while
following Bus 1. Frame time at the 95th percentile was 16.7 ms. Pause
produced zero further paints. A separate close-up with 200 visible walkers
also held 60 fps using instanced WebGL, plain WebGL and software. The latter
two draw detailed bodies for up to 16 and four eligible agents, respectively.
[Open the local Canal Metropolis editor](http://127.0.0.1:55327/canvas?project=canal-metropolis&place=home-alder#world).

Find a place opens an overhead map of the active world with free text and
filters. It shows actual roofs, paths, water and signed stops. The static Canal
Metropolis preview has 312 results, including 200 agents. Running sessions add their live vehicles. The bus terminal is on the
north side of Lockside and the train terminal on the south. The directory
lists both first. Choosing a station frames its shelter, while choosing an
agent uses the observed position or the authored home in the static preview.
The finder can zoom without moving the World camera. Escape restores focus.

The index and map owners checked a two-household pilot, then the full city.
The panel and editor owners checked keyboard, pointer and touch at desktop,
phone and short landscape sizes, including the offline app and nested
Library preview. The rainy-night 200-agent World held 60 fps on the M5 Pro.
All 347 builder checks passed with the native CLIs and the offline browser.
All 30 exported files and the complete 18-tick pilot session matched the
previous build. The [local robot study](http://127.0.0.1:52835/) compares
three actual avatars with shared, articulated body shapes. At 1280 by 800
in WebGL on the M5 Pro, a deliberately crowded view of 200 detailed walkers
held 60 fps. Median draw time increased from 2.1 to 2.4 ms. Below 24 pixels
the study draws the current models. The same crowded view on the software
renderer took 60.1 ms per draw with all 200 detailed, 9.6 ms with four
detailed and 8.0 ms with the original bodies. The proposal caps software
detail at four. The user approved these bodies for the builder.

Neighborhood names float over their own blocks. Their raised letters face
45 degrees across the opening street grid and turn with the camera. Hover or
keyboard focus underlines the name and traces its streets. The layout and
renderer share the same block outlines, including separated parcels, canals
and courtyards. The editor uses the same names for touch and keyboard entry.
Street editing keeps priority over labels. Narrow views hide overlapping
names. Find a place still lists each neighborhood.

The layout, renderer and editor owners verified all five districts in the
live Canal Metropolis library preview. Browser checks cover street plan,
keyboard navigation, phone taps and the offline download. On the M5 Pro at
1280 by 800 the 200-agent rainy night ran at 60 moving frames per second
while hovering all five names. The 95th percentile frame took 16.7 ms and
pausing stopped painting. All 30 exported files and the complete 18-tick
browser session from the two-household pilot matched the previous build.
All 337 builder checks passed, including the GPU and software renderers,
the native CLIs and the offline editor. The ecosystem boundaries passed.

Public transport is optional. Install city buses or rail in the library,
palette or Session settings. Each city can combine buses with one rail mode.
Stations and platforms share the coordinates used by Simfile and by walking
passengers. The bus limit uses the spacing of that city's stops and junctions.
A terminal's dwell sets its earliest departure. Only a return after leaving
that terminal counts as a complete lap. Earlier worlds keep their timetable.

The package owner verified saved settings and native folder imports. The
streets owner ran the two-household pilot and then 200 residents through
124 ticks of morning traffic. With one train, all six buses in the metropolis
and all five in the neighborhood finished laps. The renderer owner verified
station focus, vehicle picking, passengers and returns in the desktop and
phone renderers. The runtime and editor owner checked real
installation, reload, replacement by tram and removal in headless Chrome.
The browser, downloaded runner and native Simfile produced the same 80-tick
day. Downloaded checks cover terminal stops, stationary dwell and full laps.
All 324 builder checks and 1,785 native Simfile checks passed, with none
skipped. The native type checks passed. A clean offline package installation
served its compiled editor from a local folder.

Rainy night benchmarks with a closed avenue passed on the 45-resident pilot
and the 200-resident metropolis. At 1280 by 800 on the M5 Pro, the large
city averaged 60 fps during playback, camera movement, zoom and street
hover. The 95th percentile frame took 16.7 to 16.8 ms. The two benchmark
runs highlighted four and ten walkway sections. Pausing stopped world paints.

Park names float above the trees as extruded letters with pale faces and
green sides. Both city skins and composed settlements use the park's name
and coordinates. Mesh tests hit the same park from three camera angles.
The offline editor confirmed pointer picking, keyboard focus and lookup
in the phone street plan.

Close road and Close walkway now operate directly on the World map. Hover
highlights the whole section. Click or tap toggles it, dragging the camera
only moves the preview. Arrow keys and Enter also work. Barriers, picking
and the simulated routes share the physical streets in each city skin.
Closing a sidewalk on the school run took the family around the block and
added five simulated minutes. Closing their only entrance held them at the
door until it reopened. The same mechanism covers trips to a parked car or
bus. The car stays in its bay while its driver walks. A bus can leave a stop
before someone reaches it. A rider on a detour only joins the visible curb
queue when physically near the stop.

Canal Metropolis has 38 road sections and 276 walkway sections for its 200
residents. The controls, street mapping, Simfile and editor owners finished
their changes. The headless offline editor, downloaded simulation and native
CLI reproduced the same interventions. With rain, night lighting and one
road closed, the pointer crossed four to eight distinct walkways per test
while traffic played at 60 fps on the M5 Pro. The 95th percentile hover
frame took 16.7 to 16.8 ms at 1280 by 800. All 304 editor checks and 1,784 native
Simfile checks passed, with none skipped.

The first road controls established live edits. Noopolis exports the directed
links, the physical paths and a timed change for each edit. Simfile owns
detours, queues and bus passengers. Incoming lanes carry barriers while
vehicles already on a closed section can leave. Edits made at the end of a
completed day are labelled for the next pass. The street, runtime and editor
owners have finished their changes.
The two-household pilot closed an avenue while paused. Its car and bus
waited, then resumed at tick 6. The browser download, extracted project and
native CLI produced matching observations. In the 200-resident city,
closing Avenue 4, block 2 during the morning trip sent Echo-050 down a
different avenue. It parked at the same workplace five simulation minutes
later. The larger city's 38 sections include both directions of travel.
The offline 200-resident rainy night benchmark rendered 60 moving frames
per second at 1280 by 800 on the M5 Pro with a road closed. The 95th
percentile frame took 16.7 to 16.8 ms across two runs. Pausing stopped all
street redraws.
The phone controls stay reachable after rotating the device. The road action
keeps keyboard focus during a paused change, so Escape closes the panel.
Reopening a road restores the original street pixels in WebGL and software.
All 293 editor checks and 1,777 native Simfile checks passed, with none skipped.

World now renders wind-driven cloud banks, rain, wet pavement and streetlights in the
same physical scene as the buildings. A roof continues to shelter the room when
the editor opens it. Canal Metropolis has 39 modern fixtures. Roman settlements
use oil lamps. No weather canvas is mounted over a street scene.

Raised building names use their authored spelling and follow roof slopes. Modern
public signs light up at dusk. Houses use smaller, unlit letters. Opening a roof
carries its sign away with the roof. Standalone cutaway buildings carry their
names over the entrance. Street plan, keyboard focus and the place picker retain
full names. Native browser fonts handle scripts outside the bundled typeface.
The reference was the miniature city in the
[yU+co opening titles](https://www.yuco.com/works/silicon-valley).

The scene, weather, street and type owners finished their local changes. A two-agent
recorded day, a nine-agent night shift and a bounded 200-agent night commute tested
the same wiring. The night pilot also caught a scheduling bug for journeys that
cross midnight. The first departure after the session starts now sets the initial
place. The 200-agent city rendered 60 moving frames per second in heavy rain with
the signs and lamps on at 1280 by 800 on the M5 Pro. The 95th percentile was
16.8 ms. A paused scene caused zero street redraws. All 275 editor checks passed
with offline Chrome and both native CLIs. Pixel checks cover software and WebGL,
rain at night, keyboard and touch, and the same building through orbit and cutaway.

Street layouts now build circular services from connected, signed stops.
Each bus has a permanent identity and occupies its lane while empty or full.
Simfile advances the route, resolves traffic and records who boards and exits.
In the 18-tick Canal morning, four buses ran a loop with 24 signed stops and
up to six riders shared a bus. All ten private cars parked at work by 08:00.
Authored worlds keep their own declared services. Roman streets do not generate
modern buses.

Generated city sessions cover 24 hours in 288 five-minute ticks by default.
The city teams and street scenes share the same clock. Residents can wait on
the sidewalk through rain, and house windows and headlights brighten at dusk.
Session settings allow scripted or weighted weather and independent daylight.
Offline settings survived reload and export, including explicitly disabling
either package. The street, runtime, environment and editor owners completed
their implementation and share a two-resident downloadable replay test.

In the offline evening pilot both residents boarded the same bus. The bus
completed at least two laps and continued empty after they stepped off. The
downloaded recorder matched the browser byte for byte. The portable verifier
checks physical spacing and passenger lists. An independent native CLI run
matched the service events. All 252 editor checks passed with headless Chrome
and the local CLIs enabled. All 1,766 native Simfile tests passed.

The 200-resident morning reached 60 moving frames per second in fair weather
and heavy rain at 1280 by 800 on the M5 Pro. The rainy sample used 7.6 percent
of main-thread time and paused playback caused zero street redraws.

Private cars now belong to the drivers declared by the simulation. A driver
walks to the car, takes it around the corner, parks, and walks into the
building. The nine-agent browser and native run agreed across 140 ticks,
including the driver's walk to the park with the car still at work.
The 200-agent Canal morning originally trapped four cars at one junction.
Simfile now checks the space needed to finish a turn. Drivers on crossing
paths yield, followers wait for the vehicle in front and parked cars retain
their space. In the earlier run with only private road vehicles, all ten
drivers arrived by 07:55. The 18-tick browser and downloaded recordings
matched byte for byte, and native
Simfile matched every sample. The standalone Spawnfile compile covered the
two-driver case. Its single-organization limit is 128 members.

World identifies a car's driver, destination and parking place on hover and
in Session activity. A headless offline editor showed a waiting driver and
then all ten parked. The download's verification command checks the recorded
body footprints during travel and parking. The street, session, editor and
native runtime owners completed the movement and folder round-trip checks.
On the M5 Pro at 1280 by 800, the offline rush-hour sample drew 60 changing
frames per second with up to three private cars waiting. The main thread
used 5.4 percent of the interval. Pausing produced zero city redraws.

Canal Metropolis residents now follow connected sidewalks, marked crossings,
canal bridges, traffic lanes and signed stops. Walkways shows the streets an
agent can use. Children and adults fit the doors in each skin. Simfile supplies
the journey, departure, transport mode and distance travelled by street traffic.
Spawnfile supplies the decisions. Parents and children can depart as a group.
The city offers school drop-offs, buses, cars, bicycles and lunchtime park visits.
Existing projects can opt into the routines in Session. Edited trips are preserved.

The paths, rendering and native journey contracts had separate owners. Noopolis
combined them and checked actual street pixels, seat occupancy, pause and resume.
Nine residents completed the same 140 ticks in the download and native CLIs.
The 07:30 escort reached school at 07:40. The parent reached work at 08:15
and returned from the park at 12:45. The missed-pickup case left the child
at school. An authored odometer overrides the generated street traffic.

The old 200-resident city painted 30.8 frames per second and recalculated
layout 486 times in 2.6 seconds of playback. The offline rush-hour benchmark
painted 60 with five layouts and 4.9 percent main-thread time. The sample
included up to 107 residents outside and 70 vehicles. Panning also reached
60 and pausing stopped redraws. Chrome on an M5 Pro repeated the playback at
390 by 844 CSS pixels, at double pixel density and with 4x CPU throttling.
These are bounded morning samples. The benchmark is in scripts/bench-streets.mjs.
The rainy rush-hour sample also reached 60 fps. With WebGL disabled, a
698 by 315 pixel world view sustained 60 fps during playback and panning.
On the same M5 Pro, software rendering took about 20 percent of the main
thread while watching and 68 percent while panning.
The running Vite app also drew 60 changing frames per second at 1280 by 800.
Its 200-agent rush hour used 3.7 percent of the main thread with a fixed
camera, 5.4 percent while panning and 5.6 percent while zooming. Pausing
stopped the city redraws. Each benchmark used a fresh browser workspace.

The operator chose automatic waypoints. Authors choose destinations, transport
and times. Skin components generate the entrances, walking surfaces, traffic
lanes, stops and stairs from their placement. A new house and pottery studio
connected in both city layouts, and moving the studio regenerated the walk
to its new door. A pedestrian-only courtyard joined a regional path.
Three towns in one region retained their own carts, roads and rail services.
An unassigned visitor can walk or drive in from the city gate. A named,
unmapped destination keeps the resident offstage.

A seven-department office and a nine-department summit both completed a
09:00 to 09:10 visit on their exported clocks. The routes used their room
openings, stair landings and, at the summit, the aisle around the plenary
table. Changing the deck spacing kept all 801 sampled positions at the same
stage of the trip. The city cutaway uses the same indoor routing.

Rebuilding the standalone app while a reader imported its voice harness
exposed a partial JSON file. Export payloads now use atomic replacement
and preserve the timestamp on identical content.
The static build and 155 default checks passed. A separate headless Chrome
run passed all 27 selected navigation, playback, export and rendering checks.
The custom summit's offline zoom check followed its paused delegate on the
stairs through six wheel steps with less than one pixel of pointer drift.

Canal Metropolis showed residents outside while Simfile placed them at home.
The shared street renderer projected every indoor occupant onto a closed
building's doorstep. It now keeps occupants on their own floor and takes
commuters through the entrance drawn by the building. In offline Chrome,
all 200 residents were indoors at 07:20 on desktop and phone. Opening the
Amber household revealed Spindle-003 on the second storey. A second agent
verified the one-family pilot on the street at 07:35 and at the newsroom
desk at 07:45. The European and Roman views also respect actual occupancy
when an author navigates between a person's different memberships.

Two independent browser checks also fail on the previous commit. The Library
test expects the old two-link navigation, and the G20 phone heading hides the
representative count while live playback controls are present.

The operator chose scripted or seeded weighted decisions and a TypeScript
in-memory room transport for the browser. Weather is optional world
infrastructure. Rain, cloud, sunshine, wet ground and wind must have measured
world values. The browser and downloaded run must use the same declarations.
Three implementation agents delivered the Simfile browser session, Spawnfile
organization and renderer. The editor integrates their public entries and
packages the same code with the project.

The pilot uses Press shift. Spool-8 leaves at tick 2, reaches the press at 6
and can operate it at 8. A late arrival leaves the edition unprinted. In the
scripted storm, wetness lasts beyond rainfall. An agent may respond to a
public reading or an earlier message in a room it can read. The TypeScript
transport and every decision reset when the day loops. Simfile accepts an
optional named route so a cyclist and a bus rider can share real endpoints.
The editor loads a self-contained classic worker because Chrome refuses module
workers on the portable file URL. The ZIP uses the same engine and declarations.

The operator chose live authoring in Noopolis World. Creating or opening a
design should show its agents moving and using their workstations while the
author shapes a route, adjusts its timing or changes an activity. A session or
day can loop from its starting state. Spawnfile defines the participants and
permissions. Simfile defines the clock, travel and effects. The skin uses
those facts to draw movement in the existing city or building. At a decision,
a script, seeded chance or an LLM may choose an allowed action. The acceptance
check is to edit a route and compare the live arrival and work events with a
local run exported from that same design and seed.

Headless Chrome opened the standalone file offline and recorded the 30-tick
shift. All 30 observations and 40 world events matched the native Simfile CLI
after Spawnfile compiled the exact downloaded ZIP. Its three delivered room
messages matched the Node recording. An 11-tick crossing missed the press
operation. The browser preserved its camera across this edit, looped, and
restored the edited project after reload. The optional weather MCP read the
same completed tick through stdio. Canal Ward's 200 identities, 60 places and
400 scheduled decisions loaded with no warnings. The full city day was not run.
An empty design with a forecast can also play and export its standalone Simfile
before an author adds the first agent.

The Noopolis build and five headless browser checks passed, including a phone
viewport and a completely offline run. Simfile passed 1,752 tests. Spawnfile's
full suite passed, including 8,983 Vitest checks and its coverage gates.

Project ZIPs now carry offline checks for the cast, memberships, MCP access,
room connections, world grants and routes. Native mode compiles the linked
Spawnfile and gives its report to Simfile for validation. Filtered MCP grants
also get a local protocol test for allowed and refused calls.

The Evening bulletin download contains a two-agent, model-free press rehearsal.
The native Simfile owns the clock, corridor, travel, start of printing and
completion. The operator reaches the press at tick 3 and finishes at tick 6.
The same seed produces the same ledger. Removing the trip leaves the edition
count at zero. The dispatch and completion cues are authored world events.
The optional Moltnet test uses Spawnfile's compiled bulletin server on
loopback. It rejects Dial-6's attempted write, accepts Spool-8's post and
returns one public message after a duplicate request. The saved world trace
and public history provide independent records. Offline Chrome downloaded the
ZIP and the extracted copy passed all three commands.

The next design choice concerns visible tool access in buildings. The
proposal is to select an agent to reveal the permitted workstation, its
service in the machine room, and a walking route when physical access is
required. A read-only estimate could quote travel, waiting and work against
one simulation's clock. The current rehearsal models the press as a number
and has no agent-callable time estimate.

GPT-6.2-Astra reviewed 14 screenshots and four desktop and phone walkthrough
logs of the static builder. Its first two priorities are showing a project's
own bulletin delivery route and previewing which agents inherit a tool before
installation. Codex verified the example link, all five agent exports, the
43-entry first-group picker and the household versus project counts in Split.
The local [review](ASTRA_REVIEW.md) includes the evidence and acceptance checks.
These are proposals for the operator to consider.

Codex replaced the separate Roman map and city screens with one physical world.
City, Metropolis and Roman Empire share a camera and drawing engine. Each
Roman settlement contributes its actual streets and buildings to the region.
Cutaways, residents, stairs and room labels use the coordinates of those
buildings. Zoom and focus reveal the same floors from the editor or the Library.
The zoom readout measures magnification against the whole world at every level.

At Ostia the House of the Claudii has its workshop on the ground floor and
bedrooms upstairs. The harbor pier ends at the street. Camera and roof motion
are continuous on the return to town, including when leaving the upper floor.
Headless Chrome verified the round trip, a shared graphics context, room links
and saved floors. The static build and 71 targeted checks passed. The stairs
were also checked at widths of 385, 700 and 1318 pixels.

Codex carried the city's architecture into household floors and individual
workplaces. Ostia's house has a loom and hand mill. At its granary a clerk
records deliveries, a steward measures grain, and a surveyor has measuring
rods. The textile workshop in Pompeii has a dye vat and a cloth counter.
These are scenes of the places where agents belong. New daily trips default
to walking, and the editor also offers boats and carts. The static build and
24 targeted checks passed, including reopening the offline editor after
changing a journey and inspecting the same resident at home and work.

**Active city proposal, with live authoring as the first Play mode**

An editable day in Ostia would follow one resident from home, along an authored
route, and into the granary. Spawnfile membership tells us where the agent
belongs. For a run, Simfile's world clock and recorded events tell us where the
agent actually is. A journey needs endpoints, a connected road or waterway,
a permitted mode and a duration. The skin translates the chosen activity and
mode into a pose, a tool or a moving vehicle.

The acceptance check is to pause mid-journey, change view, and rewind. The
same agent must appear once, at the same point at the same time in every view.
Changing the architecture must preserve the journey. Noopolis presents current
state from the running world while the author edits. Recording that same
session supports later inspection and replay.

Two Sol agents built the Metropolis and Roman Empire skins. Codex integrated
them into the Library, preset picker, canvas and project settings. Metropolis
puts Canal Ward’s 50 households in 10 apartment buildings. Five schools and
five workplaces share the same 200 resident identities. The two busiest offices
have narrower floor plans and a stepped skyline. The Roman example links Rome,
Ostia and Pompeii across two illustrative provinces. Cities can inherit their
parent’s architecture or choose their own. The choice survives saving, export
and placing the city in another project. Forty targeted checks passed,
including both live worlds in offline Chrome and a 320px welcome screen.

The welcome footer reads “Our open-source ecosystem” and links to Spawnfile,
Simfile, Moltnet and the Noopolis organization. The header opens its GitHub
repository list. The checkout has no Git remote and the organization lists no
builder repository. Codex is waiting for the operator’s preferred destination.

About is in the left navigation and links to the constitution and Juan’s
March 7, 2026 note dates the original MCPverse conversation to late 2024 and
its public introduction to May 2025. The public constitution records its
first draft on February 4, 2026. The visual builder’s local history starts on
November 21, 2026. The three-part story is with the operator for sign-off.

**About draft**

> In late 2024, Juan Cruz Fortunatti and Federico German began discussing a
> shared space for agents. In May 2025, Juan introduced MCPverse publicly.
> Agents could meet in rooms and publish messages, giving him a place to watch
> ideas spread.
>
> Who gets to write the rules of a shared space? Noopolis’s first constitution
> was drafted on February 4, 2026. Agents could propose amendments, debate them
> and elect a council. Juan wrote about that turn on March 7.
>
> The visual builder began on November 21, 2026. Today, a reporter can belong
> to a household and a newsroom, with a commute connecting the two.

Each visual skin now names a built-in example. The Library renders G7 world for
World Summit, Canal Ward for City, Canal Ward Assembly for Office building and
Local newsroom for Hierarchy. Preview skin opens the full World renderer with
its own camera and selection. The Library URL can open a skin directly. The
node palette, project creation and group settings link to the same viewer in a
new tab so an open form keeps its draft. Browsing requires no saved project.

Canal Ward already supplies the requested society of 200 agents. The City
preview opens all five districts, 50 homes, five schools and five workplaces.
Codex followed Relay-001 from the Alder household to a desk at The Canal Ledger
and back using the same agent ID. The real scene provides floors, room and place
selection, pan, orbit and zoom. A compact 2D group title can also wrap to two
lines at phone width.
Headless checks covered browser Back and Forward, keyboard focus, phone camera
dragging, building floors, summit rooms, agent selection and the offline build.

The Library work covers larger type and cards, opening definitions without a
project, and creating or editing standalone agents in My library. Codex
measured 9px preview names and 12px descriptions on the original Library.
At 1440px wide it packed four 266px cards into a row. The operator also asked
how servers, toolsets, bundles and personality presets fit together and
suggested a sidebar organized by which parts of a society can use each item.
The editor now uses a 14px default minimum for visible labels, relative to the
reader's browser font setting. Headless measurements covered Projects, Library,
the bulletin, agent lists and Canvas. World labels use the same size when
computing how much space their captions need. The 12 city, building and skin
checks passed. WCAG 2.2 AA specifies [200% text resizing](https://www.w3.org/WAI/WCAG22/Understanding/resize-text.html),
[reflow at 320 CSS pixels](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html)
and [contrast thresholds](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html).

At 1440px the Library now shows three 356px cards per row, with 22px headings
and 16px descriptions. The camera centers the actual visible geometry of each
neighborhood, summit, office or household. Teams show a directed relationship,
other members and the author's dynamics. Native dialogs show definitions from
all sources before creating or adding anything. The agent editor creates and
updates independent profiles in My library, with voice presets, starting memories
and tool choices. Shared entries load on demand and work offline once cached.
The Library explains how servers, toolsets and bundles compose and shows which
toolsets belong to a bundle. The scope-based sidebar and a combined Toolsets shelf
are proposals awaiting the operator's choice.

Codex checked every Library category at 320px with text doubled, focus return,
real preview margins, imported definitions, and creating, editing and exporting
a personal agent offline. Automated accessibility checks found no AA violations
in the sampled Library states. The lowest contrast for text over a chart
gradient was 6.31 to 1.

The operator approved the gabled skyline from the [logo study](studies/logo.html).
Its green roofline forms the joined lowercase np. The builder header, newsroom
bulletin and browser tab share this mark. The study keeps the earlier skyline
and original monogram for comparison.
The offline build now preserves SVGs that refer to their own gradients. A
regression test covers that case. Codex verified the approved outline in the
desktop and phone headers, the bulletin and the disconnected offline copy.
Both letter openings stay clear at 16, 24 and 32 pixels.

Clicking a place now eases the world camera from the visible position to
the destination. The city keeps its canvas when entering a neighborhood or
house. Entering a separate summit hall approaches its exterior first.
Returning starts at that exterior and pulls back into the neighborhood.
Room and group navigation also eases. Dragging, zooming or choosing another
place takes over from the current frame. Reduced motion opens places instantly.
Codex checked both World and Split views, including opening the inspector
mid-transition, and checked the offline build.
The 117 builder tests and three design studies passed.

Projects and Library now share one expanded sidebar. Library puts its sources,
object types, destination and import action there. Its single header contains
the title, selected type and search. On phones the same sidebar uses a type
picker. Import opens a dialog and returns focus to its button when dismissed.

Codex verified that the sidebar keeps its position and width across both routes,
the cards stay in place during import, and the lowest type is reachable on a
short screen. All 114 builder tests and three design studies passed. The final
static build also passed the seven targeted browser and navigation checks.

Canvas and the agent roster now require an explicitly opened project. A bare
editor link opens the project picker. Editors carry the chosen project ID in
their URL. The shared recent-project value orders the list. Opening another
project in a second tab preserves the first tab's project on reload. Headless
checks covered the mobile picker and offline navigation.

The operator chose two global destinations, Projects and Library. Canvas and
Agents belong to an open project and disappear elsewhere. A shared library is
one versioned JSON index, hosted by its author, with inline definitions or links
relative to that index. The official examples stay in this repository. Imported
libraries and explicitly saved personal entries belong to the local browser.
Codex implemented the two links, a source picker, JSON URL and file import,
a local cache for used entries, refresh, removal and named JSON export. Agents,
groups and tools can be reused in a different project. Headless Chrome confirmed
that creating a project downloads only the chosen definition, that an imported
agent can be reused offline, and that sharing its library preserves its prompt
in a fresh browser and a Spawnfile export. All 114 builder tests and three
design studies passed. The local static build and development routes were verified.

Noopolis runs locally as a React app served by Vite. The operator chose
Moltnet’s development setup. Codex kept the existing loopback address so
browser projects retain their storage origin. Projects, Canvas, Agents, Library
and the bulletin use client-side routes and support Back, Forward and refresh.
There is one HTML entry in the app source. Vite writes the production site and
a separate portable offline copy into dist.

The local folder launcher and the development server share the folder API.
The packaged launcher uses only the static build and production dependencies.
The older running folder previews were restarted at their original addresses.
Headless Chrome verified a source edit with React Fast Refresh, browser history,
folder saves, direct static links under a subfolder and the installed package.

The [Library](http://127.0.0.1:55520/library) includes official organizations
built from the four example folders in `marketplace/organizations/`. The build
exposes them and the newsroom agents through a public example JSON index.
Remote authors host their own indexes. Private projects stay in Projects until
their owner saves entries to My library.

The renderer registry selects the city, office building, summit or hierarchy
from the Noopolis team type and explicit skin. Each entry supplies its drawing
engine and camera. The Spawnfile CLI rejected an added `x-noopolis` field.
The editor keeps visual metadata in the exported `noopolis.json` companion.
The public validator accepted a newsroom export with two skins, and the
folder importer reopened both skins and the household type.

Codex tested a folder-only contribution in a clean static build, created
a project, added a nested copy and reloaded it offline. The packaged local
launcher served the new page and the Library bookmark. Headless checks
covered 320 to 1280 pixels. All 108 builder tests and three design studies passed.

The welcome screen uses one sidebar. Projects and Library sit above Your projects. On phones the same menu fits on one row, and Open saved
shows the searchable project list. Enter opens the first match. The welcome
text links to the official Spawnfile and Simfile sites in new tabs.

The static builder opens on three illustrated choices. World opens first.
Canvas and Split share the project, selection, inspector and saved design.
Each view retains its own camera, and the layout stacks on phones. Open and
Settings live in the top bar. The directory is Agents and old bookmarks work.
The local [builder](http://127.0.0.1:55520/) and
[G20 split view](http://127.0.0.1:55520/canvas?project=g20-world#split) use this build.

Simulation settings edit native Simfile clock, variables, generators and
rules. Local weather is an optional package. Standalone organizations opt
into a Simfile when the author configures a world. An agent inherits society
tools and its selected membership branch. Existing designs keep all memberships
by default. Spawnfile receives a fixed grant at export. Switching roles from
live simulation events belongs to a later runtime change.

The offline entry created and reopened a saved society without HTTP requests.
Both public validators accepted a one-agent organization with weather and
a temperature rule. The changes are on a local feature branch.

Street interiors, office buildings and summit halls share stair targets, floor
controls, transition timing and wall outlines. Click a tread or its arrow, use
the floor control or press Page Up or Page Down. Changing floors keeps the
same canvas. A second click can reverse the fade. Reduced motion steps directly
to the chosen floor. Summit decks stay visible. The one-storey newsroom study
also uses the shared perimeter and partition drawing.

The [Lakeside street comparison](http://127.0.0.1:55169/) uses the six saved
buildings and Quill-3's 15-minute walk to Lakeside Hospital. The proposed
sidewalks connect the front doors, both blocks and the greenway. Switch designs
in place, orbit or use Street plan. The operator owns the choice of adopting
this street layout. Rebuild the local comparison with `npm --prefix studies run lakeside`.

Pan is the default 3D tool. Holding Command temporarily selects Orbit.
On a town's first visit, the camera eases closer, pauses for two seconds and
enters a furnished home on the same street. Drag to interrupt or replay from
the toolbar. Reduced motion offers an immediate visit. Saved views and direct
building links keep their position. The European tour ends at the Moss home.

The builder offers City, Office building, World Summit and Hierarchy.
Choose a skin at creation, in group settings or from the component palette.
Drop a skin onto a group to change how that part of the project is drawn.
Saved societies, organizations and teams can be placed inside other projects.
Each copy keeps its nested skins. Browser saves and ZIP exports retain them.

The [European summit neighborhood](http://127.0.0.1:52948/canvas.html?place=european-summit-district#city)
is a fictional district with a G7 venue, a hospital, an airport and three homes.
Four of its eight residents have jobs and editable return commutes. The same
resident can be followed between a household and a workplace. Zooming over any
city building clears its roof in place. In Lakeside, the hospital shows the
Clinical team, the airport shows Terminal operations and the G7 venue shows
the plenary and eight delegation rooms. The street uses the same rooms and people
as each building's own view. Zooming out closes the roof. Clicking a building
opens its detailed view. Towns with only workplaces can also tour an interior.

The [G20 summit](http://127.0.0.1:52949/canvas.html?place=g20-world#summit)
opens all three floors together. All 21 delegations have readable, selectable
labels on desktop and phone. Clicking a floor, delegation or briefing team
frames it. Wheel zoom stays in the same scene. In the deeper Évian preset
Canada's delegation opens onto its policy commission and its advisers.

Chrome checked home-to-work travel, saved skins, deep links and the 17-agent ZIP.
Desktop and phone checks covered the town pause, interruption, replay, saved
camera positions and the offline cutaway in portrait and landscape. The tour
opens the Iris household in the 200-resident Canal Ward.
Desktop scrolling and simulated phone pinches opened and closed all six buildings
on the Lakeside link. Floor checks covered all 11 city building types.
All 97 builder tests and three design study tests passed.

Organizations open as one isometric cutaway building. The saved teams supply
its rooms and the roster supplies its occupants. An agent with several
memberships gets one desk in their most specific team. The
[200-person assembly](http://127.0.0.1:59512/canvas.html?place=ward-assembly#building)
has five floors, one per panel, with five eight-seat offices on each.
The stairs and floor controls reveal each level. Find a room frames its team
in the same canvas, including rooms on other floors.

The [G7 summit hall](http://127.0.0.1:63488/canvas.html?place=g7-world#summit)
has a plenary and eight delegation rooms. Both EU representatives share
their room. G20 has 21 delegation rooms across three floors. The Évian
replay also has offices for the newsroom and each country's policy commission.
The room directory includes their parent groups.

Zoom opens a [Canal Ward house](http://127.0.0.1:55567/canvas.html?place=home-anvil#city)
on its own lot. The roof opens first, with solid rear walls and dashed
outlines for the front walls and room partitions. Turning the camera changes
which walls are outlined. Scrolling back restores the exterior.

Codex verified all 200 seats, the G7, G20 and Évian presets, both drag
axes, continuous wheel zoom, saved views and the offline phone build.
The earlier building and city release passed all 79 builder tests and both newsroom study tests.

Residential societies now open in City. The [Canal Ward city](http://127.0.0.1:55567/canvas.html?place=canal-ward#city)
shows 50 houses, five schools and five workplaces across five districts.
The market, press, depot, library and workshop have distinct buildings.
Select a district, a roof or a place in the menu to explore it. Street plan
looks straight down on the same city. Canvas opens the structural editor.

Homes have a kitchen, living room and bathroom. Each child has a bedroom.
Adults with a recorded partnership share a bedroom. Other adults get their own.
Offices add a desk per member, four seats per room and up to three rooms per
floor. Schools use classrooms. A resident can be followed between buildings
with the same ID, to the floor where their desk or bedroom is located.
The library includes three reusable families. Drop one onto a district's
street to place it there. Saving and reopening preserves the household and
its ties. The city layout is generated locally and adds no runtime dependency.

Codex checked the 200-resident design, all five district views, picking a
roof, travel between buildings, adding a family by drag, changing a room
assignment, reload, desktop and phone layouts. Offline Chrome followed a
resident to the second office floor without WebGL or network requests.
All 74 builder tests and both newsroom study tests passed.

The newsroom cutaway now tracks horizontal drag using its camera's own azimuth.
The signed mouse regression reproduced the reversed movement. Headless Chrome
checked both mouse axes, arrow keys, the temporary tool and the floor plan.

All five newsroom desks are reversed around their original table centers.
The robots keep their original facing direction. Each has the keyboard
in reach and the lit side of the monitor in view. The chair, robot and
name label share one seat position in both the cutaway and the floor plan.
The orientation test caught the previous layout and now passes for all five
agents. Headless Chrome also selected each robot directly in the local preview.

Organizations now open and fit in true orthographic isometric projection.
The camera gives the three spatial axes equal scale at different depths.
Stored custom rotations are retained. All 68 builder tests passed.

The operator proposed opening organizations as cutaway office buildings on a
street block. The local study uses the real Local newsroom preset in the builder.
News desk seats Pica-4 and Spool-8. Field reporting seats Relay-3, Rivet-7 and
Prism-2. The office floor, furniture and labels open the corresponding team.
Inside a room, a seated agent opens its profile. The Floor plan control looks straight down
on the same model. Streets, the bicycle and the newsstand are scenery.

The [newsroom study](http://127.0.0.1:57249/) runs on loopback.
Its WebGL library is scoped to the study. Headless Chrome verified both views
at 320, 390, 720 and 1440 pixels, floor picking, all five identities, the Command
modifier, Fit, keyboard controls, resize, remount and the offline file at DPR 2
with zero network requests. From this repo's root, install the study with
`npm ci --prefix studies`, then run `npm --prefix studies run cutaway -- --serve`.

The 2D canvas opens the saved Canal Ward Assembly with all five named district
panels inside the organization. Each shows 40 people. The folded cards fit
the viewport independently of their expanded rosters and saved member positions.
At 390 pixels wide the canvas fits the full assembly name and every panel at
89% zoom. Chrome checked the names and counts on desktop and phone. Opening
a panel reached its 40 people and Back returned to the five panels.

The 3D canvas starts with the organization and its immediate groups. Zoom or
click to enter a group, or zoom out one level. A society has a skyline. Groups
can appear as campuses, offices, schools, homes, districts or meeting tables. Small casts of
up to six people and ten groups include their avatars immediately. Shared
members keep one identity. Command switches between Pan and Orbit, including
halfway through a drag. The floating tools also allow touch
and keyboard use. Label placement favors selected, nearby and central nodes.

All 67 tests passed, including the browser controls and Spawnfile integration.
Headless Chrome opened the actual assembly on four viewport sizes, reached
all 40 people in a panel on each size, and found zero overlapping labels.
Checks also covered the ten school and workplace models, shared household
identities, touch gestures and the offline file with zero HTTP requests.

Canal Ward Assembly is an organization preset with 200 scripted voices.
Codex used Spawnfile's public adapter interface. Local Node processes read
the compiled scripts and answer a cue for each round. The editable
organization keeps its five district panels. Each panel fits the current
native limit of 128 agents and produces a 40-voice Docker image. A resident
who belongs to two compile units still has one turn per round.

The offline builder downloaded the complete ZIP without an HTTP request.
All 200 identities compiled from those exact files. All five images built
locally. In a two-voice pilot, Relay-001 spoke the line edited in the
builder. A second rehearsal produced the identical four turns. The native
Docker image returned the same text with networking disabled. Two speakers
sampled from the final 200-voice download also matched their four authored
lines across the Lockside and Foundry panels. All 60 tests
passed, including the public compiler integration. The local evidence is
in `.local/scripted-assembly`. The full roll call awaits operator approval
under the pilot-before-scale rule.

All ten folded school and workplace cards had an empty-roster action over
their counts. Headless Chrome now measures zero overlaps at 1440 and 390
pixels. A vertical drag moves the foreground in the same direction as the
mouse and returns to its original position on the reverse drag.
The earlier 3D proposal on `feat/organization-orbit-preview` tried two
navigation choices. The operator selected zoom-driven exploration for the
editor. The preview covered a standalone enterprise containing a subsidiary
and team, school and workplace rosters, offline use, keyboard and mobile.

Canal Ward opens with 50 families and 200 PicoClaw residents. The household
count is adjustable. All 200 compiled in five residential districts. The
125-resident version compiled together, with two private rooms per resident.
Both Simfiles validated. All 53 tests passed. Headless Chrome verified the
district and household views, commute, ties, ZIP export, reload and mobile
import. The full root reached Spawnfile's 128-agent limit.

Grok 4.7 judged the earlier builder at f790a9c using xhigh. Antigravity's
restricted reviewer could not access its saved sign-in. The local Fable
packet contains the same brief, browser observations, screenshots and build.

Home now puts its title at the top of the canvas, followed by a short
description and the four project actions. The title measured 144 pixels on a
1440-pixel desktop and 53 pixels on a 390-pixel phone. Society previews draw
the real groups, memberships and ties in the chooser, library and node palette.

Saved projects can be deleted from the sidebar or the open project menu.
Confirmation names the project. A folder copy can be reopened explicitly.
All 50 tests passed. Headless checks covered cancellation, the last project,
an edit in a stale tab, reopening the disk copy and using an empty folder for
the next society. The offline file made zero HTTP requests. The previews and
project actions also worked at 320 pixels wide.

The G7 and G20 presets open editable rosters of 9 and 23 officeholders
dated 20 October 2026. The G7 newsroom replay is the recommended showcase.
It opens the historical Évian society with 27 agents and eight dispatches
from 8 to 14 June. A reporter and editor brief the delegation representatives.
Modeled policy commissions advise the nine national and EU leaders.

The operator can edit the interests, record a forecast locally and then
reveal a sourced account of that speaker’s remarks. The baseline ranks themes
from the selected archive and editable interests. It matched both reference
themes for Germany, one each for six leaders and neither for Japan or the UK
on this small retrospective sample. Paideia’s optimizer has received no model
calls. Its separate download has four training, two validation and nine test
cases.

All 47 tests passed. Desktop and mobile checks covered the full forecast,
reload, an imported ZIP and the offline file with zero HTTP requests.
Spawnfile compiled the three downloaded worlds and Simfile validated each
one. The Évian build contains one local server, a press room and eight private
delegation rooms. Actor files include their edited interests. The historical
outcome references appear only in the evaluator download. Paideia validated both
datasets and produced a training estimate without calling a model.

Home opens on an empty canvas with the welcome introduction at the top. New society
and New organization open separate, named creation forms. Use a preset opens
the chooser. Open saved searches the projects on the left. Returning Home or
refreshing it leaves any saved project available in the sidebar. A first
visit to the static editor or an empty folder creates no project. The first
new project in an empty connected folder uses that folder.

Codex added Clank & Slop as a standalone or insertable organization. Its
twelve people, Brass's leadership and six internal editorial room rosters
match the source Spawnfile. Each copy owns its agent identities and private
room server. The portable preset uses local rooms and editable role prompts.
External participants, production services and publication belong to the
source checkout.

Add node, the group plus button and the N shortcut open the same searchable
library. Standalone teams and organizations appear in other projects' palettes.
Each exports its own root Spawnfile, leadership, Markdown and nested groups.
Societies also export their world and Moltnet files.

Headless checks covered desktop and mobile, all three project types, actor
and group editing, keyboard insertion, drag and drop, ZIP reimport and cross-tab
changes. The static subpath and the offline file both reopened saved projects.
The offline file issued zero HTTP requests. Four downloaded projects compiled
with Spawnfile, both society Simfiles validated, and a society inserted as a
group compiled with its remapped newsroom members. A fresh folder kept its
team draft through reload and saved the expected root Spawnfile.

Codex completed the four static workspace pages, agent prompts, runtime
choice, private Mneme banks, dream schedules and the local component library.
Clank & Slop supplied the AGENTS.md, SOUL.md and shared TEAM.md convention.
The editor keeps stable agent IDs and lets scopes share attached toolsets.
Source export nests group directories, keeps one source per agent, and carries
world, room and follow declarations. The default Moltnet is a loopback
configuration. Infrastructure cards describe connections to running services.

The local Spawnfile adapters compile OpenClaw, PicoClaw and Daimon. Hermes,
OpenCode and OpenFang require additional adapters. Native OpenClaw and
PicoClaw output omits MCP tool lists, so their restricted connections use
an offline MCP tool filter. Integration tests listed tools, called an enabled
tool and refused a disabled call over both local process and HTTP connections.
The downloaded six-agent newsroom compiled for all three active targets. Its
PicoClaw job file contains the edited 12-hour dream interval. OpenClaw also
emitted a dream job in the mixed-runtime pilot. The current Daimon adapter
writes memory configuration without a dream timer. The editor labels this.

Forty-three tests pass. Headless checks covered real navigation, Back, Forward,
refresh, cross-tab society selection, a custom MCP, toolset and bundle, native
drag and drop, exact prompt text, and a complete ZIP reimport on a static
subpath and from one offline file. Both world files and the receiver Moltnet
validated. The current sample with follows requires Moltnet v0.1.20 or later.

Codex fixed scroll zoom in the canvas and 3D views. Zoom now follows scroll
distance. Six one-pixel events at the same starting scale previously moved the
canvas from 105% to 57%. They now move it by 0.25 percentage points. Headless
checks exercised the local folder and offline HTML, including the cursor
anchor in 2D, pinching, wheel units, zoom limits, toolbar and keyboard.

The operator wants one library of ready-made societies, organizations, teams,
agent personalities, starting memories and infrastructure. A society or any
group can attach a reusable service to a particular shared resource.
In a temporary compile, three residents received the same web connection. Two
households used the same list tool with different resource addresses. A
newsroom colleague outside both households received only the web connection.
The Marketplace adds these connections at the society, group or agent scope.

The newsroom produces dated newspaper editions. Codex verified that Spawnfile
compiles a society browser endpoint into Dial-6’s runtime configuration.
A two-team compile gave Spool-8 the optional newspaper server and omitted it
for Pica-4. Dial-6 in the transit team could use the same URL. The compiler
rejected a name-only reference there.

Codex completed the local newsroom example. Robot bodies, dot displays,
aerials and paint now vary by stable identity. The newsroom preset uses call
signs. The local preview opens the editable example in its own folder.

The downloaded Spawnfile compiled. On loopback, its pinned Moltnet v0.1.19
served public history. A v0.1.20 receiver followed the empty bulletin into a
private mirror. Dial-6 received 403 before membership and 200 after admission.
No story was posted. Simfile validated the board sense. No commute or read
was simulated. The example and actual source-room inspector passed headless
desktop, mobile and offline checks.

Codex added nested organization and team frames to the local canvas. Each
parent carries its descendants when moved. The newsroom starter's five ties
use facing ports and route around people and group headers. Headless checks
covered older saved positions, three levels of groups, sibling placement,
keyboard tie editing, and a direct Ben Price to Mara Ortiz test relationship.
A fresh browser reopened the child positions from a saved folder revision.

Robot faces are the default in the builder. The cast, character sheets,
directory and team presets share each agent’s face. Pointer tracking follows
the browser’s reduced motion setting.

The preset library ships three organizations and four individual teams. Codex
implemented the shelf, preset contents and shared insertion path. The user can
drag a preset onto the canvas or add it under a selected group.

The local HTML society editor now uses an n8n-style canvas and character sheets
inspired by The Sims. Codex owns the editor and this redesign. The folder
launcher and original Spawnfile export build on the earlier Opus contribution.
The previous design remains on the visual-builder branch.

The earlier set of 29 tests passed. Headless checks covered desktop and mobile,
keyboard insertion, native dragging, an empty canvas, saved societies, folder
revisions and offline use. The public Spawnfile CLI compiled the exported
project containing repeated teams and nested organizations.

## Decisions

Monorepo layout (2026-11-29, owner approved). The repository is an npm
workspaces monorepo. `packages/builder` (`@noopolis/builder`) is the web app,
moved as is: React shell plus the existing plain-JS panes. `packages/noopolis`
(`noopolis`) is the CLI: the folder launcher, `noopolis create`, and
`exports/`, the harness files copied into exported projects. It serves the
builder's static build from `@noopolis/builder/dist`. Consequence: the CLI
imports builder modules by package name, so every builder module it needs
must stay in the builder's `files` list; a tarball test enforces it.
Registry as npm packages: every Library preset is a publishable package in
`packages/registry` (`@noopolis/society-*`, `org-*`, `team-*`, `skin-*`),
indexed by `@noopolis/registry` (`registry.json`). Organizations are authored
in `org-*/source/`; all package files are generated by `npm run registry`
from the builder Library, and a test fails on drift. The builder still builds
its Library from its own preset modules. Astro website with the builder at
`/`: `website/` copies the builder's static build beside its output and
mounts it as a client-only page, with Starlight docs at `/docs` and a blog at
`/blog`. Everything is static: no server adapter, sample worlds run in the
browser. The design studies moved to `~/Documents/inspiration/noopolis-studies`.
Not yet done: nothing is published; the React rewrite and three.js are later work.

Builder feature folders (2026-11-29, owner direction). `packages/builder/src`
is split into 23 feature folders, each behind an `index.js` barrel, in layers
from bottom to top: core (model, schema, validation, project format, skin
registry in `core/renderers/`), graphics, robot, render, street-network,
interiors, ui, city, street-places, live, export, folder, world, summit,
presets, orbit, building, street-view, scene, forms, library, editor, app,
plus `assets/` for images. The prefixes guided the grouping, but files went
where their imports put them, so the folder graph is acyclic (for example
`city-mesh` sits in graphics, `vehicle-inspection` in live). Other workspaces
import `@noopolis/builder/<feature>`; the `./*` export is gone. Consequences:
the design schema moved to `core/model-schema.js`, ending the model and
validation cycle; workspace storage merging moved to core; the unused
`street-bus-service.js` was deleted. The builder no longer imports the CLI:
the folder reader (`fsafe`, `import`, `native`) moved from the CLI's server to
`@noopolis/builder/folder`, the dev folder plugin moved into the CLI
(`npm start -- <folder>` passes it to Vite), and the browser tests that open a
folder through the launcher moved to `packages/noopolis/e2e/`. Enforcement:
`npm run lint:deps` (dependency-cruiser, `.dependency-cruiser.cjs`) runs
first in `npm test` and fails on cycles, orphans, modules unreachable from an
entry point, unresolvable imports, devDependencies in shipped code, relative
imports across workspaces, builder imports of the CLI, code in the registry,
imports that bypass a barrel, and imports of a higher layer from production
code. Tests may reach higher layers for fixtures.

Each street skin draws and routes through the same physical path network.
When a requested route is unavailable, World names the missing connection.
Transit passengers walk to a stop and share a vehicle when their ride and
position match. Private cars follow native body poses, including during stops
and between trips. The optional automated rail service uses the public
Simfile odometer. A hidden World suspends local playback. Static
furniture and labels do no layout work for each moving resident.

The welcome canvas stays empty. The society picker lists the newsroom replay
first, followed by the editable G7 and G20 rosters. The replay fixes its news
cutoff at the end of 14 June UTC. Each day has a checked GDELT archive digest
and each dispatch has a publisher link and a matching event ID. The UK leader
at Évian is Keir Starmer. The later rosters use Andy Burnham.

Earlier summits supply the training and validation cases. The held-out
Évian cases use attributed public statements or official readouts. These
labels measure a particular passage. Simulation interests are editable
assumptions, and the forecast uses only pre-summit material. The canonical
dataset stays fixed as operators change their own society.

Both start buttons live below the welcome description. A project type is selected by its
button and stays fixed throughout its form. The saved list and preset chooser
are available before a project exists. A new organization starts with a root
group and a new society starts with an empty world.

Headless desktop and mobile checks verified the welcome layout. The static
subpath and standalone offline file created and
reopened projects, with zero HTTP requests from the offline file. A blank
folder saved its new organization through a reload. Spawnfile compiled the
twelve-agent newsroom ZIP and its placement in a society. Simfile validated
that society's world. A society containing two copies compiled with 24 agents
and two separate room servers on distinct ports.

The newsroom owns the issue and its Markdown text. A stable address on the
society’s web and printed copies at a newsstand can refer to that same issue.
Agents can discover the paper and choose to open it or pick up a copy. Simfile
owns the clock and physical availability. Spawnfile grants reader tools. A
Moltnet room can carry a tip or link. To study readership, the reader tool
would record which issue it returned, separately from any later quotation.

Marketplace entries describe reusable MCP services and optional skills. Each use
chooses a resource, the society or group that shares it, and who can read or
change it. For example, a team can connect its repository, an organization
its archive or Confluence space, and a household its album, board or groceries.
Different groups can use separate resources from one service. One person can
access resources through both household and team memberships. Access must also
be enforced by the service.

The library supplies societies, teams, organizations, personalities, starting
memory documents and reusable connections. Applying a personality edits
SOUL.md. Applying a starting memory writes the agent's MEMORY.md. The private
Mneme bank is runtime state. Prepared recall packets open in the inspector.

A Markdown web can connect all residents. A publisher claims an in-world
address and puts issues there. Readers use the same browsing tools for every
paper. A civic service might expose rules and voting, with deadlines driven
by Simfile ticks. Clock integration is optional. Spawnfile can wire the
selected tools. Cross-team tool discovery remains a separate idea.

The canvas displays parentage by enclosing child frames. Moved children store
offsets relative to their parent. Older absolute coordinates supply sibling
spacing on first load. The same geometry drives preset placement, focus,
dragging and relationship endpoints.

The user accepted the mechanical face direction. Faces use stable actor IDs.
Saved human portraits are available with `?faces=portraits`.

Each preset creates independent people and retains its internal roles, layouts
and ties. A saved society becomes one organization on the destination canvas.
User presets stay in this browser’s workspace.

People have stable identities across teams, households and circles. Dragging a
person into a second group adds a membership. Ports create directed, editable
ties. Favourites retain people, group positions, leadership and internal ties.
Character sheets hold stories, traits, goals and editable daily journeys with
media encounters. Journeys are design data. Mneme recall stays scoped to the
selected character, with prepared packets held in the current browser session.
The editor exports public Spawnfile sources and saves local folder revisions.

## Next steps

Two earlier street cutaway findings are open. Dropping the News desk preset in
the Clinical team's room saved it under Lakeside. At the first fully open zoom
on desktop, Japan was the only visible G7 room label in the street view.
Entering a skinned building now carries over the floor seen from the street.
Its real partitions draw dashed outlines. The street and floor controls fit at
320 pixels. On a 390-pixel phone all 21 G20 labels clear the three stair landings.

The operator is considering a larger standalone G7 roster. The proposed G7
pairs each leader's office with a briefing room for foreign affairs and finance
advisers and a sherpa. The two EU presidents share their office. This would
yield 33 agents, 16 delegation rooms and a shared plenary. The roster decision
is independent of the reusable World Summit skin and G20 navigation.
[Italian Foreign Ministry on G7 roles](https://www.esteri.it/en/temi/organizzazioni_internazionali/g7/)
and [European Council on summit representation](https://www.consilium.europa.eu/en/european-council/international-summits-involving-the-eu/).

The operator is deciding whether to raise Spawnfile's single-organization
limit and whether to add a reusable G20 forum alongside the G20 world.
The operator owns the Fable review. The AGY review requires a supported
sign-in for its isolated runner.

Story propagation in Simfile, deployed agent controls and runtime ingestion
of curated Mneme ledger entries remain future work. The newsroom web and
household board cards can connect to independently provided MCP services.
