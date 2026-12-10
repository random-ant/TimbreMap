"use strict";

const SAMPLE_RATE = 48000;
const DURATION = 1.12;
const C4_FREQUENCY = 261.625565;
const TAU = 2 * Math.PI;
const mix = (a, b, t) => a + (b - a) * t;
const attackSeconds = value => 0.0008 * 200 ** value;

function kWeightedRms(samples) {
  // Two K-weighting stages from ITU-R BS.1770 for 48 kHz, with no silence gate.
  const stages = [
    [[1.53512485958697, -2.69169618940638, 1.19839281085285], [-1.69065929318241, 0.73248077421585]],
    [[1, -2, 1], [-1.99004745483398, 0.99007225036621]]
  ];
  let data = Float64Array.from(samples);
  for (const [[b0, b1, b2], [a1, a2]] of stages) {
    let x1 = 0;
    let x2 = 0;
    let y1 = 0;
    let y2 = 0;
    data = data.map(x => {
      const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      [x2, x1, y2, y1] = [x1, x, y1, y];
      return y;
    });
  }
  return Math.sqrt(data.reduce((sum, value) => sum + value * value, 0) / data.length);
}

function synthesize(controls) {
  // Control order matches the feature list exported by train.py.
  const [
    toneMix, attack, decay, sustain, noiseDecay,
    noiseColor, brightness, oddBias, inharmonicity, body,
  ] = controls;
  const samples = new Float32Array(Math.round(SAMPLE_RATE * DURATION));
  const attackTime = attackSeconds(attack);
  const toneDecay = mix(0.055, 0.94, decay ** 1.35);
  const noiseTime = mix(0.016, 0.36, noiseDecay ** 1.6);
  const cutoff = mix(620, 9000, noiseColor);
  const filter = 1 - Math.exp(-TAU * cutoff / SAMPLE_RATE);
  const pitchGain = toneMix ** 1.65;
  const noiseGain = (1 - toneMix) ** 1.7;
  // Stiffness stretches upper partials while leaving the fundamental at C4.
  const stiffness = 0.00155 * inharmonicity ** 2;
  const partials = Array.from({ length: 16 }, (_, i) => {
    const harmonic = i + 1;
    const frequency = harmonic * C4_FREQUENCY * Math.sqrt((1 + stiffness * harmonic ** 2) / (1 + stiffness));
    const parityGain = harmonic % 2 ? 1 : 1 - 0.97 * oddBias;
    const amplitude = parityGain / harmonic ** mix(2.6, 0.9, brightness);
    const lifetime = toneDecay / (1 + i * mix(0.16, 0.018, sustain));
    return { phaseRate: TAU * frequency, amplitude, lifetime, phase: i * 1.618 };
  });
  // Each membrane mode has a frequency, amplitude, and decay time.
  const modes = [
    [173, 0.62, 0.061],
    [294, 0.38, 0.042],
    [447, 0.21, 0.026],
  ];
  let random = 123456789;
  let lowpass = 0;
  for (let i = 0; i < samples.length; i++) {
    const t = i / SAMPLE_RATE;
    // Seeded xorshift noise gives repeated auditions the same noise waveform.
    random ^= random << 13;
    random ^= random >>> 17;
    random ^= random << 5;
    const white = (random >>> 0) / 2147483648 - 1;
    lowpass += filter * (white - lowpass);
    const membrane = modes.reduce((sum, [freq, amp, tau]) =>
      sum + amp * Math.sin(TAU * freq * t) * Math.exp(-t / tau), 0);
    const noise = (lowpass + (white - lowpass) * noiseColor * 0.7) * Math.exp(-t / noiseTime);
    const tone = partials.reduce((sum, partial) => {
      const envelope = sustain + (1 - sustain) * Math.exp(-t / partial.lifetime);
      return sum + partial.amplitude * envelope * Math.sin(partial.phaseRate * t + partial.phase);
    }, 0);
    const fadeIn = 1 - Math.exp(-t / attackTime);
    const fadeOut = Math.max(0, Math.min(1, (DURATION - t) / 0.08));
    const pitchedLayer = pitchGain * tone;
    const noiseLayer = noiseGain * (1.8 * noise + body * membrane);
    samples[i] = fadeIn * fadeOut ** 2 * (pitchedLayer + noiseLayer);
  }
  // Match clip levels while capping the peak before playback.
  const rms = kWeightedRms(samples);
  const peak = samples.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);
  const gain = Math.min(0.040 / Math.max(rms, 1e-8), 0.97 / Math.max(peak, 1e-8));
  return samples.map(value => value * gain);
}
