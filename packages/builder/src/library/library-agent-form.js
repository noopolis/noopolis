import { assetConnections, assetKinds, catalog, isProfileAsset } from "./catalog.js";
import { mergeConnections } from "@noopolis/model";
import { esc } from "../ui/index.ts";
import { personForm } from "../workbench/shared/index.ts";
import { sharedItems } from "./library-items.js";

export function editLibraryAgent({ profile, original, data, libraries, onSaved }) {
  const entries = [...catalog(data), ...data.libraries.flatMap(sharedItems).filter(a => Object.hasOwn(assetKinds, a.kind))];
  const attachments = new Map((profile?.toolsets || []).map(a => [a.id, a]));
  const tools = new Map(entries.filter(a => !isProfileAsset(a)).map(a => [a.id, a]));
  for (const [id, asset] of attachments) if (!tools.has(id)) tools.set(id, asset);
  const resolve = async entry => entry.shared ? (await libraries.resolve(entry.id)).asset : entry;

  personForm(null, profile, null, async (fields, values) => {
    const selected = await Promise.all(values.getAll("profile-tool").map(async id => {
      if (attachments.has(id)) return attachments.get(id);
      const asset = await resolve(tools.get(id));
      return { id, kind: asset.kind, name: asset.name, notes: asset.notes, connections: assetConnections(data, asset) };
    }));
    if (!form.isConnected || !form.closest("dialog").open) return;
    const agent = { ...profile, ...fields, toolsets: selected };
    mergeConnections([...agent.tools, ...selected.flatMap(a => a.connections)]);
    libraries.saveProfile(agent, original);
    onSaved();
  }, null, {
    title: profile ? "Edit agent" : "New agent", submit: original ? "Save changes" : "Save to My library",
    names: data.savedAgents.map(a => a.name),
  });

  const form = document.querySelector("#dialog form");
  form.classList.add("library-agent-form");
  const details = form.querySelector(".profile-details");
  const toolsPanel = document.createElement("details");
  toolsPanel.className = "profile-details";
  toolsPanel.innerHTML = '<summary>Tools and connections</summary>' + [...tools.values()].map(a =>
    '<label class="choice"><input type="checkbox" name="profile-tool" value="' + esc(a.id) + '"' +
    (attachments.has(a.id) ? " checked" : "") + '><span>' + esc(a.name) +
    ' <small>(' + esc(assetKinds[a.kind] || "Toolset") + ')</small></span></label>').join("");
  form.elements.runtime.closest("label").before(details, toolsPanel);
  if (!form.elements.prompt.value) form.elements.prompt.placeholder = "Leave blank to generate instructions from the profile when used in a project.";
  const save = form.querySelector('[type="submit"]');
  let loadingPresets = 0;
  for (const [kind, key, title] of [["personality", "soul", "Voice preset"], ["memory", "seed", "Starting memory preset"]]) {
    const choices = entries.filter(entry => entry.kind === kind);
    if (!choices.length) continue;
    const target = form.elements[key];
    const row = document.createElement("div");
    row.className = "preset-apply-row";
    row.innerHTML = '<label class="field"><span>' + esc(title) + '</span><select aria-label="' + esc(title) + '" name="' + key + 'Preset">' +
      [["", "Choose a preset"], ...choices.map(a => [a.id, a.name])].map(([id, label]) =>
        '<option value="' + esc(id) + '" ' + (id === "" ? "selected" : "") + ">" + esc(label) + "</option>").join("") + "</select></label>" +
      '<button class="button outline" type="button" disabled>Use preset</button>';
    target.closest("label").before(row);
    const picker = row.querySelector("select"), button = row.querySelector("button");
    picker.onchange = () => { button.disabled = !picker.value; };
    button.onclick = async () => {
      const id = picker.value;
      button.disabled = true;
      loadingPresets++;
      save.disabled = true;
      const error = form.querySelector(".form-error");
      error.textContent = "";
      try {
        const asset = await resolve(choices.find(a => a.id === id));
        if (picker.value === id && form.isConnected && form.closest("dialog").open) {
          target.value = asset.text;
          target.focus();
        }
      } catch (err) { error.textContent = err.message; }
      finally {
        button.disabled = !picker.value;
        loadingPresets--;
        save.disabled = loadingPresets > 0;
      }
    };
  }
}
