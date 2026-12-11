"use strict";

const PATH_INTERVALS = 4;
const ARC_SAMPLES = 384;

function midpointBetween(start, end) {
  return start.map((value, axis) => (value + end[axis]) / 2);
}

function curvePoint(start, control, end, progress) {
  return start.map((value, axis) => {
    const incoming = mix(value, control[axis], progress);
    const outgoing = mix(control[axis], end[axis], progress);
    return mix(incoming, outgoing, progress);
  });
}

function samplePath(start, control, end, intervals = PATH_INTERVALS) {
  // Approximate the curve's length with a polyline, then divide that length evenly.
  const samples = [start];
  const distances = [0];
  for (let i = 1; i <= ARC_SAMPLES; i++) {
    const point = curvePoint(start, control, end, i / ARC_SAMPLES);
    const [previousX, previousY] = samples[i - 1];
    const segmentLength = Math.hypot(point[0] - previousX, point[1] - previousY);
    samples.push(point);
    distances.push(distances[i - 1] + segmentLength);
  }

  const length = distances.at(-1);
  if (!length) return { steps: Array(intervals + 1).fill(start), length };
  const steps = [start];
  for (let step = 1; step < intervals; step++) {
    const target = length * step / intervals;
    const next = distances.findIndex(distance => distance >= target);
    const previous = next - 1;
    const progress = (target - distances[previous]) / (distances[next] - distances[previous]);
    steps.push(samples[previous].map((value, axis) => mix(value, samples[next][axis], progress)));
  }
  steps.push(end);
  return { steps, length };
}
