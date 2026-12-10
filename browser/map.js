"use strict";

const bounds = { left: 54, right: 557, top: 27, bottom: 401 };
const HANDLE_OFFSET = 29;
const KEYBOARD_MOVEMENT = {
  ArrowLeft: [-8, 0],
  ArrowRight: [8, 0],
  ArrowUp: [0, -8],
  ArrowDown: [0, 8],
};

function createMapView(model, { onPreset, onPoint, onStep, onMove, onMidpoint, onDragStart, getMidpoint }) {
  const map = byId("map");
  const handle = byId("handle");
  const fitPoints = [...model.cloud, ...model.presets.map(preset => preset.point)];
  const limits = [0, 1].map(axis => {
    const values = fitPoints.map(point => point[axis]);
    return [Math.min(...values), Math.max(...values)];
  });
  const [centerX, centerY] = limits.map(([min, max]) => (min + max) / 2);
  const plotCenterX = (bounds.left + bounds.right) / 2;
  const plotCenterY = (bounds.top + bounds.bottom) / 2;
  const scale = Math.min(
    (bounds.right - bounds.left) / (limits[0][1] - limits[0][0] + 1.2),
    (bounds.bottom - bounds.top) / (limits[1][1] - limits[1][0] + 1.2)
  );

  // Use one scale for both axes so the display preserves latent distances.
  function project([x, y]) {
    return [plotCenterX + (x - centerX) * scale, plotCenterY - (y - centerY) * scale];
  }

  function unproject([x, y]) {
    return [centerX + (x - plotCenterX) / scale, centerY - (y - plotCenterY) / scale];
  }

  function eventPosition(event) {
    const screenToMap = map.getScreenCTM().inverse();
    const position = new DOMPoint(event.clientX, event.clientY).matrixTransform(screenToMap);
    return [position.x, position.y];
  }

  function moveMidpoint([x, y]) {
    const bounded = [
      Math.max(bounds.left, Math.min(bounds.right, x)),
      Math.max(bounds.top + HANDLE_OFFSET, Math.min(bounds.bottom, y)),
    ];
    onMove(unproject(bounded));
  }

  function renderPath(start, control, end, steps, isBent) {
    const startPixel = project(start).join(" ");
    const endPixel = project(end).join(" ");
    const controlPixel = project(control).join(" ");
    const midpoint = project(curvePoint(start, control, end, 0.5));
    const handlePixel = [midpoint[0], midpoint[1] - HANDLE_OFFSET].join(" ");

    byId("curve").setAttribute("d", `M ${startPixel} Q ${controlPixel} ${endPixel}`);
    const straightGuide = isBent ? `M ${startPixel} L ${endPixel} ` : "";
    const handleGuide = `M ${midpoint.join(" ")} L ${handlePixel}`;
    byId("reference").setAttribute("d", straightGuide + handleGuide);
    handle.setAttribute("transform", `translate(${handlePixel})`);

    const markers = byId("markers");
    markers.replaceChildren();
    steps.forEach((point, index) => {
      const [x, y] = project(point);
      const marker = appendSvg("g", {
        transform: `translate(${x} ${y})`,
        role: "button",
        tabindex: "0",
        "aria-label": `Play step ${index + 1}`,
      }, markers);
      appendSvg("circle", { r: 10 }, marker);
      appendSvg("text", {}, marker, index + 1);
      bindSvgButton(marker, () => onStep(index));
    });
  }

  function selectStep(step) {
    Array.from(byId("markers").children).forEach((marker, index) => {
      marker.classList.toggle("selected", index === step);
    });
  }

  function showProbe(point, visible) {
    const [x, y] = project(point);
    const probe = byId("probe");
    probe.setAttribute("cx", x);
    probe.setAttribute("cy", y);
    probe.setAttribute("visibility", visible ? "visible" : "hidden");
  }

  drawMapGrid(model, project, onPreset);
  map.addEventListener("click", event => {
    const [x, y] = eventPosition(event);
    if (x >= bounds.left && x <= bounds.right && y >= bounds.top && y <= bounds.bottom) {
      onPoint(unproject([x, y]));
    }
  });

  let drag;
  handle.addEventListener("click", event => event.stopPropagation());
  handle.addEventListener("pointerdown", event => {
    if (event.button !== 0) return;
    event.stopPropagation();
    onDragStart();
    drag = { id: event.pointerId, cursor: eventPosition(event), midpoint: project(getMidpoint()) };
    handle.setPointerCapture(event.pointerId);
  });
  handle.addEventListener("pointermove", event => {
    if (drag?.id !== event.pointerId) return;
    const cursor = eventPosition(event);
    moveMidpoint(drag.midpoint.map((value, axis) => value + cursor[axis] - drag.cursor[axis]));
  });
  handle.addEventListener("lostpointercapture", () => {
    drag = undefined;
  });
  handle.addEventListener("keydown", event => {
    const delta = KEYBOARD_MOVEMENT[event.key];
    if (delta) {
      event.preventDefault();
      onDragStart();
      moveMidpoint(project(getMidpoint()).map((value, axis) => value + delta[axis]));
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onMidpoint(getMidpoint());
    }
  });

  return { renderPath, selectStep, showProbe };
}

function drawMapGrid(model, project, onPreset) {
  const grid = byId("grid");
  for (let tick = -10; tick <= 10; tick++) {
    const [x, y] = project([tick, tick]);
    if (x > bounds.left && x < bounds.right) {
      appendSvg("line", { x1: x, x2: x, y1: bounds.top, y2: bounds.bottom }, grid);
      appendSvg("text", { x, y: 417, "text-anchor": "middle" }, grid, tick);
    }
    if (y > bounds.top && y < bounds.bottom) {
      appendSvg("line", { x1: bounds.left, x2: bounds.right, y1: y, y2: y }, grid);
      appendSvg("text", { x: 43, y: y + 4, "text-anchor": "end" }, grid, tick);
    }
  }
  appendSvg("rect", {
    x: bounds.left,
    y: bounds.top,
    width: bounds.right - bounds.left,
    height: bounds.bottom - bounds.top,
    fill: "none",
    stroke: "#31455b",
  }, grid);
  appendSvg("text", { x: 305, y: 434, "text-anchor": "middle" }, grid, "Latent x");
  appendSvg("text", { x: 23, y: 215, "text-anchor": "middle", transform: "rotate(-90 23 215)" }, grid, "Latent y");
  const cloud = byId("cloud");
  model.cloud.forEach(point => {
    const [cx, cy] = project(point);
    appendSvg("circle", { cx, cy, r: 1.65 }, cloud);
  });
  const anchors = byId("anchors");
  const labelOffsets = [[-13, 5], [15, 5], [0, 30], [0, -14], [13, 4], [0, -13]];
  model.presets.forEach((preset, index) => {
    const [x, y] = project(preset.point);
    const [dx, dy] = labelOffsets[index];
    const anchor = appendSvg("g", {
      class: "anchor",
      transform: `translate(${x} ${y})`,
      role: "button",
      tabindex: "0",
      "aria-label": `Play ${preset.name}`,
    }, anchors);
    const alignment = dx < 0 ? "end" : dx > 0 ? "start" : "middle";
    appendSvg("text", { x: dx, y: dy, "text-anchor": alignment }, anchor, preset.name);
    appendSvg("circle", { r: 6 }, anchor);
    bindSvgButton(anchor, () => onPreset(preset));
  });
}

