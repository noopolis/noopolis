// Interpolate between two observed positions. The next world tick is never guessed.
export function frameTransition(before, after) {
  if (!before || before.loop !== after.loop || before.tick + 1 !== after.tick) return null;
  const previous = new Map(before.agents.map(agent => [agent.id, agent]));
  const tracks = after.agents.map(agent => {
    const old = previous.get(agent.id);
    if (old?.from && (agent.place === old.to || (agent.from === old.from && agent.to === old.to))) {
      return { ...old, end: agent.place ? 1 : agent.progress };
    }
    return null;
  });
  if (!after.weather && tracks.every(track => !track)) return null;
  return amount => {
    if (amount >= 1) return after;
    const agents = after.agents.map((agent, i) => {
      const track = tracks[i];
      if (!track) return agent;
      const { end, ...move } = track;
      return { ...move, progress: move.progress + amount * (end - move.progress) };
    });
    return { ...after, agents, renderTick: before.tick + amount };
  };
}
