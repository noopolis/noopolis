# Running on the 4090 or Colab

Run here, on this machine, for one home with a few residents and no model calls. The check takes about 10 s.

Use the 4090 or a Colab L4 GPU for:

- a batch of scenes,
- long recordings and video clips,
- residents that think through a model (LLM residents served by vLLM).

Ask the user first. Both use the network, and Colab bills compute units while the runtime is up.

The proven recipe is `<CHECKOUT>/docs/skills/colab-run.md`, where `<CHECKOUT>` is the folder the preflight prints.
It covers starting the runtime, uploading the checkout, running `check-simulation.ts` on a design, serving a model,
recording a clip, fetching the outputs and stopping the runtime. Read it before you run anything there.

Rules from that recipe:

- Fetch outputs before the runtime stops: its disk is lost.
- Never stop a runtime you did not start.
- Keep frame timing and load-budget runs on the 4090.
