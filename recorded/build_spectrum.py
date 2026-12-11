"""Build offline, time-indexed spectral band levels for recorded previews."""
import base64
import json
import wave
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent
edges = np.geomspace(40, 10000, 49)
data = {}
for path in sorted((ROOT / "audio").glob("*.wav")):
    with wave.open(str(path)) as wav:
        rate = wav.getframerate()
        samples = np.frombuffer(wav.readframes(wav.getnframes()), "<i2") / 32768
    size = 2048
    window = np.hanning(size)
    padded = np.pad(samples, (size // 2, size))
    bins = np.searchsorted(np.fft.rfftfreq(size, 1 / rate), edges)
    frames = []
    for offset in range(0, len(samples), round(rate / 20)):
        amplitudes = abs(np.fft.rfft(padded[offset:offset + size] * window)) * 2 / window.sum()
        bands = [max(amplitudes[a:max(a + 1, b)]) for a, b in zip(bins, bins[1:])]
        frames.extend(np.clip(255 + 3 * 20 * np.log10(np.maximum(bands, 1e-12)), 0, 255).astype("uint8"))
    data[path.name] = base64.b64encode(bytes(frames)).decode()
(ROOT / "spectrum-data.js").write_text("const spectralFrames = " + json.dumps(data) + ";\n")
