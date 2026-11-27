import { streetLive } from "./live-scenes.js";
import { drawIcons, icon } from "./visuals.js";

// A moving resident needs another picture. Only a camera change or a resident
// entering or leaving the open floor needs new label positions.
export function streetPlaybackView(canvas, city, project, resolve, painter, toolbar, ui, redrawCamera) {
  const live = streetLive(canvas, city, project, resolve);
  const paths = document.createElement("button");
  paths.type = "button";
  paths.className = "street-layer-toggle";
  paths.innerHTML = icon("walkway") + "<span>Walkways</span>";
  paths.setAttribute("aria-label", "Walkways");
  paths.title = "Show walkable paths and crossings";
  paths.setAttribute("aria-pressed", String(!!ui.showWalkways));
  toolbar.append(paths);
  drawIcons(paths);
  const warning = document.createElement("output");
  warning.className = "city-route-warning";
  warning.hidden = true;
  toolbar.parentElement.append(warning);
  const pane = canvas.closest(".orbit-pane");
  let camera, ratio, cut, labels, lastHidden, scheduled = 0, cameraDirty = false;

  function paint(changedCamera = false) {
    if (!camera) return;
    live.prepare(cut);
    const traffic = live.traffic(cut);
    const vehicles = String(traffic.reduce((sum, item) => sum + (item.mode !== "walk" ? 1 : 0), 0));
    if (pane.dataset.liveVehicles !== vehicles) pane.dataset.liveVehicles = vehicles;
    painter.draw(camera, ratio, live.network(cut, ui.showWalkways), traffic);
    live.paint(camera, cut);
    if (warning.textContent !== live.warning) {
      warning.textContent = live.warning;
      warning.hidden = !live.warning;
    }
    if (changedCamera || (cut?.amount > .72 && cut.hidden !== lastHidden)) labels();
    lastHidden = cut?.hidden;
  }
  function queue(cameraChanged = false) {
    cameraDirty ||= cameraChanged;
    if (!scheduled) scheduled = requestAnimationFrame(() => {
      scheduled = 0;
      if (cameraDirty) { cameraDirty = false; redrawCamera(); }
      else paint();
    });
  }
  paths.onclick = () => {
    ui.showWalkways = !ui.showWalkways;
    paths.setAttribute("aria-pressed", String(ui.showWalkways));
    paint();
  };
  return {
    moveCamera: () => queue(true),
    draw(view, pixelRatio, overlay, position) {
      if (scheduled) cancelAnimationFrame(scheduled);
      scheduled = 0;
      cameraDirty = false;
      camera = view; ratio = pixelRatio; cut = overlay; labels = position;
      paint(true);
    },
    set(frame, animate) {
      live.set(frame);
      if (animate) queue();
      else if (cameraDirty) redrawCamera();
      else {
        cancelAnimationFrame(scheduled);
        scheduled = 0;
        paint();
      }
    },
    dispose() {
      cancelAnimationFrame(scheduled);
      warning.remove();
      live.dispose();
    },
  };
}
