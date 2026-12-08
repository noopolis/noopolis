/** The world surface: one entity per participant, and one sense that reads the world clock. */
export const createWorldSurfaceDefinition = (participants) => ({
  affordances: {},
  api_version: "simfile.world-surface.v1",
  effects: {},
  entities: Object.fromEntries(participants.map((id) => [
    id, { address: `entity:${id}`, dynamics_address: `object:${id}` },
  ])),
  senses: {
    "sense:world": {
      dynamics_senses: ["sense:world"],
      output: "simfile.numeric-observation.v1",
      project(input) {
        return {
          channels: input.observation.channels.map((channel) => ({
            ...channel,
            subject_address: input.holder,
          })),
        };
      },
    },
  },
});
