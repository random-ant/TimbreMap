"use strict";

const el = id => document.getElementById(id);
const grid = el("recorded-grid");
const slider = el("pitch");
const player = new Audio();
const names = ["C","C♯","D","D♯","E","F","F♯","G","G♯","A","A♯","B"];
const noteName = midi => names[midi % 12] + (Math.floor(midi / 12) - 1);
// Translate the learned coordinates together so distances and directions are preserved.
const mapNotes = [...recordedNotes, ...pianoNotes].map(note => ({
  ...note, xy: note.xy.map((value, axis) => value - snare.xy[axis])
}));
const snareHit = {...snare, xy: [0, 0]};
function noteAt(item, pitch) {
  return item.hit ?? item.notes.get(pitch);
}
const instruments = new Map();
let selected;
let playbackId = 0;
let pitchTimer;
let scaleTimer;
let runId = 0;
let scalePlaying = false;
let comparingSounds = false;
let blendFrame;
let comparisonAbort;
const comparisonPlayers = new Set();

const families = {
  Woodwinds: {ASax:"#50cba1", Bn:"#99d897", ClBb:"#64c8ba", Fl:"#a9e5cd", Ob:"#77c793"},
  Brass: {BTb:"#eda073", Hn:"#f9dda2", Tbn:"#edb563", TpC:"#f3cb79"},
  Strings: {Cb:"#a69ae9", Va:"#c097df", Vc:"#b7a4ed", Vn:"#dbb1e9"},
  Percussion: {Snr:"#f8ff36"},
  Keyboard: {Pno:"#72bcff"},
  Miscellaneous: {Acc:"#e395a7"},
};

function svg(tag, attributes, parent = grid) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  parent.append(node);
  return node;
}

for (const note of mapNotes) {
  if (!instruments.has(note.code)) instruments.set(note.code, {name: note.name, notes: new Map()});
  instruments.get(note.code).notes.set(note.pitch, note);
}
instruments.set(snare.code, {name: snare.name, notes: new Map(), hit: snareHit});
const pitches = mapNotes.map(note => note.pitch);
slider.min = Math.min(...pitches);
slider.max = Math.max(...pitches);
slider.value = 60;
const highlightKey = createPiano(+slider.min, +slider.max, noteName, auditionPitch);
el("low").textContent = noteName(+slider.min);
el("high").textContent = noteName(+slider.max);

const limits = [0,1].map(axis => {
  const values = mapNotes.map(note => note.xy[axis]);
  const radius = Math.max(...values.map(Math.abs));
  return [-radius, radius];
});
const scale = Math.min(255 / limits[0][1], 182.5 / limits[1][1]);
const plotX = x => 300 + x * scale;
const plotY = y => 220 - y * scale;
for (let x = Math.ceil(limits[0][0]); x <= limits[0][1]; x++) {
  svg("line", {x1:plotX(x), x2:plotX(x), y1:18, y2:410});
  svg("text", {x:plotX(x), y:428}).textContent = x;
}
for (let y = Math.ceil(limits[1][0]); y <= limits[1][1]; y++) {
  svg("line", {x1:26, x2:577, y1:plotY(y), y2:plotY(y)});
  svg("text", {x:4, y:plotY(y)}).textContent = y;
}

const trajectory = svg("path", {
  fill: "none", stroke: "var(--cyan)", opacity: .32, "stroke-width": 1.5,
  "pointer-events": "none",
});

const trailLayer = svg("g", {"pointer-events":"none", "aria-hidden":"true"});
const nameLayer = svg("g", {class: "map-names", "pointer-events": "none"});
let labelFrame;

