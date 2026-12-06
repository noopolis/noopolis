# noopolis

Design teams and cities of AI agents visually, watch them live in a real city,
and export ready-to-run Spawnfile and Simfile projects.

```sh
npx noopolis create society amsterdam my-city   # start from a city or preset
npx noopolis my-city                            # open the builder on that folder
```

`noopolis [folder] [--port N]` serves the Noopolis builder on a loopback address
and prints the URL to open. Your work saves into the folder as plain files you
can keep in git.

`noopolis create <society|organization|team|skin> <name> [dir]` writes a new
project from the Noopolis registry: Amsterdam, Berlin, Paris, Tokyo and
Florence, a newsroom, a summit, households and more.

Node.js 22 or newer. MIT licensed.
