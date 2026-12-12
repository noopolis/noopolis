# scripts

`preflight.mjs` runs before every skill use: it reads the install receipt beside the installed skill folder, refuses
drift (changed files, a moved or dirty checkout, a CLI built from another commit) and prints the `NOOPOLIS` and `CHECK`
commands. Plain Node, built-ins only, `// @ts-check`-free so a copy runs anywhere.