function placeNames() {
  const unit = 1 / grid.getScreenCTM().a;
  const occupied = [];
  const visible = [];
  for (const item of instruments.values()) {
    if (item.mapName.style.display === "none") continue;
    // Read the animated position so labels follow the dots between pitches.
    const transform = new DOMMatrix(getComputedStyle(item.marker).transform);
    const x = transform.e, y = transform.f;
    occupied.push({left:x-7*unit, right:x+7*unit, top:y-7*unit, bottom:y+7*unit});
    visible.push({item, x, y});
  }
  if (blendDot.style.display !== "none") {
    const x = blendDot.cx.baseVal.value, y = blendDot.cy.baseVal.value;
    occupied.push({left:x-12, right:x+12, top:y-12, bottom:y+12});
  }
  for (const {item, x, y} of visible) {
    const {width, height, dx, dy} = item.labelMetrics;
    // Search progressively farther from the dot, keeping the whole text box
    // inside the axes and leaving space around every marker and placed name.
    let best;
    for (let gap = 7*unit; !best && gap < 600; gap += 2*unit) {
      for (let angle = 0; angle < 24; angle++) {
        const radians = angle * Math.PI / 12;
        const cx = x + Math.cos(radians) * (gap + width / 2);
        const cy = y + Math.sin(radians) * (gap + height / 2);
        const left = cx - width / 2, top = cy - height / 2;
        const box = {left, top, right:left + width, bottom:top + height};
        if (left < 28 || top < 12 || box.right > 590 || box.bottom > 407) continue;
        if (occupied.some(r => left < r.right && box.right > r.left &&
                               top < r.bottom && box.bottom > r.top)) continue;
        best = box;
        break;
      }
    }
    if (best) {
      occupied.push(best);
      item.mapName.setAttribute("transform", `translate(${best.left-dx} ${best.top-dy})`);
    }
  }
}

function followMovingDots() {
  cancelAnimationFrame(labelFrame);
  const finish = performance.now() + (scalePlaying ? scaleFadeMs + 40 : 260);
  function frame() {
    placeNames();
    if (performance.now() < finish) labelFrame = requestAnimationFrame(frame);
  }
  frame();
}

function stop() {
  runId++;
  el("play-path").textContent = "Play 10 steps";
  scalePlaying = false;
  grid.classList.remove("scale-transition");
  trailLayer.replaceChildren();
  comparingSounds = false;
  comparisonAbort?.abort();
  cancelAnimationFrame(blendFrame);
  for (const audio of comparisonPlayers) audio.pause();
  comparisonPlayers.clear();
  blendDot.style.display = "none";
  el("sound-compare").textContent = "Compare sounds";
  clearTimeout(scaleTimer);
  el("scale-play").textContent = "Major scale from lowest note";
  el("chromatic-play").textContent = "Chromatic from current note";
  stopClip();
}

function stopClip() {
  clearTimeout(pitchTimer);
  playbackId++;
  player.pause();
  el("playing").textContent = "";
}

function audition(code) {
  stop();
  return playClip(code);
}

async function playClip(code) {
  stopClip();
  const id = playbackId;
  selected = code;
  render();
  const note = noteAt(instruments.get(code), +slider.value);
  if (!note) {
    el("playing").textContent = instruments.get(code).name + " has no recording at " + noteName(+slider.value) + ".";
    return;
  }
  player.dataset.file = note.file;
  player.src = "recorded/audio/" + note.file;
  try {
    await player.play();
    if (id === playbackId) {
      el("playing").textContent = note === snareHit ? "Snare drum (unpitched)" :
        [note.name, noteName(note.pitch), note.dynamic].join(" \u00b7 ");
    }
  } catch {
    if (id === playbackId) {
      stop();
      el("playing").textContent = "Could not play this recording.";
    }
  }
}

function render() {
  window.refreshRecordingPath?.();
  const pitch = +slider.value;
  el("chromatic-play").disabled = !comparisonSequence(pitch).length;
  highlightKey(pitch);
  el("note").textContent = noteName(pitch);
  slider.setAttribute("aria-valuetext", noteName(pitch));
  el("sound-compare").disabled = !notesAt(pitch).length;
  const active = instruments.get(selected);
  trajectory.setAttribute("stroke", active?.color ?? "var(--cyan)");
  trajectory.setAttribute("d", active?.checkbox.checked && active.notes.has(pitch) ? active.path : "");
  for (const [code, item] of instruments) {
    const note = noteAt(item, pitch);
    const visible = item.checkbox.checked && Boolean(note);
    item.mapName.style.display = visible ? "" : "none";
    item.button.disabled = !visible;
    item.button.setAttribute("aria-pressed", selected === code);
    item.marker.style.opacity = visible ? "1" : "0";
    item.marker.style.pointerEvents = visible ? "auto" : "none";
    item.circle.setAttribute("stroke", selected === code ? "white" : "none");
    if (note) item.marker.style.transform = "translate(" + plotX(note.xy[0]) + "px," + plotY(note.xy[1]) + "px)";
  }
  followMovingDots();
}

