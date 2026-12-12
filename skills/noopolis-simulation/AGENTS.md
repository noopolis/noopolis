# noopolis-simulation

`SKILL.md` is what a host loads: triggers, the five steps and the stop conditions. Keep it short and literal, because
small local models follow it. `references/` holds the contract and an example, `scripts/` the preflight. An installed
copy carries this file too; it is guidance for editing the skill, not for running it.

## Known limits

- A 4B local model does not complete this skill. `qwen3:4b-instruct-2507-q4_K_M` on Ollama failed the agent smoke on
  12 December 2026. Ollama served it with a 4096-token window, too small for a coding agent's own instructions. With a
  32k window it still refused the request, even when told to use the skill. Gate 1 passed on the codex subscription
  model instead (`agent-smoke.ts --brain subscription`).
- The codex host lists skills by name only for a model it has no metadata for, so a local model never sees this
  skill's description.
