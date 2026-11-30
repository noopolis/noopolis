import { assetConnections, assetKinds, catalog, isProfileAsset, saveAsset } from "./catalog.js";
import { attachAsset, entities, entity, uid } from "@noopolis/model";
import { createElement } from "react";
import { SelectField } from "../ui/components.ts";
import { modal } from "../workbench/shared/index.ts";
import { AssetFields } from "./AssetFields.tsx";

const rows = (text) =>
  String(text || "")
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
const choices = (items) => items.map((n) => [n.id, n.name]);
export function editAsset(data, entry, kind, done) {
  const title = assetKinds[kind];
  const server = entry?.server || (entry?.kind === "server" ? entry.connections?.[0] : undefined);
  const candidates = catalog(data).filter((a) => a.kind === (kind === "toolset" ? "server" : "toolset"));
  const legacy = kind !== "server" && entry?.connections;
  modal(
    (entry ? "Edit " : "New ") + title.toLowerCase(),
    createElement(AssetFields, { kind, entry, server, candidates, profile: isProfileAsset({ kind }), legacy: !!legacy }),
    "Save to my library",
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
}
export function catalogAction(name, id, { data, s, ui, persist, render, toast }, targetId, suppliedAsset) {
  const all = catalog(data);
  const builtin = id?.startsWith("builtin:") && catalog({}).find((item) => item.id === id.slice(8));
  const a = suppliedAsset || builtin || all.find((v) => v.id === id);
  const apply = (asset, target) => {
    if (!asset || !target) throw Error("Choose an item and a destination.");
    if (isProfileAsset(asset)) {
      if (!target.teamIds) throw Error("Choose an agent for this preset.");
      target[asset.kind === "memory" ? "seed" : "soul"] = asset.text;
    } else attachAsset(s, target, { ...asset, connections: assetConnections(builtin ? {} : data, asset) });
    ui.selected = target.id;
    ui.tab = isProfileAsset(asset) ? "about" : "tools";
    ui.inspectorOpen = true;
    ui.shelf = false;
    persist();
    toast(asset.name + " added to " + target.name + ".");
  };
  if (name === "configure-asset" || name === "create-asset")
    return editAsset(data, builtin ? { ...a, id: uid("asset") } : a, a?.kind || id, () => {
      persist(false);
      toast("Saved to My library.");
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
      createElement(SelectField, { title: "Library item", name: "item", choices: choices(assets), value: "" }),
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
    createElement(SelectField, { title: "Destination", name: "target", choices: choices(targets), value: ui.selected }),
    "Add to destination",
    (f) => apply(a, entity(s, f.get("target"))),
  );
}
