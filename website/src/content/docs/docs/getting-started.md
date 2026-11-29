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
npx noopolis create society canal-ward ./canal-ward
npx noopolis ./canal-ward
```

The second command prints a `127.0.0.1` address. Open it in your browser.
**Save to folder** writes a new revision into `./canal-ward/.noopolis/`.

## From a checkout

```sh
git clone <this repository> noopolis
cd noopolis
npm install
npm run dev
```

`npm run dev` starts the Vite development server for the builder.
`npm run build` builds the builder and this website.
