# Timbre Map

Open **Timbre-Map.html** in Chrome, Edge, or Firefox. Keep it alongside the `browser/` folder. The app runs offline without a server or installs. It starts on the Snare → Piano path. All six presets are synthesized from harmonic partials, shaped noise, and short resonant modes. The tonal layer uses C4 throughout.

## Recorded note map

Open **Recorded-Map.html** or choose **Explore the recorded note map** on the main page. Select an instrument and move the concert-pitch slider by semitones. The faint line traces that instrument's recorded notes in ascending pitch order. Faded instrument buttons indicate notes outside the available recordings. Follow pitch auditions the selected instrument as you move the slider.

The alternate grid fits one two-dimensional variational autoencoder to recordings from all 14 TinySOL instruments. One clip represents each instrument and pitch, preferring mezzo-forte, then an unretuned take within that preference. TinySOL includes some pitch-corrected or transposed source files. Each point uses the encoder mean. Instrument labels and MIDI notes select the recordings displayed and do not enter the encoder.

The 19 standardized inputs are log attack duration and two sets of spectral descriptors (first 80 ms and 80–400 ms after detected onset). Each set contains log spectral centroid, log spectral flatness, and log energy fractions in seven frequency bands. The axes have equal scale and remain fixed across pitches. Distances summarize this fitted feature space; perceptual similarity has not been evaluated. Playback uses excerpts of the actual recordings, trimmed at onset, downsampled to 22.05 kHz and faded at the end.

The browser uses the precomputed coordinates and local clips in the recorded folder. To retrain using the original metadata CSV and compressed archive from [TinySOL v5](https://zenodo.org/records/3685331), install the project's Python requirements and run:

```powershell
python recorded/train_map.py "path/to/TinySOL_metadata.csv" "path/to/TinySOL.tar.gz"
```

TinySOL was created by Carmine-Emanuele Cella, Daniele Ghisi, Vincent Lostanlen, Fabien Lévy, Joshua Fineberg and Yan Maresz. The recordings were originally made at IRCAM. The adapted previews are distributed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

### Iowa piano

Piano uses the 86 mezzo-forte Iowa recordings (B0–C8 by source filename). Each note is projected with the saved TinySOL feature scaler and encoder. The browser loads the exported piano coordinates and previews locally. To regenerate them after retraining, put the original AIFFs in `recorded/sources/iowa-piano/mf/`, install the optional Python package `soundfile`, then run `python recorded/import_piano.py`. [University of Iowa piano recording mirror](https://huggingface.co/datasets/sondalex/university-iowa-piano-samples)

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