for (const [family, palette] of Object.entries(families)) {
  const heading = document.createElement("h3");
  heading.textContent = family;
  el("instruments").append(heading);
  for (const [code, color] of Object.entries(palette)) addInstrument(code, color);
}

function addInstrument(code, color) {
  const item = instruments.get(code);
  item.color = color;
  item.marker = svg("g", {class:"instrument-point"});
  item.marker.style.setProperty("--ink", color);
  item.circle = svg("circle", {r:7, fill:color, "stroke-width":2}, item.marker);
  item.mapName = svg("text", {x:0, y:0}, nameLayer);
  item.mapName.style.fill = color;
  item.mapName.textContent = code;
  const box = item.mapName.getBBox();
  item.labelMetrics = {width:box.width+4, height:box.height+3, dx:box.x-2, dy:box.y-1.5};
  svg("title", {}, item.marker).textContent = item.name;
  item.marker.addEventListener("click", () => audition(code));
  item.button = document.createElement("button");
  const ordered = [...item.notes.values()].sort((a,b) => a.pitch - b.pitch);
  item.path = ordered.map((note, i) => {
    const command = i && ordered[i - 1].pitch === note.pitch - 1 ? "L" : "M";
    return command + plotX(note.xy[0]) + " " + plotY(note.xy[1]);
  }).join(" ");
  item.button.textContent = "▶";
  item.button.setAttribute("aria-label", "Audition " + item.name);
  item.button.title = "Audition " + item.name;
  const label = document.createElement("label");
  const caption = document.createElement("span");
  caption.textContent = code + " · " + item.name;
  const range = document.createElement("small");
  range.textContent = item.hit ? "Unpitched, fixed at (0, 0)" : noteName(ordered[0].pitch) + "–" + noteName(ordered.at(-1).pitch);
  caption.append(range);
  item.button.style.setProperty("--ink", color);
  item.button.addEventListener("click", () => audition(code));
  item.checkbox = document.createElement("input");
  item.checkbox.type = "checkbox";
  item.checkbox.checked = true;
  item.checkbox.setAttribute("aria-label", "Include " + item.name + " in comparison");
  item.checkbox.addEventListener("change", updateSelection);
  const row = document.createElement("div");
  row.className = "instrument-row";
  label.append(item.checkbox, caption);
  row.style.setProperty("--ink", color);
  row.append(label, item.button);
  el("instruments").append(row);
}
const blendDot = svg("circle", {
  r: 9, fill: "none", stroke: "white", "stroke-width": 3, "pointer-events": "none"
});
selected = mapNotes.find(note => note.pitch === +slider.value)?.code;
slider.addEventListener("input", () => {
  stop();
  render();
  if (selected && !instruments.get(selected).hit && el("follow").checked) {
    pitchTimer = setTimeout(() => audition(selected), 80);
  }
});
function updateSelection() {
  stop();
  if (!instruments.get(selected)?.checkbox.checked) {
    selected = [...instruments.keys()].find(code => instruments.get(code).checkbox.checked);
  }
  const sequence = comparisonSequence();
  el("scale-play").disabled = !sequence.length;
  el("scale-info").textContent = sequence.length
    ? names[sequence[0].pitch % 12] + " major · " + noteName(sequence[0].pitch) + "–" +
      noteName(sequence.at(-1).pitch)
    : "Check a pitched instrument to compare across ranges.";
  render();
}

for (const [id, checked] of [["select-all", true], ["select-none", false]]) {
  el(id).addEventListener("click", () => {
    for (const item of instruments.values()) item.checkbox.checked = checked;
    updateSelection();
  });
}

const majorDegrees = [0, 2, 4, 5, 7, 9, 11];
function comparisonSequence(startPitch) {
  const voices = Object.values(families).flatMap(Object.keys)
    .filter(code => instruments.get(code).checkbox.checked);
  
  const available = voices.flatMap(code => [...instruments.get(code).notes.keys()]);
  if (!available.length) return [];
  const tonic = Math.min(...available);
  const end = Math.min(100, Math.max(...available)); // E7 ceiling
  const sequence = [];
  for (let pitch = startPitch ?? tonic; pitch <= end; pitch++) {
    if (startPitch === undefined && !majorDegrees.includes((pitch - tonic) % 12)) continue;
    const notes = pitchedNotesAt(pitch);
    if (notes.length) sequence.push({pitch, notes});
  }
  return sequence;
}

