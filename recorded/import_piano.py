"""Project Iowa mf AIFF recordings onto the trained TinySOL map (requires soundfile)."""
import json
from pathlib import Path

import numpy as np
import soundfile as sf
import torch

from train_map import ROOT, RecordedVAE, descriptors, write_preview

SOURCES = ROOT / "sources" / "iowa-piano" / "mf"
PITCH_CLASSES = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}


def midi_pitch(path):
    note = path.stem.split(".")[-1]
    return 12 * (int(note[-1]) + 1) + PITCH_CLASSES[note[0]] - int("b" in note)


@torch.no_grad()
def main():
    checkpoint = torch.load(ROOT / "vae.pt", map_location="cpu", weights_only=True)
    model = RecordedVAE(checkpoint["center"].numel())
    model.load_state_dict(checkpoint["weights"])
    model.eval()

    paths = sorted(SOURCES.glob("Piano.mf.*.aiff"), key=midi_pitch)
    if [midi_pitch(path) for path in paths] != list(range(23, 109)):
        raise ValueError("Expected the 86 Iowa mf recordings from B0 through C8.")
    records = []
    for path in paths:
        channels, rate = sf.read(path, always_2d=True)
        if rate != 44100:
            raise ValueError(f"Unexpected sampling rate for {path.name}: {rate}")
        signal = channels.mean(axis=1)
        signal -= np.median(signal)
        features, onset = descriptors(signal, rate)
        scaled = (torch.tensor(features, dtype=torch.float32) - checkpoint["center"]) / checkpoint["scale"]
        xy = model.encoder(scaled)[:2].tolist()
        pitch = midi_pitch(path)
        filename = f"Pno-{pitch}.wav"
        write_preview(ROOT / "audio" / filename, signal[onset:], rate)
        records.append(dict(code="Pno", name="Piano", pitch=pitch, dynamic="mf",
                            file=filename, source=path.name, xy=[round(v, 5) for v in xy]))

    data = json.dumps(records, separators=(",", ":"), allow_nan=False)
    (ROOT / "piano-notes.js").write_text("const pianoNotes = " + data + ";\n", encoding="utf-8")
    print(f"Exported {len(records)} projected piano recordings.")


if __name__ == "__main__":
    main()
