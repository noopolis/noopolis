# references

`noopolis.design.v1.schema.json` is a generated copy of `schemas/noopolis.design.v1.schema.json`, the one source, and
`example.noopolis.json` is written from `DESIGN_EXAMPLE` in `@noopolis/model` (`design-input.ts`). `pnpm schema`
writes both and `--check` fails on drift. `authoring.md` and `colab.md` are hand-written: keep the default table in
`authoring.md` equal to `V1_DEFAULTS` in `packages/model/src/project/design-defaults.ts`, and keep `colab.md` a short
pointer to `docs/skills/colab-run.md`.
