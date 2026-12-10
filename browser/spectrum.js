"use strict";

const FFT_SIZE = 4096;
const MIN_DISPLAY_HZ = 80;
const MAX_DISPLAY_HZ = 9600;
const BODY_OFFSET_SECONDS = 0.28;

function frequencySpectrum(samples, offsetSeconds) {
  const size = FFT_SIZE;
  const offset = Math.round(offsetSeconds * SAMPLE_RATE);
  const real = Float64Array.from({ length: size }, (_, i) => {
    const hann = 0.5 - 0.5 * Math.cos(TAU * i / (size - 1));
    return samples[offset + i] * hann;
  });
  const imaginary = new Float64Array(size);
  // Put samples in bit-reversed order for the iterative radix-2 FFT.
  for (let i = 1, j = 0; i < size; i++) {
    let bit = size >> 1;
    while (j & bit) {
      j ^= bit;
      bit >>= 1;
    }
    j ^= bit;
    if (i < j) [real[i], real[j]] = [real[j], real[i]];
  }
  // Combine adjacent transforms, doubling their width at each stage.
  for (let width = 2; width <= size; width *= 2) {
    for (let i = 0; i < width / 2; i++) {
      const cos = Math.cos(-TAU * i / width);
      const sin = Math.sin(-TAU * i / width);
      for (let j = i; j < size; j += width) {
        const paired = j + width / 2;
        const rotatedReal = real[paired] * cos - imaginary[paired] * sin;
        const rotatedImaginary = real[paired] * sin + imaginary[paired] * cos;
        real[paired] = real[j] - rotatedReal;
        imaginary[paired] = imaginary[j] - rotatedImaginary;
        real[j] += rotatedReal;
        imaginary[j] += rotatedImaginary;
      }
    }
  }
  return Array.from({ length: size / 2 }, (_, i) =>
    20 * Math.log10(Math.max(1e-6, Math.hypot(real[i], imaginary[i]) * 4 / size)));
}

function spectrumX(hz) {
  const position = Math.log(hz / MIN_DISPLAY_HZ) / Math.log(MAX_DISPLAY_HZ / MIN_DISPLAY_HZ);
  return 38 + position * 297;
}

const spectrumY = db => 124 - (Math.max(-75, Math.min(0, db)) + 75) / 75 * 110;

function drawSpectrumGrid() {
  const axis = byId("spectrum-head");
  for (const hz of [100, 250, 500, 1000, 2000, 4000, 8000]) {
    const x = spectrumX(hz);
    appendSvg("line", { x1: x, x2: x, y1: 14, y2: 124 }, axis);
    appendSvg("text", { x, y: 140, "text-anchor": "middle" }, axis, hz >= 1000 ? hz / 1000 + "k" : hz);
  }
  for (const db of [0, -25, -50, -75]) {
    const y = spectrumY(db);
    appendSvg("line", { x1: 38, x2: 335, y1: y, y2: y }, axis);
    appendSvg("text", { x: 32, y: y + 4, "text-anchor": "end" }, axis, db);
  }
  appendSvg("text", { x: 16, y: 140 }, axis, "dBFS");
  appendSvg("text", { x: 316, y: 152 }, axis, "Hz");
}

function drawSpectrum(samples, windowName) {
  const offset = windowName === "attack" ? 0 : BODY_OFFSET_SECONDS;
  const spectrum = frequencySpectrum(samples, offset);
  const firstBin = Math.ceil(MIN_DISPLAY_HZ * FFT_SIZE / SAMPLE_RATE);
  const lastBin = Math.floor(MAX_DISPLAY_HZ * FFT_SIZE / SAMPLE_RATE);
  const points = [];
  for (let i = firstBin; i <= lastBin; i++) {
    const x = spectrumX(i * SAMPLE_RATE / FFT_SIZE).toFixed(2);
    const y = spectrumY(spectrum[i]).toFixed(2);
    points.push(`${x},${y}`);
  }
  const line = "M " + points.join(" L ");
  byId("spectrum-line").setAttribute("d", line);
  byId("spectrum-fill").setAttribute("d", line + " L 335,124 38,124 Z");
}
