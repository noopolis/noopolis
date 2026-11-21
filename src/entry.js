const example = new URLSearchParams(location.search).get("example");
if (example === "bulletin") {
  import("./bulletin-view.js").then(({ mountBulletin }) => mountBulletin());
} else {
  import("./main.js");
}