function pitchedNotesAt(pitch) {
  return notesAt(pitch).filter(note => Number.isInteger(note.pitch));
}

function notesAt(pitch) {
  return Object.values(families).flatMap(Object.keys)
    .filter(code => instruments.get(code).checkbox.checked)
    .map(code => noteAt(instruments.get(code), pitch))
    .filter(Boolean);
}

// Buffer the local WAVs before starting a group so disk reads do not stagger its attacks.
async function preparePlayers(notes, signal) {
  return Promise.all(notes.map(note => new Promise((resolve, reject) => {
    const audio = new Audio();
    comparisonPlayers.add(audio);
    function finish(error) {
      signal.removeEventListener("abort", cancel);
      audio.oncanplay = audio.onerror = null;
      if (error) reject(error);
      else resolve(audio);
    }
    const cancel = () => finish(new Error("Stopped"));
    signal.addEventListener("abort", cancel, {once: true});
    audio.oncanplay = () => finish();
    audio.onerror = () => finish(new Error("Recording unavailable"));
    audio.dataset.file = note.file;
    audio.preload = "auto";
    audio.src = "recorded/audio/" + note.file;
    audio.load();
  })));
}

function playbackError(run) {
  if (run !== runId) return;
  stop();
  el("playing").textContent = "Could not play this recording.";
}

// Stretch comparison previews while preserving their recorded concert pitch.
const comparisonRate = 0.5;
const beatMs = 1100;
const scaleFadeMs = 320;

function slowPreview(audio) {
  audio.preservesPitch = true;
  audio.playbackRate = comparisonRate;
}

async function compareSounds() {
  stop();
  const notes = notesAt(+slider.value);
  if (!notes.length) return;
  comparingSounds = true;
  comparisonAbort = new AbortController();
  const run = runId;
  el("sound-compare").textContent = "Stop comparison";
  try {
    const players = await preparePlayers(notes, comparisonAbort.signal);
    if (run !== runId) return;
    players.forEach(slowPreview);
    const fadeSeconds = Math.min(.72, ...players.map(audio => audio.duration * .45));
    function position(from, to, amount) {
      const [x, y] = from.xy.map((value, axis) => value + (to.xy[axis] - value) * amount);
      blendDot.setAttribute("cx", plotX(x));
      blendDot.setAttribute("cy", plotY(y));
      placeNames();
    }
    position(notes[0], notes[0], 0);
    blendDot.style.display = "";
    await players[0].play();
    if (run !== runId) return;
    el("playing").textContent = notes[0].name;

    let index = 0;
    let blending = false;
    function frame() {
      if (run !== runId) return;
      const outgoing = players[index];
      const incoming = players[index + 1];
      if (!incoming && outgoing.ended) return stop();
      if (incoming && outgoing.duration - outgoing.currentTime <= fadeSeconds) {
        if (!blending) {
          blending = true;
          incoming.volume = 0;
          incoming.play().catch(() => playbackError(run));
        }
        // Drive BOTH gains and the ring from the incoming recording's playback
        // clock. While that clip is buffering the ring stays at the old voice.
        const amount = Math.min(1, incoming.currentTime / fadeSeconds);
        outgoing.volume = 1 - amount;
        incoming.volume = amount;
        position(notes[index], notes[index + 1], amount);
        const percent = Math.round(100 * amount);
        el("playing").textContent = notes[index].name + " " + (100 - percent) + "% · " +
          notes[index + 1].name + " " + percent + "%";
        if (amount >= 1) {
          outgoing.pause();
          index++;
          blending = false;
          el("playing").textContent = notes[index].name;
        }
      }
      blendFrame = requestAnimationFrame(frame);
    }
    frame();
  } catch {
    playbackError(run);
  }
}

