// Public runtime names and native adapter availability from Spawnfile's runtime registry.
export const runtimes = [
  ["openclaw", "OpenClaw"],
  ["picoclaw", "PicoClaw"],
  ["daimon", "Daimon"],
  ["scripted-voice", "Scripted voice"],
  ["hermes-agent", "Hermes Agent", true],
  ["opencode", "OpenCode", true],
  ["openfang", "OpenFang", true],
];
export const runtimeName = (p) =>
  (p?.runtime && typeof p.runtime === "object" ? p.runtime.name : p?.runtime) || "openclaw";
export const runtimeLabel = (p) => runtimes.find(([id]) => id === runtimeName(p))?.[1] || runtimeName(p);
export function memorySettings(p) {
  const banks = p?.memory || [];
  const scheduled = banks.find((bank) => bank.consolidation?.mode === "scheduled");
  return { enabled: !!banks.length, dreams: !!scheduled, interval: scheduled?.consolidation.schedule || "24h" };
}
export function readAgentSettings(form, p) {
  const name = form.get("runtime");
  if (!runtimes.some(([id]) => id === name) && name !== runtimeName(p)) throw Error("Choose a runtime.");
  let runtime = runtimeName(p) === name && p?.runtime ? p.runtime : name;
  if (name === "scripted-voice") {
    const lines = String(form.get("lines") ?? "").split(/\r?\n/u).map((line) => line.trim()).filter(Boolean);
    if (!lines.length) throw Error("Write at least one speaking line.");
    runtime = { name, options: { ...(runtime?.options || {}), lines } };
  }
  if (!form.has("memory")) return { runtime, memory: [] };
  const original = p?.memory?.length ? p.memory : [{ id: "self", store: { kind: "sqlite" } }];
  const prior = memorySettings(p);
  const dreams = form.has("dreams");
  const interval = String(form.get("interval") || prior.interval).trim();
  if (dreams && interval !== prior.interval) {
    const match = /^([1-9]\d*)(s|m|h|d)$/.exec(interval);
    const seconds = match && Number(match[1]) * { s: 1, m: 60, h: 3600, d: 86400 }[match[2]];
    if (!seconds || seconds > 31536000) throw Error("Enter an interval up to one year, such as 12h or 30m.");
  }
  if (prior.dreams === dreams && (!dreams || interval === prior.interval)) return { runtime, memory: original };
  const memory = original.map((bank, i) => {
    if (dreams && (bank.consolidation?.mode === "scheduled" || (!prior.dreams && !i)))
      return { ...bank, consolidation: { mode: "scheduled", schedule: interval } };
    if (!dreams && bank.consolidation?.mode === "scheduled") return { ...bank, consolidation: { mode: "disabled" } };
    return bank;
  });
  return { runtime, memory };
}
export function bindAgentSettings(form) {
  const sync = () => {
    const script = form.elements.lines;
    const scripted = form.elements.runtime.value === "scripted-voice";
    script.closest("label").hidden = !scripted;
    script.disabled = !scripted;
    script.required = scripted;
    form.elements.dreams.disabled = !form.elements.memory.checked;
    if (form.elements.dreams.disabled) form.elements.dreams.checked = false;
    form.elements.interval.closest("label").hidden = !form.elements.memory.checked || !form.elements.dreams.checked;
    form.querySelector("[data-dream-note]").hidden = !(
      form.elements.runtime.value === "daimon" &&
      form.elements.memory.checked &&
      form.elements.dreams.checked
    );
    form.querySelector("[data-runtime-note]").hidden = !runtimes.some(
      ([id, , extra]) => id === form.elements.runtime.value && extra,
    );
  };
  form.addEventListener("change", sync);
  sync();
}
