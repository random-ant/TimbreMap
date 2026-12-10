"""Train a two-dimensional VAE on synthetic timbre controls and export the map."""

import argparse
import json
from pathlib import Path

import numpy as np
import torch
from torch import nn

ROOT = Path(__file__).resolve().parent
HIDDEN_SIZE = 48
LATENT_SIZE = 2
UNIFORM_COUNT = 9_000
NEAR_PRESET_COUNT = 1_500
VALIDATION_COUNT = 1_500
BATCH_SIZE = 256
KL_WEIGHT = 0.00035
KL_WARMUP_EPOCHS = 25

FEATURES = (
    "tone_mix", "attack", "decay", "sustain", "noise_decay", "noise_color",
    "brightness", "odd_bias", "inharmonicity", "body",
)
PRESETS = {
    "Snare": (0.055, 0.10),
    "Piano": (0.95, 0.18),
    "Pluck": (0.70, 0.05),
    "Sustained tone": (0.95, 0.95),
    "Oboe": (0.83, 0.67),
    "Trumpet": (0.62, 0.78),
}


def synthesis_parameters(points):
    """Generate a continuous family, with independently variable pitch and attack."""
    tone, envelope = points.T
    pitched = np.clip((tone - 0.38) / 0.60, 0, 1)
    sustained = np.clip((envelope - 0.3) / 0.35, 0, 1)
    oboe = np.exp(-((tone - 0.83) / 0.15) ** 2 - ((envelope - 0.67) / 0.18) ** 2)
    trumpet = np.exp(-((tone - 0.62) / 0.17) ** 2 - ((envelope - 0.78) / 0.21) ** 2)
    piano = np.exp(-((tone - 0.95) / 0.17) ** 2 - ((envelope - 0.18) / 0.17) ** 2)
    # Keep the columns in FEATURES order for export and browser synthesis.
    tone_mix = 0.012 + 0.96 * (1 - (1 - tone) ** 1.85)
    attack = 0.04 + 0.86 * envelope
    decay = 0.17 + 0.46 * pitched + 0.22 * sustained
    sustain = 0.015 + 0.82 * sustained * tone
    noise_decay = 0.12 + 0.44 * envelope
    noise_color = 0.75 - 0.46 * tone - 0.18 * envelope
    brightness = 0.33 + 0.43 * trumpet + 0.23 * oboe + 0.18 * piano
    odd_bias = 0.10 + 0.81 * oboe
    inharmonicity = 0.025 + 0.70 * piano + 0.10 * (1 - tone)
    body = 0.10 + 0.66 * (1 - tone) * (1 - 0.75 * envelope)
    return np.column_stack((
        tone_mix, attack, decay, sustain, noise_decay,
        noise_color, brightness, odd_bias, inharmonicity, body,
    )).astype(np.float32)


class TimbreVAE(nn.Module):
    def __init__(self):
        super().__init__()
        self.encoder = nn.Sequential(
            nn.Linear(len(FEATURES), HIDDEN_SIZE),
            nn.Tanh(),
            nn.Linear(HIDDEN_SIZE, HIDDEN_SIZE),
            nn.Tanh(),
            nn.Linear(HIDDEN_SIZE, 2 * LATENT_SIZE),
        )
        self.decoder = nn.Sequential(
            nn.Linear(LATENT_SIZE, HIDDEN_SIZE),
            nn.Tanh(),
            nn.Linear(HIDDEN_SIZE, HIDDEN_SIZE),
            nn.Tanh(),
            nn.Linear(HIDDEN_SIZE, len(FEATURES)),
            nn.Sigmoid(),
        )

    def forward(self, parameters):
        mean, log_variance = self.encoder(parameters).chunk(2, dim=-1)
        log_variance = log_variance.clamp(-10, 4)
        standard_deviation = (0.5 * log_variance).exp()
        sample = mean + torch.randn_like(mean) * standard_deviation
        return self.decoder(sample), mean, log_variance


def point_on_curve(start, control, end, t):
    return (1 - t) ** 2 * start + 2 * t * (1 - t) * control + t ** 2 * end


def train(epochs, seed):
    torch.set_num_threads(2)
    torch.manual_seed(seed)
    rng = np.random.default_rng(seed)
    preset_points = np.array(list(PRESETS.values()))
    uniform = rng.uniform(0, 1, size=(UNIFORM_COUNT, 2))
    centers = preset_points[rng.integers(len(preset_points), size=NEAR_PRESET_COUNT)]
    jitter = rng.normal(0, 0.09, (NEAR_PRESET_COUNT, 2))
    near_presets = np.clip(centers + jitter, 0, 1)
    training = torch.from_numpy(synthesis_parameters(np.vstack((uniform, near_presets))))
    validation = torch.from_numpy(synthesis_parameters(rng.uniform(0, 1, (VALIDATION_COUNT, 2))))
    model = TimbreVAE()
    optimizer = torch.optim.Adam(model.parameters(), lr=0.002)
    weights = torch.tensor([3, 3, 1, 2, 1, 1, 1, 2, 2, 1])
    for epoch in range(epochs):
        kl_scale = KL_WEIGHT * min(1, (epoch + 1) / KL_WARMUP_EPOCHS)
        shuffled = training[torch.randperm(len(training))]
        for batch in shuffled.split(BATCH_SIZE):
            reconstructed, mean, log_variance = model(batch)
            reconstruction_loss = ((reconstructed - batch).square() * weights).mean()
            kl_terms = 1 + log_variance - mean.square() - log_variance.exp()
            kl_divergence = -0.5 * kl_terms.sum(dim=1).mean()
            loss = reconstruction_loss + kl_scale * kl_divergence
            optimizer.zero_grad()
            loss.backward()
            optimizer.step()
        if (epoch + 1) % 30 == 0:
            print(f"Epoch {epoch + 1}/{epochs}, batch loss {loss.item():.5f}", flush=True)
    return model, validation, torch.from_numpy(synthesis_parameters(preset_points))


