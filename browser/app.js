"use strict";

const { presets } = timbreModel;
const routeButtons = [...document.querySelectorAll("[data-route]")];
const exampleEndpoints = ["Snare", "Piano"];
const MAX_CACHED_CLIPS = 36;
const audioCache = new Map();

const state = {
  from: 0,
  to: 1,
  route: "straight",
  control: null,
  steps: [],
  currentSound: null,
  spectrumWindow: "attack",
  judgments: new Map(),
};
let previewFrame = 0;

const player = createPlayer({
  onSound: showSound,
  onStatus: status => { byId("status").textContent = status; },
  onPlaying: playing => { byId("stop").disabled = !playing; },
});
const mapView = createMapView(timbreModel, {
  onPreset: preset => player.play([makeSound(preset.point, preset.name)]),
  onPoint: auditionMapPoint,
  onStep: index => player.play([stepSound(index)]),
  onMove: bendPath,
  onMidpoint: point => player.play([makeSound(point, "Path midpoint")]),
  onDragStart: () => player.stop(),
  getMidpoint: pathMidpoint,
});

function makeSound(point, name, { step = -1, original } = {}) {
  const controls = original ?? decode(timbreModel, point);
  const cacheKey = controls.map(value => value.toFixed(6)).join(",");
  if (!audioCache.has(cacheKey)) {
    if (audioCache.size >= MAX_CACHED_CLIPS) {
      audioCache.delete(audioCache.keys().next().value);
    }
    audioCache.set(cacheKey, synthesize(controls));
  }
  return { point, name, step, controls, samples: audioCache.get(cacheKey) };
}

function stepSound(index) {
  let name = `Step ${index + 1}`;
  if (index === 0) name += ` · ${presets[state.from].name}`;
  if (index === PATH_INTERVALS) name += ` · ${presets[state.to].name}`;
  return makeSound(state.steps[index], name, { step: index });
}

function auditionMapPoint(point) {
  const label = point.map(value => value.toFixed(2)).join(", ");
  player.play([makeSound(point, `Map point · ${label}`)]);
}

function showSound(sound) {
  state.currentSound = sound;
  selectStep(sound.step);
  mapView.showProbe(sound.point, sound.step < 0);
  const [toneMix, attack] = sound.controls;
  byId("sound-name").textContent = sound.name;
  byId("attack-value").textContent = `${(attackSeconds(attack) * 1000).toFixed(1)} ms`;
  byId("pitch-value").textContent = `${Math.round(toneMix * 100)}%`;
  drawSpectrum(sound.samples, state.spectrumWindow);
}

function selectStep(step) {
  mapView.selectStep(step);
  Array.from(byId("step-buttons").children).forEach((button, index) => {
    button.setAttribute("aria-pressed", index === step);
  });
}

function pathMidpoint() {
  const straightMidpoint = midpointBetween(presets[state.from].point, presets[state.to].point);
  return state.control ? midpointBetween(straightMidpoint, state.control) : straightMidpoint;
}

function judgmentKey() {
  const key = [state.from, state.to, state.route];
  if (state.route === "custom") key.push(...state.control);
  return key.join(":");
}

function updatePath(selection) {
  const start = presets[state.from].point;
  const end = presets[state.to].point;
  const control = state.control ?? midpointBetween(start, end);
  const { steps, length } = samplePath(start, control, end);

  state.steps = steps;
  mapView.renderPath(start, control, end, steps, state.control !== null);
  selectStep(selection);
  const spacing = (length / PATH_INTERVALS).toFixed(2);
  byId("distance").textContent = `Length ${length.toFixed(2)} · step ${spacing} latent units`;
  byId("judgment").value = state.judgments.get(judgmentKey()) ?? "";

  const endpointNames = [presets[state.from].name, presets[state.to].name];
  const hasExampleEndpoints = exampleEndpoints.every(name => endpointNames.includes(name));
  for (const button of routeButtons) {
    const route = button.dataset.route;
    button.disabled = route !== "straight" && !hasExampleEndpoints;
    button.setAttribute("aria-pressed", route === state.route);
  }
}

function selectRoute(route) {
  player.stop();
  cancelAnimationFrame(previewFrame);
  state.route = route;
  state.control = timbreModel.routes[route] ?? null;
  updatePath(0);
  showSound(stepSound(0));
}

function bendPath(midpoint) {
  const straightMidpoint = midpointBetween(presets[state.from].point, presets[state.to].point);
  // At t = 0.5 the curve is halfway between its control point and the endpoints' midpoint.
  state.control = midpoint.map((value, axis) => 2 * value - straightMidpoint[axis]);
  state.route = "custom";
  const middleStep = PATH_INTERVALS / 2;
  updatePath(middleStep);

  cancelAnimationFrame(previewFrame);
  previewFrame = requestAnimationFrame(() => showSound(stepSound(middleStep)));
}

function changeEndpoint(field) {
  const other = field === "from" ? "to" : "from";
  const previous = state[field];
  state[field] = Number(byId(field).value);
  if (state[field] === state[other]) state[other] = previous;
  byId(other).value = state[other];
  selectRoute("straight");
}

function setupPathControls() {
  for (const field of ["from", "to", "preset-source"]) {
    presets.forEach((preset, index) => byId(field).add(new Option(preset.name, index)));
  }
  for (const field of ["from", "to"]) {
    byId(field).value = state[field];
    byId(field).addEventListener("change", () => changeEndpoint(field));
  }
  for (const button of routeButtons) {
    button.addEventListener("click", () => selectRoute(button.dataset.route));
  }
}

function setupListeningControls() {
  for (let index = 0; index <= PATH_INTERVALS; index++) {
    const number = String(index + 1);
    appendButton(byId("step-buttons"), number, () => player.play([stepSound(index)]), `Step ${number}`);
  }
  for (let index = 0; index < PATH_INTERVALS; index++) {
    appendButton(byId("pair-buttons"), `${index + 1} → ${index + 2}`, () => {
      player.play([stepSound(index), stepSound(index + 1)]);
    });
  }
  byId("sequence").addEventListener("click", () => {
    player.play(state.steps.map((_, index) => stepSound(index)));
  });
  byId("stop").addEventListener("click", () => player.stop("Stopped"));
  byId("judgment").addEventListener("change", event => {
    state.judgments.set(judgmentKey(), event.target.value);
  });

  for (const [id, label] of [["original", "original"], ["reconstruction", "rebuilt"]]) {
    byId(id).addEventListener("click", () => {
      const preset = presets[Number(byId("preset-source").value)];
      const original = id === "original" ? preset.original : undefined;
      player.play([makeSound(preset.point, `${preset.name} · ${label}`, { original })]);
    });
  }
}

function setupSpectrumControls() {
  const windows = ["attack", "body"];
  for (const windowName of windows) {
    byId(windowName).addEventListener("click", () => {
      state.spectrumWindow = windowName;
      for (const id of windows) {
        byId(id).setAttribute("aria-pressed", id === windowName);
      }
      drawSpectrum(state.currentSound.samples, windowName);
    });
  }
  drawSpectrumGrid();
}

setupPathControls();
setupListeningControls();
setupSpectrumControls();
selectRoute("straight");
