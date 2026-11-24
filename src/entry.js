import { documentPage, pageUrl } from "./routes.js";

const here = new URL(location.href);
const entry = document.body.dataset.page || "home";
const page = documentPage(here, entry);
if (here.searchParams.get("example") === "bulletin") {
  import("./bulletin-view.js").then(({ mountBulletin }) => mountBulletin());
} else if (here.hash === "#presets" || (here.protocol === "file:" && entry !== "home")) {
  const target = new URL(pageUrl(page));
  if (here.hash !== "#presets") {
    target.hash = here.hash;
    for (const key of ["place", "add"])
      if (here.searchParams.has(key)) target.searchParams.set(key, here.searchParams.get(key));
  }
  location.replace(target.href);
} else {
  import("./main.js");
}
