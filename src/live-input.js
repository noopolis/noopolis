import { parse } from "yaml";

export function sessionInput(files) {
  const settings = JSON.parse(files["live-session.json"]);
  const world = files[settings.world];
  const manifests = Object.fromEntries(Object.entries(files).filter(([path]) => path === "browser-agents.json" || path === "Spawnfile" || path.endsWith("/Spawnfile")));
  const parsed = parse(world);
  const segments = settings.world.split("/").slice(0, -1);
  const ref = parsed.spawnfile || (settings.world === "Simfile" ? "./Spawnfile" : "../Spawnfile");
  if (ref.startsWith("/") || /[:\\]/.test(ref)) throw Error("The linked Spawnfile must be inside this project.");
  for (const part of ref.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (!segments.length) throw Error("The linked Spawnfile is outside this project.");
      segments.pop();
    } else segments.push(part);
  }
  if (segments.at(-1) === "Spawnfile") segments.pop();
  const organizationRoot = segments.join("/");
  if (!Object.hasOwn(manifests, [...segments, "Spawnfile"].join("/"))) throw Error("The linked Spawnfile is missing from this project.");
  const publicVariables = Object.keys(parsed.variables || {}).filter(key => (parsed.variables[key].scope || "global") === "global");
  return { settings, world, manifests, seed: parsed.clock.seed, organizationRoot, publicVariables, places: parsed.places || {} };
}
