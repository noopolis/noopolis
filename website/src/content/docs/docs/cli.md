---
title: CLI
description: The noopolis command opens folders and creates projects.
---

The `noopolis` npm package serves the static builder on loopback and creates
projects from registry entries. It never opens a browser by itself.

## Open a folder

```sh
noopolis [folder] [--port N]
```

- `folder` defaults to the current directory.
- `--port` defaults to a free port.
- The server binds to `127.0.0.1` and rejects other hosts and cross-site writes.

Opening a folder reads its `noopolis.json`, or its Spawnfiles when there is
no design file. Nothing is written until you choose **Save to folder**.

## Create a project

```sh
noopolis create <kind> <name> [dir]
```

- `kind` is `society`, `organization`, `team` or `skin`.
- `name` is a registry name such as `amsterdam-jordaan`, `local-newsroom` or `roman-empire`.
- `dir` defaults to `./<name>` and must be empty or missing.

The command resolves the registry package, gives the project a fresh
identity as the Library does, and writes `noopolis.json` with its Spawnfile
sources. An unknown name lists the available names for that kind.

```sh
noopolis create organization local-newsroom ./newsroom
noopolis create skin roman-empire ./empire
```
