---
title: Getting started
description: Open the builder, start from a preset and save to a folder.
---

## In the browser

Open the [builder](/). Choose **New society**, **New organization**,
**Use a preset** or **Open saved**. Projects are saved in this browser.

Choose **Play the newsroom** to follow two agents through a morning shift.
The World clock opens the activity log, and **Session** edits travel times,
scripts, the seed and the forecast.

## On your machine

With Node.js 22 or later, create a project from the registry and open it:

```sh
npx noopolis create society amsterdam-jordaan ./amsterdam-jordaan
npx noopolis ./amsterdam-jordaan
```

The second command prints a `127.0.0.1` address. Open it in your browser.
**Save to folder** writes a new revision into `./amsterdam-jordaan/.noopolis/`.

## From a checkout

```sh
git clone <this repository> noopolis
cd noopolis
pnpm install
pnpm dev
```

`pnpm dev` starts the Vite development server for the builder.
`pnpm build` builds the builder and this website.
