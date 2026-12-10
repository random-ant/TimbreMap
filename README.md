# Timbre Map

Open **Timbre-Map.html** in Chrome, Edge, or Firefox. Keep it alongside the `browser/` folder. The app runs offline without a server or installs. It starts on the Snare → Piano path. All six presets are synthesized from harmonic partials, shaped noise, and short resonant modes. The tonal layer uses C4 throughout.

## Run the listening test

1. Choose **Straight** and play the path. The five numbered steps include both endpoints and divide the curve into four equal arc-length intervals.
2. Replay the neighboring pairs and mark the biggest audible jump. If presenting this as a listening test, collect the choice before pointing out the spectrum or control readouts. Ask what changed most, such as the attack, emergence of pitch, brightness, or sustain.
3. Repeat for **Pitch first** and **Soften first**. Those buttons change the trajectory and preserve the same decoded endpoint clips. The curved paths can have different total lengths, so equal spacing applies within a path. The selection is held for each route until the page reloads.
4. Drag the diamond to shape your own path. You can also focus it with Tab, bend the path with the arrow keys, and press Enter to audition the mathematical midpoint. Click inside the grid to audition a point off the path.
5. Try **Pluck → Sustained tone** and **Oboe → Trumpet**. These labels describe synthetic approximations. In **Compare original and reconstruction**, audition the synthesis vector used as the preset and the vector reconstructed from its encoded coordinates.

The spectrum uses a Hann-windowed FFT. **Attack** examines the first 85 ms and **Body** examines a window that starts at 280 ms. Frequency is on a log scale. Pitch mix is a decoded synthesis control, while attack time is the exponential rise time constant. Clips are level-matched using ungated K-weighted RMS over 1.12 seconds with a peak cap. Listeners may still perceive level differences between transients and sustained sounds.

## Source code

Edit the files below, then refresh the browser to see your changes.

| File | Responsibility |
| --- | --- |
| `browser/app.js` | Listening test, route selection, and coordination between controls |
| `browser/map.js` | SVG map, pointer and keyboard input, and path markers |
| `browser/path.js` | Quadratic Bézier curves and equal-distance sampling |
| `browser/decoder.js` | Convert map coordinates into synthesis controls |
| `browser/synthesis.js` | Generate and level-match clips |
| `browser/playback.js` | Schedule and stop clips with Web Audio |
| `browser/spectrum.js` | Calculate the FFT and draw the spectrum |
| `browser/dom.js` | Shared helpers for buttons and SVG elements |
| `Timbre-Map.html` | Page markup and browser entry point |
| `browser/style.css` | Page styles |
| `browser/model-data.js` | Generated model data loaded by the page |
| `train.py` | Model training and export |

## Retrain the model

```console
python -m pip install -r requirements.txt
python train.py
```

Training updates `browser/model-data.js` directly. Use `python train.py --output model.json` to export raw JSON instead.

The 2D beta-VAE uses a 48-unit MLP encoder and decoder. Training applies a weighted reconstruction loss and a KL penalty with a short warm-up. The encoder learns from 10,500 vectors of synthesis controls sampled across the continuous family and around instrument presets. The browser decodes a selected coordinate with the exported decoder, then renders audio with the synthesizer in `browser/synthesis.js`. The plotted gray points are a subsample of held-out encoder means. The display rotates or reflects and translates the learned coordinates to orient the Snare → Piano baseline. Equal scale on both axes preserves latent distances.

The default seed is 42. On 1,500 held-out vectors, mean absolute error was 0.0074 on the 0–1 control scale. Predicting the validation-set mean for every sound yielded 0.1396. These are reconstruction results on a designed synthetic family. The listening test is the basis for any claim about perceptual distance, and the points away from the cloud use decoder extrapolation. The two example bends were selected using the decoded attack and pitch controls near the trained region.

## Reading

- [Waissbluth, Gillick, and Cella (2022), Synthesis by Layering](https://cnmat.berkeley.edu/publications/synthesis-layering-learning-variational-space-drum-sounds). A variational space for layered drum sounds. Compare its learned combinations of samples with this project's pitched, noise, and resonant synthesis layers.
- [Gabrielli, Cella, et al. (2018), Deep Learning for Timbre Modification and Transfer](https://iris.univpm.it/handle/11566/258785). An autoencoder study on changing timbre while preserving the pitch envelope.
- [Le Vaillant and Dutoit (2024), Latent Space Interpolation of Synthesizer Parameters Using Timbre-Regularized Auto-Encoders](https://orbi.umons.ac.be/handle/20.500.12907/49507). Directly relevant to interpolating synthesizer settings and thinking about how to make intermediate presets sound plausible.
- [McAdams et al. (1995), Perceptual Scaling of Synthesized Musical Timbres](https://pubmed.ncbi.nlm.nih.gov/8570786/). An example of building a timbre space from listeners' dissimilarity judgments.
