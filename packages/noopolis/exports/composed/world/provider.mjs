// A small deterministic dynamics provider: one object per participant, advancing only the clock.
// The people in the world are the Simfile's dynamics.config.participants.
const SPACING = 2;

/** @returns {import("simfile/dynamics").DynamicsProvider} */
export const createDynamicsProvider = () => {
  let elapsedSeconds = 0;
  /** @type {string[]} */
  let participants = [];
  return {
    api_version: "simfile.dynamics-provider.v1",
    id: "noopolis-world",
    integration: { model: "noopolis-clock" },
    state_schema_version: "noopolis-world.v1",
    version: "1.0.0",
    initialize(context) {
      const listed = context.config.participants;
      participants = Array.isArray(listed) ? listed.filter((id) => typeof id === "string") : [];
      elapsedSeconds = 0;
    },
    observe(request) {
      return {
        channels: request.sense_addresses.map((sense) => ({
          components: { elapsed_seconds: elapsedSeconds, participants: participants.length },
          sense_address: sense,
          subject_address: "object:world",
        })),
      };
    },
    restore(snapshot) {
      if (snapshot === null || typeof snapshot !== "object" || Array.isArray(snapshot)
        || typeof snapshot.elapsed_seconds !== "number" || !Array.isArray(snapshot.participants)) {
        throw new TypeError("noopolis world snapshot is invalid");
      }
      elapsedSeconds = snapshot.elapsed_seconds;
      participants = snapshot.participants.filter((id) => typeof id === "string");
    },
    snapshot() { return { elapsed_seconds: elapsedSeconds, participants: [...participants] }; },
    spatial() {
      const half = Math.max(participants.length, 1) * SPACING;
      return {
        bounds: { max: [half, 2], min: [-half, -2] },
        objects: participants.map((id, index) => ({
          id: `object:${id}`,
          position: [index * SPACING - (participants.length - 1) * SPACING / 2, 0],
          velocity: [0, 0],
        })),
      };
    },
    step(input) {
      elapsedSeconds += input.dt_seconds;
      return {
        action_results: input.actions.map((action) => ({
          accepted: false, code: "no_actions_in_noopolis_world", sequence: action.sequence,
        })),
        events: [],
        tick: input.tick,
      };
    },
  };
};
