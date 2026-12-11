"""Build the recorded-note VAE, map coordinates, and local audio previews."""
import argparse
import csv
import io
import json
import tarfile
import wave
from pathlib import Path

import numpy as np
import torch
from torch import nn

ROOT = Path(__file__).resolve().parent
FRAME = 2048
HOP = 256
BANDS = [0, 250, 500, 1000, 2000, 4000, 8000, 24000]


def read_audio(raw):
    with wave.open(io.BytesIO(raw)) as wav:
        width = wav.getsampwidth()
        channels = wav.getnchannels()
        rate = wav.getframerate()
        data = wav.readframes(wav.getnframes())
    if width == 3:
        triples = np.frombuffer(data, np.uint8).reshape(-1, 3).astype(np.int32)
        pcm = (triples[:, 0] | triples[:, 1] << 8 | triples[:, 2] << 16)
        pcm = (pcm ^ 0x800000) - 0x800000
    else:
        pcm = np.frombuffer(data, {2: "<i2", 4: "<i4"}[width])
    signal = pcm.reshape(-1, channels).mean(axis=1) / 2 ** (8 * width - 1)
    return signal, rate


def descriptors(signal, rate):
    frames = np.lib.stride_tricks.sliding_window_view(signal, FRAME)[::HOP]
    rms = np.sqrt(np.mean(frames ** 2, axis=1))
    onset = np.flatnonzero(rms >= rms.max() * .1)[0]
    peak = np.flatnonzero(rms >= rms.max() * .9)[0]
    active = frames[onset:]
    spectra = np.abs(np.fft.rfft(active * np.hanning(FRAME))) ** 2
    frequencies = np.fft.rfftfreq(FRAME, 1 / rate)
    features = [np.log1p((peak - onset) * HOP / rate * 1000)]
    # Compare the first 80 ms with the sounding body at 80-400 ms.
    for start, end in [(0, .08), (.08, .4)]:
        first = min(int(start * rate / HOP), len(active) - 1)
        last = max(first + 1, int(end * rate / HOP))
        power = spectra[first:last].mean(axis=0) + 1e-14
        fraction = power / power.sum()
        features.extend([np.log1p(fraction @ frequencies),
                         np.log(power).mean() - np.log(power.mean())])
        for low, high in zip(BANDS, BANDS[1:]):
            features.append(np.log(fraction[(frequencies >= low) & (frequencies < high)].sum() + 1e-8))
    return features, max(0, onset * HOP - FRAME // 2)


def write_preview(path, signal, rate):
    # Low-pass before 2:1 decimation and fade the end of the excerpt.
    kernel = np.sinc(.46 * np.arange(-32, 33)) * np.hamming(65)
    clip = np.convolve(signal[:int(rate * 1.6)], kernel / kernel.sum(), mode="same")[::2]
    fade = min(len(clip), rate // 50)
    clip[-fade:] *= np.linspace(1, 0, fade)
    pcm = np.round(np.clip(clip, -1, 1) * 32767).astype("<i2")
    with wave.open(str(path), "wb") as wav:
        wav.setparams((1, 2, rate // 2, 0, "NONE", "not compressed"))
        wav.writeframes(pcm.tobytes())


class RecordedVAE(nn.Module):
    def __init__(self, size):
        super().__init__()
        self.encoder = nn.Sequential(nn.Linear(size, 48), nn.Tanh(), nn.Linear(48, 4))
        self.decoder = nn.Sequential(nn.Linear(2, 48), nn.Tanh(), nn.Linear(48, size))

    def forward(self, x):
        mean, logvar = self.encoder(x).chunk(2, dim=1)
        logvar = logvar.clamp(-10, 4)
        z = mean + torch.randn_like(mean) * (logvar / 2).exp()
        kl = .5 * (mean.square() + logvar.exp() - 1 - logvar).sum(1).mean()
        return (self.decoder(z) - x).square().mean() + .01 * kl


def build(metadata, archive):
    with metadata.open(encoding="utf-8-sig", newline="") as stream:
        rows = list(csv.DictReader(stream))
    # Prefer mf and original tuning when multiple takes cover the same note.
    rows.sort(key=lambda r: (r["Dynamics"] != "mf", r["Needed digital retuning"] == "TRUE", r["Path"]))
    choices = {}
    for row in rows:
        choices.setdefault((row["Instrument (abbr.)"], int(row["Pitch ID"])), row)
    wanted = {row["Path"]: row for row in choices.values()}
    (ROOT / "audio").mkdir(exist_ok=True)
    records, features = [], []
    with tarfile.open(archive, "r|gz") as tar:
        for member in tar:
            row = wanted.get(member.name.removeprefix("./").removeprefix("TinySOL2020/"))
            if row is None or not member.isfile():
                continue
            signal, rate = read_audio(tar.extractfile(member).read())
            feature, onset = descriptors(signal, rate)
            code, pitch = row["Instrument (abbr.)"], int(row["Pitch ID"])
            filename = f"{code}-{pitch}.wav"
            write_preview(ROOT / "audio" / filename, signal[onset:], rate)
            records.append(dict(code=code, name=row["Instrument (in full)"], pitch=pitch,
                                dynamic=row["Dynamics"], file=filename, source=row["Path"]))
            features.append(feature)
    if len(records) != len(choices):
        raise ValueError(f"Matched {len(records)} of {len(choices)} selected recordings")

    torch.manual_seed(42)
    torch.set_num_threads(2)
    raw = torch.tensor(features, dtype=torch.float32)
    center, scale = raw.mean(0), raw.std(0).clamp_min(.0001)
    x = (raw - center) / scale
    model = RecordedVAE(x.shape[1])
    optimizer = torch.optim.Adam(model.parameters(), lr=.003)
    for _ in range(300):
        for indices in torch.randperm(len(x)).split(96):
            optimizer.zero_grad()
            model(x[indices]).backward()
            optimizer.step()
    with torch.no_grad():
        points = model.encoder(x)[:, :2]
    torch.save(dict(weights=model.state_dict(), center=center, scale=scale), ROOT / "vae.pt")
    for record, point in zip(records, points.tolist()):
        record["xy"] = [round(v, 5) for v in point]
    data = json.dumps(records, separators=(",", ":"))
    (ROOT / "notes.js").write_text("const recordedNotes = " + data + ";\n", encoding="utf-8")
    print(f"Exported {len(records)} notes from {len(set(r['code'] for r in records))} instruments.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("metadata", type=Path)
    parser.add_argument("archive", type=Path)
    args = parser.parse_args()
    build(args.metadata, args.archive)
