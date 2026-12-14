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
