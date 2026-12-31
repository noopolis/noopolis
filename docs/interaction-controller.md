# Checking choices in the shared simulation

The [reserved comparisons](interaction-holdout.md#action-choices-on-llama-seed-07) exposed three problems. A person could post the same payment several times in a decision. Losing the option to check a balance again sometimes led to a payment instead. An offer could concern a different object from the one just mentioned. None of these outcomes can be diagnosed from turn counts alone.

Keep the runs and transcripts local. Reproduce the command checks with [replay and observation](interaction-replay.md). View each simulated minute with the [timeline](interaction-study.md). Model labels identify local weights. The version numbers below identify experiments in this checkout.

## Did the offer concern the named item?

In **Review together** search for `named item`. Read the spoken line, compare each physical offer by that speaker at the same time and place, then check who took it. The [reader](../packages/model/src/measure/handoff-context.ts) accepts a small English vocabulary after “here’s”, “here is” or “here are” at the start of a line. An explicit recipient must be compatible with the offer. An unspecified recipient can leave several candidates. It records offer order, a whole-word comparison including simple plurals, and any verified pickup. It retains silent offers independently.

In 91 recordings, including related runs, 11 lines qualified. Five had direct offers at the same time. Four shared the item word and had verified pickups. At 09:27:44 on seed 07 in V82, Nico offered his phone to Lucía, then said he had the yerba. There was no matching pickup. An independent check against the transfer events verified the labels and all 11 timeline entries. This test was developed after seeing the phone example.

Six lines had no corresponding direct offer. A clerk can point to stock or sell goods with no handoff. A label can use a synonym or mention the same ingredient in a different product. This check cannot establish what somebody meant. It misses lists, pronouns, many compounds and other languages. Use it for review only.

As a check on coverage, run `pnpm --silent eval:requests --reserved`. The [CHiME-6 transcripts](interaction-calibration.md#calibration-design) had one hit among 41,245 development segments and one among 46,367 check segments. Both counts were unchanged after stripping common punctuation. The transcripts supply no labels for physical exchanges. This rare wording cannot estimate how often humans match words to objects.
