"use strict";

const mix = (a, b, t) => a + (b - a) * t;
const editor = el("path-editor");
const from = el("path-from"), to = el("path-to");
const route = svg("g", {class: "recording-route"});
const curve = svg("path", {fill:"none", stroke:"var(--cyan)"}, route);
const stops = svg("g", {}, route);
const handle = svg("path", {d:"M0 -6 L6 0 L0 6 L-6 0 Z", fill:"white", tabindex:0,
  role:"button", "aria-label":"Bend path using arrow keys or drag"}, route);
let offset = [0, 0], points = [], endpoints, optionKey;

function changeRoute() {
  stop();
  offset = [0, 0];
  refreshRecordingPath();
}

function refreshRecordingPath() {
  const notes = notesAt(+slider.value);
  const key = notes.map(n => n.code).join(",");
  if (key !== optionKey) {
    optionKey = key;
    for (const select of [from, to]) {
      const previous = select.value;
      select.replaceChildren(...notes.map(n => new Option(n.name, n.code)));
      select.value = notes.some(n => n.code === previous) ? previous :
        (select === from ? notes[0] : notes.at(-1))?.code ?? "";
    }
    if (notes.length > 1 && from.value === to.value) {
      to.value = notes.find(n => n.code !== from.value).code;
    }
  }
  const enabled = notes.length >= 2 && from.value !== to.value;
  el("play-path").disabled = el("straighten").disabled = !enabled;
  route.style.display = editor.open && enabled ? "" : "none";
  if (!editor.open || !enabled) return;
  endpoints = [from, to].map(s => notes.find(n => n.code === s.value))
    .map(n => [plotX(n.xy[0]), plotY(n.xy[1])]);
  const [a,b] = endpoints;
  const mid = midpointBetween(a,b);
  const control = mid.map((v,i) => v + 2 * offset[i]);
  const diamond = mid.map((v,i) => v + offset[i]);
  curve.setAttribute("d", "M" + a + " Q" + control + " " + b);
  handle.setAttribute("transform", "translate(" + diamond + ") scale(" + 1 / grid.getScreenCTM().a + ")");
  points = samplePath(a, control, b, 9).steps;
  stops.replaceChildren();
  points.forEach(([cx,cy], i) => {
    const dot = svg("g", {transform:"translate(" + cx + " " + cy + ")", tabindex:0, role:"button",
      "aria-label":"Play step " + (i+1)}, stops);
    svg("circle", {class:"step-target", fill:"transparent"}, dot);
    svg("circle", {class:"step-mark", fill:"var(--plot)", stroke:"var(--cyan)"}, dot);
    svg("title", {}, dot).textContent = "Step " + (i + 1);
    const play = () => playRoute(i, false);
    dot.addEventListener("click", play);
    dot.addEventListener("keydown", e => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); play(); }
    });
  });
}
window.refreshRecordingPath = refreshRecordingPath;
from.onchange = to.onchange = changeRoute;
editor.ontoggle = () => { stop(); refreshRecordingPath(); };
el("straighten").onclick = changeRoute;
handle.onpointerdown = e => { stop(); handle.setPointerCapture(e.pointerId); };
handle.onpointermove = e => {
  if (!handle.hasPointerCapture(e.pointerId)) return;
  const p = new DOMPoint(e.clientX,e.clientY).matrixTransform(grid.getScreenCTM().inverse());
  const mid = midpointBetween(...endpoints);
  offset = [Math.max(12,Math.min(588,p.x))-mid[0], Math.max(12,Math.min(428,p.y))-mid[1]];
  refreshRecordingPath();
};
handle.onkeydown = e => {
  const delta = {ArrowLeft:[-4,0], ArrowRight:[4,0], ArrowUp:[0,-4], ArrowDown:[0,4]}[e.key];
  if (!delta) return;
  e.preventDefault();
  stop();
  offset = offset.map((v,i) => v + delta[i]);
  refreshRecordingPath();
};

