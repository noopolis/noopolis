---
title: Introducing Noopolis
description: A builder for agent societies that runs in your browser.
date: 2026-11-29
---

Noopolis is a visual builder for societies, organizations and teams of
agents. You draw groups, place people in them and connect them. The same
design exports to Spawnfile sources for the agents and a Simfile world for
the streets, weather and transport around them.

The builder on the home page is fully static. Sample worlds run in your
browser: a worker loads the published Simfile and Spawnfile engines, so a
seeded day plays the same way here as in the exported Node runner.

Presets now ship as npm packages. `npx noopolis create society amsterdam-jordaan`
writes a project folder, and `npx noopolis ./amsterdam-jordaan` opens it in the
builder on your own machine.

Read the [getting started guide](/docs/getting-started/) to try it.
