export function destinations(s) {
  const names = new Map([[null, ""]]),
    byId = new Map(s.teams.map((t) => [t.id, t]));
  const path = (t) => {
    const chain = [];
    let next = t;
    while (next && !names.has(next.id)) {
      chain.push(next);
      next = byId.get(next.parentId);
    }
    let label = next ? names.get(next.id) : "";
    for (const part of chain.reverse()) {
      label = label ? label + " / " + part.name : part.name;
      names.set(part.id, label);
    }
    return names.get(t.id);
  };
  const seen = new Map();
  return [
    [s.id, s.name],
    ...s.teams.map((t) => {
      const label = path(t),
        n = (seen.get(label) || 0) + 1;
      seen.set(label, n);
      return [t.id, n === 1 ? label : label + " (" + n + ")"];
    }),
  ];
}

export function bindPresetPanel(app, u) {
  app.addEventListener("change", (event) => {
    if (event.target.id === "preset-parent") u.presetParent = event.target.value;
  });
  app.addEventListener("dragstart", (event) => {
    const card = event.target.closest("[data-preset], [data-asset], [data-new], [data-skin-item]");
    if (!card || !event.dataTransfer) return;
    event.dataTransfer.setData(
      "application/x-noopolis",
      card.dataset.new ||
        (card.dataset.skinItem
          ? "skin:" + card.dataset.skinItem
          : card.dataset.asset
            ? "asset:" + card.dataset.asset
            : "preset:" + card.dataset.preset),
    );
    event.dataTransfer.effectAllowed = "copy";
  });
}
