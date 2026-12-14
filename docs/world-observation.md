# Weather knowledge and live camera views

Design decision, pending implementation. Use one world clock and one simulated state.

## Weather

Designers can inspect the complete weather field and its future progression.
Weather affects bodies and objects directly. An agent knows only what it can
sense locally or learn from an instrument, a person or a published bulletin.
Keep the designer's weather values and future random draws out of agent inputs.

Give each society its own instruments and forecasting methods. A Roman scenario
could use a wind vane, sky observations and written records. A modern agency
could combine simulated satellite images with readings from ground stations.
Each reading has a location, time, source, precision and delivery delay.
Forecasts use only evidence available at issue time. Record the forecast region,
valid times, uncertainty and revisions. Newsrooms can relay a forecast later.
Preserve the original prediction so designers can compare it with the outcome.

Test two runs with identical observations and different future weather.
The same forecaster with the same seed must issue the same prediction.

## Active CCTV

An active simulated camera opens a live view into the same place as a
direct visit. Activation requests full simulation detail for that area,
including movement, interactions, interiors and visible objects. The request
lasts while the camera is active, even when only an agent consumes its feed.
A configured but inactive camera requests nothing.

Share work across overlapping camera, agent and designer views. Releasing one
view must preserve the others. Resume adaptive detail when the last one leaves.
Use the same tick and identities for every view. A camera never advances time.
Display a pending state while detail loads. Never label stale imagery as live.

Expose authorized feeds through the station's Services panel. Use a phone-style
mirror so the designer can inspect the same view as the operator. Permissions
control who can view each feed. Agents receive only visible evidence in the
camera view, including ordinary occlusion. Keep other agents' plans private.

Test the same scene and tick from a direct camera and an identical CCTV pose.
Check matching visible people, actions and objects. Open overlapping feeds,
close one, and verify one simulation update per tick with full detail retained.
Check that access removal closes the feed for that viewer.

## Instruments for simulation administrators and external agents

An instrument is a read-only measurement outside the simulated society.
A probe specifies the evidence it collects or the condition it tests.
Measure is the workspace for installing instruments, inspecting results
and comparing runs. The following catalog is proposed.

Weather stations and CCTV are services inside the world. Their outputs
can affect decisions. An external instrument can score a weather agency's
predictions or audit camera reports without giving residents new knowledge.
Replaying recorded observations must never activate a camera. If a measurement
needs finer simulation detail, declare that requirement before running and
mark gaps in earlier evidence as unknown.

Each instrument defines a question, scope, evidence source, sampling rule
(on event, each tick or every N ticks), units, denominator and views. Link
each chart point to its tick and supporting records. External agents must
be able to read the same results as the administrator. Keep interventions
such as planting a rumor separate from observations.

| Instrument | Question | View |
|---|---|---|
| Memetics | How far and how fast did a claim spread, and how did it change? | Transmission graph, reach curve and message comparison |
| Mobility | Where do trips stall? | Travel times and congestion map |
| Social mixing | Which groups meet, and which remain isolated? | Contact matrix and encounter timeline |
| Economy | Who gains or loses purchasing power? | Income distribution and price trends |
| Public services | Who waits longest for care or transport? | Wait percentiles and unmet demand by area |
| Forecast quality | How accurate were forecasts at each lead time? | Issued forecast against observed weather |
| Policy outcomes | What changed after a rule took effect? | Matched runs with and without the rule |

For the lockdown example, follow the invitation to applaud at 20:00.
Track delivery, observed exposure, explicit belief, retransmission and
participation separately. Watch the chain from television to group chat
to a conversation on the stairs. Show competing sources when attribution
is uncertain. An attendee may have joined without receiving the message.
Count each resident once for reach. Count repeat exposures separately.

Verify a read-only instrument by replaying the same recorded run twice.
Results must agree. For a live instrument, compare the state and event
hashes with and without measurement under the same seed and inputs.