function voicesForStep(index) {
  const [x,y] = points[index];
  const ranked = notesAt(+slider.value).map(note => ({note,
    distance: Math.hypot(x - plotX(note.xy[0]), y - plotY(note.xy[1]))}))
    .sort((a,b) => a.distance - b.distance);
  if (ranked[0].distance < .001) return [{note:ranked[0].note, gain:1}];
  const voices = ranked.slice(0,3).map(v => ({note:v.note, gain:1 / v.distance ** 2}));
  const total = voices.reduce((sum,v) => sum + v.gain, 0);
  return voices.map(v => ({note:v.note, gain:v.gain / total}));
}

async function playRoute(first, sequence) {
  stop();
  const run = runId;
  comparisonAbort = new AbortController();
  el("play-path").textContent = "Stop path";
  try {
    for (let i = first; i < (sequence ? points.length : first + 1); i++) {
      const voices = voicesForStep(i);
      const players = await preparePlayers(voices.map(v => v.note), comparisonAbort.signal);
      if (run !== runId) return;
      const [cx,cy] = points[i];
      blendDot.setAttribute("cx",cx);
      blendDot.setAttribute("cy",cy);
      grid.append(blendDot);
      blendDot.style.display = "";
      placeNames();
      el("playing").textContent = "Step " + (i+1) + "/10 · " +
        voices.map(v => v.note.name + " " + Math.round(v.gain * 100) + "%").join(", ");
      await Promise.all(players.map((audio,j) => { audio.volume = voices[j].gain; return audio.play(); }));
      await new Promise(resolve => setTimeout(resolve, sequence ? 800 : Math.max(...players.map(a => a.duration))*1000));
      if (run !== runId) return;
      for (const audio of players) { audio.pause(); comparisonPlayers.delete(audio); }
    }
    stop();
  } catch { playbackError(run); }
}
el("play-path").onclick = () => el("play-path").textContent === "Stop path" ? stop() : playRoute(0,true);
refreshRecordingPath();

const viewport = el("map-window");
let zoom = 1;
function setZoom(next) {
  const ratio = next / zoom;
  const x = viewport.scrollLeft + viewport.clientWidth / 2;
  const y = viewport.scrollTop + viewport.clientHeight / 2;
  grid.style.width = next * 100 + "%";
  viewport.scrollLeft = x * ratio - viewport.clientWidth / 2;
  viewport.scrollTop = y * ratio - viewport.clientHeight / 2;
  zoom = next;
  el("zoom-level").textContent = zoom + "\u00d7";
}

function sizeMapSymbols() {
  const unit = 1 / grid.getScreenCTM().a;
  grid.style.setProperty("--step-radius", 2.5 * unit + "px");
  grid.style.setProperty("--hit-radius", 7 * unit + "px");
  for (const item of instruments.values()) {
    item.circle.setAttribute("r", 5 * unit);
    item.mapName.style.fontSize = 12 * unit + "px";
    // Hidden SVG labels have no bounding box. Measure all before laying them out.
    const display = item.mapName.style.display;
    item.mapName.style.display = "";
    const box = item.mapName.getBBox();
    item.mapName.style.display = display;
    item.labelMetrics = {width:box.width+4*unit, height:box.height+2*unit,
      dx:box.x-2*unit, dy:box.y-unit};
  }
  blendDot.setAttribute("r", 7 * unit);
  refreshRecordingPath();
  placeNames();
}