def choose_routes(start, end, cloud, decode):
    """Select Bézier bends near the training cloud with contrasting midpoint controls."""
    center = (start + end) / 2
    straight_controls = decode(center)
    candidates = np.array([
        [center[0] + dx, center[1] + dy]
        for dx in np.linspace(-1.7, 1.7, 25)
        for dy in np.linspace(-2.2, 2.2, 27)
    ])
    samples = np.stack([
        point_on_curve(start, candidates, end, progress)
        for progress in (0.25, 0.5, 0.75)
    ], axis=1)

    # Check three interior points on each curve against the nearest cloud points.
    offsets = samples[:, :, None, :] - cloud[None, None, :, :]
    distances = np.linalg.norm(offsets, axis=-1)
    close_to_cloud = distances.min(axis=2).max(axis=1) < 0.22
    sufficiently_bent = np.abs(candidates[:, 1] - center[1]) > 0.65
    supported = close_to_cloud & sufficiently_bent

    change = decode(samples[:, 1]) - straight_controls
    pitch_change = change[:, 0]
    attack_change = change[:, 1]
    scores = {
        "pitch": pitch_change - 1.5 * attack_change,
        "soften": 1.5 * attack_change - 1.3 * pitch_change,
    }
    routes = {}
    midpoint_controls = {}
    for name, score in scores.items():
        best = np.argmax(np.where(supported, score, -np.inf))
        control = candidates[best]
        routes[name] = control.tolist()
        midpoint = point_on_curve(start, control, end, 0.5)
        midpoint_controls[name] = decode(midpoint)[:2].tolist()

    return routes, straight_controls[:2].tolist(), midpoint_controls


@torch.no_grad()
def export(model, validation, originals, epochs, seed, destination):
    means = model.encoder(validation)[:, :LATENT_SIZE].numpy()
    anchors = model.encoder(originals)[:, :LATENT_SIZE].numpy()
    # Center the map on the Snare–Piano axis and put Sustained tone above it.
    direction = anchors[1] - anchors[0]
    horizontal = direction / np.linalg.norm(direction)
    vertical = np.array([-horizontal[1], horizontal[0]])
    origin = (anchors[0] + anchors[1]) / 2
    if (anchors[3] - origin) @ vertical < 0:
        vertical *= -1
    basis = np.stack([horizontal, vertical])
    map_anchors = (anchors - origin) @ basis.T
    map_cloud = (means - origin) @ basis.T

    def decode(points):
        raw = np.asarray(points, dtype=np.float32) @ basis + origin
        return model.decoder(torch.from_numpy(raw)).numpy()

    routes, straight_midpoint, route_midpoints = choose_routes(
        map_anchors[0], map_anchors[1], map_cloud, decode
    )

    errors = (model.decoder(torch.from_numpy(means)) - validation).abs()
    baseline = (validation.mean(dim=0) - validation).abs().mean().item()
    preset_errors = np.abs(decode(map_anchors) - originals.numpy()).mean(axis=1)
    data = {
        "seed": seed,
        "epochs": epochs,
        "training_count": UNIFORM_COUNT + NEAR_PRESET_COUNT,
        "features": FEATURES,
        "origin": origin.tolist(),
        "basis": basis.tolist(),
        "presets": [
            {"name": name, "point": point.tolist(), "original": original.tolist()}
            for name, point, original in zip(PRESETS, map_anchors, originals)
        ],
        "cloud": map_cloud[::5].round(4).tolist(),
        "routes": routes,
        "decoder": [
            {
                "weight": layer.weight.tolist(),
                "bias": layer.bias.tolist(),
                "activation": "sigmoid" if layer.out_features == len(FEATURES) else "tanh",
            }
            for layer in model.decoder if isinstance(layer, nn.Linear)
        ],
        "metrics": {
            "validation_mae": errors.mean().item(),
            "baseline_mae": baseline,
            "per_feature_mae": dict(zip(FEATURES, errors.mean(dim=0).tolist())),
            "preset_mae": dict(zip(PRESETS, preset_errors.tolist())),
            "straight_midpoint": straight_midpoint,
            "route_midpoints": route_midpoints,
        },
    }
    serialized = json.dumps(data, separators=(",", ":"))
    if destination.suffix.lower() == ".js":
        # A classic script lets the page load the data directly from disk.
        serialized = f"// Generated by train.py.\nconst timbreModel = {serialized};\n"
    destination.write_text(serialized, encoding="utf-8")
    print(json.dumps(data["metrics"], indent=2), flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--epochs", type=int, default=150)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument(
        "--output",
        type=Path,
        default=ROOT / "browser" / "model-data.js",
        help="Export a browser script (.js) or raw model data (.json).",
    )
    options = parser.parse_args()
    model, validation, originals = train(options.epochs, options.seed)
    export(model, validation, originals, options.epochs, options.seed, options.output)


if __name__ == "__main__":
    main()