async function auditionPitch(pitch) {
  stop();
  slider.value = pitch;
  render();
  const notes = pitchedNotesAt(pitch);
  if (!notes.length) {
    el("playing").textContent = "No checked pitched instrument has a recording at " + noteName(pitch) + ".";
    return;
  }
  comparisonAbort = new AbortController();
  const run = runId;
  try {
    const players = await preparePlayers(notes, comparisonAbort.signal);
    if (run !== runId) return;
    await playTogether(players, false);
    if (run === runId) el("playing").textContent = noteName(pitch) + " · " + notes.map(note => note.name).join(", ");
  } catch {
    playbackError(run);
  }
}

function playTogether(players, slow) {
  return Promise.all(players.map(audio => {
    if (slow) slowPreview(audio);
    audio.volume = 1 / players.length;
    return audio.play();
  }));
}

// Match the marker's linear movement to the crossfade between the two recorded pitches.
function crossfadeScale(outgoing, incoming, fromNotes, toNotes) {
  const start = performance.now();
  const moving = [];
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    for (const note of toNotes) {
      const from = fromNotes.find(prior => prior.code === note.code);
      if (!from) continue;
      const item = instruments.get(note.code);
      moving.push({item, x:plotX(from.xy[0]), y:plotY(from.xy[1])});
    }
  }
  let lastTrail = start;
  function frame(now) {
    const amount = Math.max(0, Math.min(1, (now - start) / scaleFadeMs));
    for (const audio of outgoing) audio.volume = (1 - amount) / outgoing.length;
    for (const audio of incoming) audio.volume = amount / incoming.length;
    if (now - lastTrail >= 40 || amount === 1) {
      for (const point of moving) {
        const position = new DOMMatrix(getComputedStyle(point.item.marker).transform);
        const segment = svg("path", {
          d:"M" + point.x + " " + point.y + " L" + position.e + " " + position.f,
          stroke:point.item.color, "stroke-width":2, "stroke-linecap":"round"
        }, trailLayer);
        segment.animate([{opacity:.8}, {opacity:0}], {duration:550, fill:"forwards"})
          .onfinish = () => segment.remove();
        point.x = position.e;
        point.y = position.f;
      }
      lastTrail = now;
    }
    if (amount < 1) {
      blendFrame = requestAnimationFrame(frame);
    } else {
      for (const audio of outgoing) {
        audio.pause();
        comparisonPlayers.delete(audio);
      }
    }
  }
  blendFrame = requestAnimationFrame(frame);
}

function startScale(buttonId) {
  stop();
  const chromatic = buttonId === "chromatic-play";
  const sequence = comparisonSequence(chromatic ? +slider.value : undefined);
  if (!sequence.length) return;
  const tonic = sequence[0].pitch;
  scalePlaying = buttonId;
  comparisonAbort = new AbortController();
  const run = runId;
  el(buttonId).textContent = chromatic ? "Stop chromatic scale" : "Stop major scale";

  let previousPlayers = [];
  let previousNotes = [];
  grid.style.setProperty("--scale-fade", scaleFadeMs + "ms");

  async function step(index) {
    if (run !== runId) return;
    if (index === sequence.length) return stop();
    const {pitch, notes} = sequence[index];
    try {
      const players = await preparePlayers(notes, comparisonAbort.signal);
      if (run !== runId) return;
      const transitioning = previousPlayers.length > 0;
      await Promise.all(players.map(audio => {
        slowPreview(audio);
        audio.volume = transitioning ? 0 : 1 / players.length;
        return audio.play();
      }));
      if (run !== runId) return;
      grid.classList.toggle("scale-transition", transitioning);
      slider.value = pitch;
      render();
      el("playing").textContent = noteName(pitch) + " \u00b7 " + notes.map(note => note.name).join(", ");
      if (transitioning) crossfadeScale(previousPlayers, players, previousNotes, notes);
      previousPlayers = players;
      previousNotes = notes;
      const duration = !chromatic && (pitch - tonic) % 12 === 0 ? 2 * beatMs : beatMs;
      scaleTimer = setTimeout(() => step(index + 1), duration);
    } catch {
      playbackError(run);
    }
  }
  step(0);
}

el("sound-compare").addEventListener("click", () => {
  if (comparingSounds) stop();
  else compareSounds();
});
for (const id of ["scale-play", "chromatic-play"]) {
  el(id).addEventListener("click", () => {
    if (scalePlaying === id) stop();
    else startScale(id);
  });
}
el("stop").addEventListener("click", stop);
player.addEventListener("ended", () => { el("playing").textContent = ""; });
updateSelection();