el("map-zoom").oninput = e => setZoom(+e.target.value);
// Reserve room below the map for the full spectrum, including frequency labels.
const spectrumFigure = el("recorded-spectrum").closest("figure");
const resizeGrip = el("resize-grid");
let manualHeight;
let resizeDrag;
function fitMapWindow() {
  const top = viewport.getBoundingClientRect().top + window.scrollY;
  const available = document.documentElement.clientHeight - top - spectrumFigure.offsetHeight - 24;
  const maximum = Math.max(available, document.documentElement.clientHeight, 140);
  const height = Math.round(Math.max(140, Math.min(manualHeight ?? available, maximum)));
  viewport.style.height = height + "px";
  resizeGrip.setAttribute("aria-valuenow", height);
  resizeGrip.setAttribute("aria-valuemax", Math.ceil(maximum));
  resizeGrip.setAttribute("aria-valuetext", height + " pixels");
}
resizeGrip.addEventListener("pointerdown", event => {
  if (event.button !== 0 || resizeDrag) return;
  resizeDrag = {id:event.pointerId, y:event.clientY, height:viewport.offsetHeight};
  resizeGrip.setPointerCapture(event.pointerId);
});
resizeGrip.addEventListener("pointermove", event => {
  if (resizeDrag?.id !== event.pointerId) return;
  manualHeight = resizeDrag.height + event.clientY - resizeDrag.y;
  fitMapWindow();
});
resizeGrip.addEventListener("lostpointercapture", () => { resizeDrag = undefined; });
resizeGrip.addEventListener("keydown", event => {
  if (event.key === "Home") manualHeight = undefined;
  else if (event.key === "ArrowUp") manualHeight = viewport.offsetHeight - 16;
  else if (event.key === "ArrowDown") manualHeight = viewport.offsetHeight + 16;
  else return;
  event.preventDefault();
  fitMapWindow();
});

fitMapWindow();
window.addEventListener("resize", fitMapWindow);
const layoutObserver = new ResizeObserver(fitMapWindow);
for (const element of [editor, spectrumFigure, el("scale-info").parentElement, document.querySelector(".masthead")]) {
  layoutObserver.observe(element);
}
setZoom(+el("map-zoom").value);
viewport.scrollTop = (grid.clientHeight - viewport.clientHeight) / 2;

new ResizeObserver(sizeMapSymbols).observe(grid);

let pan;
viewport.addEventListener("pointerdown", e => {
  if (pan || e.button !== 0 || e.target.closest("[role=button], .instrument-point")) return;
  pan = {id:e.pointerId, x:e.clientX, y:e.clientY, left:viewport.scrollLeft, top:viewport.scrollTop};
  viewport.setPointerCapture(e.pointerId);
  viewport.classList.add("panning");
});
viewport.addEventListener("pointermove", e => {
  if (pan?.id !== e.pointerId) return;
  viewport.scrollLeft = pan.left + pan.x - e.clientX;
  viewport.scrollTop = pan.top + pan.y - e.clientY;
});
viewport.addEventListener("lostpointercapture", e => {
  if (pan?.id !== e.pointerId) return;
  pan = null;
  viewport.classList.remove("panning");
});

// Read the offline FFT frames against each playing element's actual clock and gain.
const canvas = el("recorded-spectrum");
const ctx = canvas.getContext("2d");
const decoded = new Map();
function drawSpectrum() {
  const power = new Float64Array(48);
  for (const audio of [player, ...comparisonPlayers]) {
    const file = audio.dataset.file;
    if (audio.paused || !audio.volume || !spectralFrames[file]) continue;
    if (!decoded.has(file)) decoded.set(file, atob(spectralFrames[file]));
    const frames = decoded.get(file);
    const frame = Math.min(Math.floor(audio.currentTime * 20), frames.length / 48 - 1);
    for (let i = 0; i < 48; i++) {
      const level = frames.charCodeAt(frame * 48 + i);
      if (level) power[i] += audio.volume ** 2 * 10 ** ((level - 255) / 30);
    }
  }
  ctx.clearRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle = "#50cba1";
  const width = canvas.width / 48;
  power.forEach((value,i) => {
    const height = Math.max(0, 1 + 10 * Math.log10(value) / 85) * canvas.height;
    ctx.fillRect(i * width,canvas.height-height,width-1,height);
  });
}
setInterval(drawSpectrum,50);
