"use strict";

function createPiano(low, high, nameOf, onPlay) {
  const keyboard = document.getElementById("piano");
  const viewport = keyboard.parentElement;
  const blackNotes = new Set([1, 3, 6, 8, 10]);
  const keys = new Map();
  let whiteCount = 0;
  let active;

  for (let pitch = low; pitch <= high; pitch++) {
    const black = blackNotes.has(pitch % 12);
    const key = document.createElement("button");
    key.type = "button";
    key.className = black ? "black-key" : "white-key";
    key.style.setProperty("--slot", black ? whiteCount - .31 : whiteCount++);
    key.title = nameOf(pitch);
    key.setAttribute("aria-label", "Play " + key.title);
    key.tabIndex = -1;
    if (pitch === low || pitch % 12 === 0) key.textContent = key.title;
    key.addEventListener("click", () => onPlay(pitch));
    key.addEventListener("keydown", event => {
      const next = {ArrowLeft: pitch - 1, ArrowRight: pitch + 1, Home: low, End: high}[event.key];
      if (next === undefined) return;
      event.preventDefault();
      const target = Math.max(low, Math.min(high, next));
      keys.get(target).focus();
      onPlay(target);
    });
    keyboard.append(key);
    keys.set(pitch, key);
  }
  const slots = whiteCount + (blackNotes.has(high % 12) ? .31 : 0);
  keyboard.style.setProperty("--slots", slots);
  keyboard.style.minWidth = slots * 18 + "px";

  return function highlight(pitch) {
    const key = keys.get(pitch);
    if (key === active) return;
    if (active) {
      active.removeAttribute("aria-current");
      active.tabIndex = -1;
    }
    key.setAttribute("aria-current", "true");
    key.tabIndex = 0;
    active = key;
    const left = key.offsetLeft;
    const right = left + key.offsetWidth;
    if (left < viewport.scrollLeft) viewport.scrollLeft = left;
    if (right > viewport.scrollLeft + viewport.clientWidth) viewport.scrollLeft = right - viewport.clientWidth;
  };
}
