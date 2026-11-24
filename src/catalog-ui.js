import { assetConnections, assetKinds, catalog, isProfileAsset, saveAsset } from "./catalog.js";
import { availableConnections, attachAsset, scopes } from "./access.js";
import { field, modal, select } from "./forms.js";
import { btn, kicker } from "./elements.js";
import { esc as e, icon } from "./visuals.js";
import { entities, entity, uid } from "./model.js";

const checked = (value) => (value ? " checked" : "");
const rows = (text) =>
  String(text || "")
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
const choices = (items) => items.map((n) => [n.id, n.name]);
export function assetCard(a, canAssign = true) {
  const sym = isProfileAsset(a) ? (a.kind === "memory" ? "memory" : "person") : a.kind === "server" ? "code" : "layers";
  return `<article class="preset-card asset-card" draggable="true" data-asset="${e(a.id)}">
    <div class="asset-mark">${icon(sym)}<span>${e(assetKinds[a.kind])}</span></div>
    <div class="preset-info"><h3>${e(a.name)}</h3><p>${e(a.description || "")}</p>
    <div class="asset-actions">${canAssign ? btn("assign-asset", "Add to…", "plus", "button preset-add", a.id) : ""}${btn("configure-asset", "Edit " + a.name, "settings", "", a.id, true)}</div></div></article>`;
}
export function editAsset(data, entry, kind, done) {
  const title = assetKinds[kind];
  const basics =
    field("Name", "name", entry?.name, { required: true }) + field("Description", "description", entry?.description);
  const server = entry?.server || (entry?.kind === "server" ? entry.connections?.[0] : undefined);
  const candidates = catalog(data).filter((a) => a.kind === (kind === "toolset" ? "server" : "toolset"));
  let body;
  if (kind === "server")
    body =
      field("Connection name", "server", server?.name, { required: true }) +
      select(
        "Transport",
        "transport",
        [
          ["streamable_http", "HTTP"],
          ["sse", "Server-sent events"],
          ["stdio", "Standard input and output"],
        ],
        server?.transport || "streamable_http",
      ) +
      "<div data-endpoint>" +
      field("Endpoint URL", "url", server?.url) +
      "</div><div data-command>" +
      field("Command", "command", server?.command) +
      field("Arguments, one per line", "args", server?.args?.join("\n"), { area: true }) +
      "</div>" +
      field("Available tools, one per line", "tools", server?.tools?.join("\n"), { area: true, rows: 4 });
  else if (isProfileAsset({ kind }))
    body = field(kind === "personality" ? "Voice instructions" : "Memory document", "text", entry?.text, {
      area: true,
      rows: 8,
    });
  else
    body =
      "<fieldset><legend>" +
      (kind === "bundle" ? "Included toolsets" : "Included servers and tools") +
      "</legend>" +
      candidates
        .map((a) => {
          const m = entry?.members?.find((m) => m.id === a.id);
          return `<div class="component-choice"><label class="choice"><input name="member" type="checkbox" value="${e(a.id)}"${checked(m)}>${e(a.name)}</label>${kind === "toolset" ? (a.server.tools || []).map((t) => `<label class="choice subchoice"><input type="checkbox" name="tools-${e(a.id)}" value="${e(t)}"${checked(!m?.tools || m.tools.includes(t))}>${e(t)}</label>`).join("") : ""}</div>`;
        })
        .join("") +
      "</fieldset>";
  const legacy = kind !== "server" && entry?.connections;
  modal(
    (entry ? "Edit " : "New ") + title.toLowerCase(),
    basics +
      (!isProfileAsset({ kind }) ? field("Usage notes (Markdown)", "notes", entry?.notes, { area: true }) : "") +
      (legacy ? "<p>This saved bundle keeps its original server list.</p>" : body),
    "Save to library",
    (f) => {
      const a = {
        ...entry,
        id: entry?.id || uid("asset"),
        kind,
        name: String(f.get("name")).trim(),
        description: String(f.get("description")).trim(),
      };
      if (!isProfileAsset(a)) a.notes = String(f.get("notes") || "");
      if (!a.name) throw Error("Enter a name.");
      if (!legacy) {
        if (kind === "server") {
          delete a.connections;
          const get = (key) => String(f.get(key) || "").trim();
          const transport = get("transport"),
            tools = rows(get("tools"));
          a.server = {
            name: get("server"),
            transport,
            ...(transport === "stdio" ? { command: get("command"), args: rows(get("args")) } : { url: get("url") }),
            ...(tools.length ? { tools } : {}),
          };
        } else if (isProfileAsset(a)) {
          a.text = String(f.get("text"));
          if (!a.text.trim()) throw Error("Enter the content for this preset.");
        } else {
          a.members = f.getAll("member").map((id) => {
            const selected = f.getAll("tools-" + id);
            if (kind === "toolset" && candidates.find((c) => c.id === id)?.server.tools?.length) {
              if (!selected.length) throw Error("Choose at least one tool for each included server.");
              return { id, tools: selected };
            }
            return { id };
          });
          if (!a.members.length) throw Error("Choose at least one component.");
        }
      }
      saveAsset(data, a);
      done();
    },
  );
  if (kind === "server") {
    const form = document.querySelector("#dialog form");
    const sync = () => {
      form.querySelector("[data-endpoint]").hidden = form.elements.transport.value === "stdio";
      form.querySelector("[data-command]").hidden = !form.querySelector("[data-endpoint]").hidden;
    };
    form.elements.transport.onchange = sync;
    sync();
  }
}
export function toolsPanel(s, n) {
  const own = n.toolsets || [],
    inherited = scopes(s, n).filter((t) => t !== n && t.toolsets?.length);
  const available = availableConnections(s, n);
  const enabled = (server, key) => {
    const off = Object.hasOwn(n.disabledTools || {}, server) ? n.disabledTools[server] : [];
    return !off.includes("*") && !off.includes(key);
  };
  const row = (a, scope) =>
    `<div class="access-row"><span>${e(a.name)}<small>${scope === n ? "Installed here" : "Inherited from " + e(scope.name)}</small></span>${scope === n ? btn("detach-asset", "Remove " + a.name, "x", "", a.id, true) : ""}</div>`;
  const context = n.teamIds?.length ? select("Group tools for export", "toolContext", [
    ["", "All memberships"], ["@none", "No group tools"], ...n.teamIds.map((id) => [id, entity(s, id).name]),
  ], n.toolContext || "") : "";
  const hint = n === s ? "Every agent in this project inherits tools installed here."
    : n.teamIds ? "Personal and society tools apply across memberships." : "Members of this group and its subgroups inherit these tools.";
  return `<section>${kicker("Tool access")}<p>${hint}</p>${context}
    ${own.map((a) => row(a, n)).join("")}${inherited.map((g) => g.toolsets.map((a) => row(a, g)).join("")).join("")}
    ${!own.length && !inherited.length && !available.length ? "<p>No tools connected yet.</p>" : ""}${btn("choose-asset", "Connect from library", "plus", "button outline", n.id)}</section>
    ${n.teamIds ? available.map((c) => `<fieldset class="tool-list"><legend>${e(c.name)}</legend>${(c.tools || ["*"]).map((t) => `<label class="choice"><input type="checkbox" data-access="${e(c.name)}" value="${e(t)}" ${checked(enabled(c.name, t))}>${e(t === "*" ? "All server tools" : t)}</label>`).join("")}</fieldset>`).join("") : ""}`;
}
export function changeAccess(s, n, server, key, enabled) {
  const map = { ...n.disabledTools },
    off = new Set(Object.hasOwn(map, server) ? map[server] : []);
  if (enabled && key !== "*" && off.delete("*")) {
    const available = availableConnections(s, n).find((c) => c.name === server);
    for (const name of available?.tools || []) off.add(name);
  }
  if (enabled) off.delete(key);
  else off.add(key);
  if (off.size) map[server] = [...off];
  else delete map[server];
  n.disabledTools = map;
}
export function catalogAction(name, id, { data, s, ui, persist, render, toast }, targetId) {
  const all = catalog(data),
    a = all.find((v) => v.id === id);
  const apply = (asset, target) => {
    if (!asset || !target) throw Error("Choose an item and a destination.");
    if (isProfileAsset(asset)) {
      if (!target.teamIds) throw Error("Choose an agent for this preset.");
      target[asset.kind === "memory" ? "seed" : "soul"] = asset.text;
    } else attachAsset(s, target, { ...asset, connections: assetConnections(data, asset) });
    ui.selected = target.id;
    ui.tab = isProfileAsset(asset) ? "about" : "tools";
    ui.inspectorOpen = true;
    ui.shelf = false;
    persist();
    toast(asset.name + " added to " + target.name + ".");
  };
  if (name === "configure-asset" || name === "create-asset")
    return editAsset(data, a, a?.kind || id, () => {
      persist(false);
      toast("Saved to your library.");
    });
  if (name === "detach-asset") {
    const n = entity(s, ui.selected);
    n.toolsets = n.toolsets.filter((a) => a.id !== id);
    return persist();
  }
  if (name === "choose-asset") {
    const assets = all.filter((a) => !isProfileAsset(a));
    return modal(
      "Connect to " + entity(s, id).name,
      select("Library item", "item", choices(assets), ""),
      "Connect",
      (f) =>
        apply(
          all.find((a) => a.id === f.get("item")),
          entity(s, id),
        ),
    );
  }
  if (targetId) return apply(a, entity(s, targetId === s.id ? s.rootGroupId || s.id : targetId));
  const targets = isProfileAsset(a) ? s.people : entities(s).filter((n) => !s.rootGroupId || n !== s);
  if (!targets.length) throw Error("Create an agent first.");
  return modal(
    "Add " + a.name,
    select("Destination", "target", choices(targets), ui.selected),
    "Add to destination",
    (f) => apply(a, entity(s, f.get("target"))),
  );
}
