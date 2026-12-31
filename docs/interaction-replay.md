# Testing one decision in context

The [reserved comparisons](interaction-holdout.md) stay fixed. This is a separate **development** experiment. In V78–V81, 91 of 93 lines containing a repeated six-word sequence had a sequence of that length somewhere in the submitted input. The matching span in the input need not be the same one that triggered the self-repetition check. For 45 of 93, at least one person heard the matching phrase in full on both occasions, had the earlier words in a verified prompt and had a line presented back to the original speaker between them. This does not establish what they understood, whether the repetition was appropriate or whether the prompt caused it.

## Paired design

Hold earlier events fixed. Use the first 210 seconds of V79 and all 360 seconds each of V80 and V81. Use the original build, weights, settings, actor, seed, action schema, temperature and request history unless a treatment below changes a specific input. Only the original recorded actions ever enter the replayed world. An alternative choice says nothing about whether it would have succeeded or what would have happened later.

- **Control B** submits the reconstructed request unchanged.
- **History H** changes earlier assistant messages consisting of a local `say` decision. Keep the assistant role, words, other arguments, subsequent result and chronology. Present the decision as an earlier attempt to speak aloud, in prose. Leave texts, posts, failed attempts in the current decision, observations and other actions alone.
- **Temperature T** changes only temperature from 0.55 to 0.85.

Only use decisions with a prior local speech action in the retained assistant history. For each source select six decisions with six-word self-reuse, six other spoken lines, four physical actions and two waits. Within each group prefer people represented least so far in that group, breaking ties by ascending numeric request seed. Cycle through BHT, HTB, TBH, BTH, THB and HBT. The resulting 54 rows cover nine, ten and seven people by source. The plan was fixed before making new requests. Local plan file SHA-256 `c5097026be46ed0a23d022dc7564a4dc032825d72e8743c719c901e5cf89ad27`.

Check the agreement of fresh controls with the recorded actions. Report empty or malformed choices. Count exact repeats and six-word reuse against the speaker's actual previous five minutes, new speech, silence, changed physical choices and attempts outside the available channels. Treat retention of a physical verb separately from selection of the same object, destination or duration. Check whether the language and responsibility are appropriate to that moment. Simply replacing speech with waits or actions cannot demonstrate better conversation. These cases are deliberately enriched for repetition. Keep them out of population rates and require a fresh continuous recording for a simulation claim.

## Reconstructing requests

A local test adapter matched a structured action request to a recorded explicit command by the per-person seed and round. It substituted a response containing only the recorded verb and arguments, with no remote service. One request for each recorded command must match uniquely. A replay passes only after a byte comparison of the world events and body frames over the chosen interval. Reconstruct alternative inputs in memory. Never send the original prompts to the judges.

Returning actions immediately changed 30 of the V80 frames. Two responses from different rooms on the same tick could arrive in the opposite order, which changes line identifiers. Preserving the order of verbs alone restored all frames but still permuted 13 log entries. Letting one same-tick action settle before delivering the next reproduced all 641 V80 events and 360 frames, and all 968 V81 events and 360 frames. There were 92 and 137 matching requests respectively. Timing of concurrent completions can matter even with fixed simulation time.

V79 had 212 requests and 211 explicit commands. The replay stopped at second 217 when Elena's first recorded command was round two. We lack the response to round one. The earlier clean interval reproduced all 1,095 events, 210 frames and 151 requests. No invented reply fills the gap. Exact reconstruction of recorded outcomes does not establish byte identity of past requests, which were not saved.
