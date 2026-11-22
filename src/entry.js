import { documentPage, pageUrl } from "./routes.js";

const here = new URL(location.href);
const entry = document.body.dataset.page || "home";
const page = documentPage(here, entry);
if (here.searchParams.get("example") === "bulletin") {
  import("./bulletin-view.js").then(({ mountBulletin }) => mountBulletin());
} else if (here.hash === "#presets" || (here.protocol === "file:" && entry !== "home")) {
  location.replace(pageUrl(page));
} else {
  import("./main.js");
}
