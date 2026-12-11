"""Export the recorded snare reference using the trained map's encoder."""
import json

import torch

from train_map import ROOT, RecordedVAE, descriptors, read_audio, write_preview


@torch.no_grad()
def main():
    source = ROOT / "sources/snare/410514__inspectorj__snare-drum-single-hit-a-h1.wav"
    signal, rate = read_audio(source.read_bytes())
    features, onset = descriptors(signal, rate)
    checkpoint = torch.load(ROOT / "vae.pt", map_location="cpu", weights_only=True)
    model = RecordedVAE(len(features))
    model.load_state_dict(checkpoint["weights"])
    scaled = (torch.tensor(features, dtype=torch.float32) - checkpoint["center"]) / checkpoint["scale"]
    xy = model.eval().encoder(scaled)[:2].tolist()
    write_preview(ROOT / "audio/Snr.wav", signal[onset:], rate)
    data = dict(code="Snr", name="Snare drum", file="Snr.wav", xy=xy)
    (ROOT / "snare.js").write_text("const snare = " + json.dumps(data, allow_nan=False) + ";\n", encoding="utf-8")


if __name__ == "__main__":
    main()
