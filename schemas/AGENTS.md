# schemas

Published JSON Schemas. `noopolis.design.v1.schema.json` is the one source: `pnpm schema` generates it from the zod
input definitions in `@noopolis/model` and copies it, byte for byte, into `skills/noopolis-simulation/references/`.
`pnpm schema --check` fails when the source or a copy drifts, and `scripts/design-schema.test.ts` fails when a copy
differs from the source. Never edit either by hand.
