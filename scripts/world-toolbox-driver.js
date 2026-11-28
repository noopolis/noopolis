// Opens or closes the Intervene list in the world toolbox, leaving it as it is when it already matches.
export async function openIntervene(scope, open = true) {
  const toggle = scope.getByRole("button", { name: "Intervene", exact: true });
  if ((await toggle.getAttribute("aria-expanded") === "true") !== open) await toggle.click();
}
