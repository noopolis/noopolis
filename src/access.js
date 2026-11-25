const keyPattern = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;
export function connection(input) {
  const { name, tools, ...source } = input || {};
  if (!keyPattern.test(name || "") || /^mneme-/i.test(name)) throw Error("Choose a valid, unreserved MCP server name.");
  const transport = source.transport || "streamable_http";
  const result = { name, transport };
  if (transport === "stdio") {
    if (typeof source.command !== "string" || !source.command.trim()) throw Error("Enter the MCP server command.");
    result.command = source.command;
    if (source.args?.length) {
      if (!Array.isArray(source.args) || source.args.some((a) => typeof a !== "string"))
        throw Error("Each command argument must be text.");
      result.args = source.args;
    }
  } else {
    let u;
    try {
      u = new URL(source.url);
    } catch {
      throw Error("Enter a valid MCP server URL.");
    }
    if (
      !["streamable_http", "sse"].includes(transport) ||
      !["https:", "http:"].includes(u.protocol) ||
      u.username ||
      u.password
    )
      throw Error("Choose an HTTP or HTTPS MCP endpoint without embedded credentials.");
    result.url = source.url;
  }
  if (tools !== undefined) {
    if (
      !Array.isArray(tools) ||
      tools.length > 32 ||
      !tools.length ||
      tools.some((id) => typeof id !== "string" || !id.trim())
    )
      throw Error("Choose at least one tool.");
    result.tools = [...new Set(tools)];
  }
  for (const k of ["env", "auth"]) if (source[k] !== undefined) result[k] = source[k];
  return result;
}
export function mergeConnections(inputs) {
  const merged = new Map();
  for (const raw of inputs) {
    const normalized = connection(raw);
    const { tools, ...server } = normalized;
    const prior = merged.get(server.name);
    if (prior) {
      const { tools: before, ...other } = prior;
      if (JSON.stringify(other) !== JSON.stringify(server))
        throw Error(
          "Two different connections use the name " +
            server.name +
            ". Give each endpoint a distinct server name in Marketplace.",
        );
      if (!tools || !before) delete prior.tools;
      else prior.tools = [...new Set([...before, ...tools])];
    } else merged.set(server.name, normalized);
  }
  return [...merged.values()];
}
export function scopes(s, n) {
  const parents = new Map(s.teams.map((t) => [t.id, t]));
  const groups = new Set();
  const memberships = n.teamIds && n.toolContext ? n.teamIds.filter((id) => id === n.toolContext) : n.teamIds;
  for (const start of memberships || [n.parentId]) {
    let t = parents.get(start);
    while (t && !groups.has(t)) {
      groups.add(t);
      t = parents.get(t.parentId);
    }
  }
  return [...new Set([s, ...groups, n])];
}
export function setToolContext(s, n, id) {
  if (!n?.teamIds || (id && id !== "@none" && !n.teamIds.includes(id))) throw Error("Choose a current group.");
  const previous = n.toolContext;
  if (id) n.toolContext = id;
  else delete n.toolContext;
  try {
    availableConnections(s, n);
  } catch (error) {
    if (previous) n.toolContext = previous;
    else delete n.toolContext;
    throw error;
  }
}
export function availableConnections(s, n) {
  const attached = scopes(s, n).flatMap((group) => (group.toolsets || []).flatMap((asset) => asset.connections));
  return mergeConnections([...(n.tools || []), ...attached]);
}
export function effectiveConnections(s, p) {
  return availableConnections(s, p).flatMap((server) => {
    const off = Object.hasOwn(p.disabledTools || {}, server.name) ? p.disabledTools[server.name] : [];
    if (off.includes("*")) return [];
    if (!server.tools) return [server];
    const tools = server.tools.filter((name) => !off.includes(name));
    return tools.length ? [{ ...server, tools }] : [];
  });
}
export function attachAsset(s, target, asset) {
  const before = target.toolsets || [];
  const next = {
    id: asset.id,
    name: asset.name,
    kind: asset.kind,
    notes: asset.notes,
    connections: structuredClone(asset.connections),
  };
  target.toolsets = [...before.filter((a) => a.id !== asset.id), next];
  try {
    availableConnections(s, target);
    for (const p of s.people) if (scopes(s, p).includes(target)) availableConnections(s, p);
  } catch (err) {
    target.toolsets = before;
    throw err;
  }
}
