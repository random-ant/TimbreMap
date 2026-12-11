# Recorded note map

Open **index.html** in your browser. Keep the `recorded/` and `browser/` folders alongside it for offline playback. Select an instrument and move the concert-pitch slider by semitones. The faint line traces that instrument's recorded notes in ascending pitch order. Faded instrument buttons indicate notes outside the available recordings. Follow pitch auditions the selected instrument as you move the slider.

The grid fits one two-dimensional variational autoencoder to recordings from all 14 TinySOL instruments. One clip represents each instrument and pitch, preferring mezzo-forte, then an unretuned take within that preference. TinySOL includes some pitch-corrected or transposed source files. Each point uses the encoder mean. Instrument labels and MIDI notes select the recordings displayed and do not enter the encoder.

The 19 standardized inputs are log attack duration and two sets of spectral descriptors (first 80 ms and 80–400 ms after detected onset). Each set contains log spectral centroid, log spectral flatness, and log energy fractions in seven frequency bands. The axes have equal scale and remain fixed across pitches. Distances summarize this fitted feature space; perceptual similarity has not been evaluated. Playback uses excerpts of the actual recordings, trimmed at onset, downsampled to 22.05 kHz and faded at the end.

The browser uses the precomputed coordinates and local clips in the recorded folder. To retrain using the original metadata CSV and compressed archive from [TinySOL v5](https://zenodo.org/records/3685331), install the project's Python requirements and run:

```powershell
python recorded/train_map.py "path/to/TinySOL_metadata.csv" "path/to/TinySOL.tar.gz"
```

TinySOL was created by Carmine-Emanuele Cella, Daniele Ghisi, Vincent Lostanlen, Fabien Lévy, Joshua Fineberg and Yan Maresz. The recordings were originally made at IRCAM. The adapted previews are distributed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

### Iowa piano

Piano uses the 86 mezzo-forte Iowa recordings (B0–C8 by source filename). Each note is projected with the saved TinySOL feature scaler and encoder. The browser loads the exported piano coordinates and previews locally. To regenerate them after retraining, put the original AIFFs in `recorded/sources/iowa-piano/mf/`, install the optional Python package `soundfile`, then run `python recorded/import_piano.py`. [University of Iowa piano recording mirror](https://huggingface.co/datasets/sondalex/university-iowa-piano-samples)

## Explore a recording path

Open **Edit recording path**, choose two checked instruments at the current pitch, and drag the diamond to bend the route. Click an individual step or choose **Play 10 steps**. Zoom in and drag the map to inspect nearby instruments.

## Reading

- [Waissbluth, Gillick, and Cella (2022), Synthesis by Layering](https://cnmat.berkeley.edu/publications/synthesis-layering-learning-variational-space-drum-sounds). A variational space for layered drum sounds.
- [Gabrielli, Cella, et al. (2018), Deep Learning for Timbre Modification and Transfer](https://iris.univpm.it/handle/11566/258785). An autoencoder study on changing timbre while preserving the pitch envelope.
- [Le Vaillant and Dutoit (2024), Latent Space Interpolation of Synthesizer Parameters Using Timbre-Regularized Auto-Encoders](https://orbi.umons.ac.be/handle/20.500.12907/49507). Directly relevant to interpolating synthesizer settings and thinking about how to make intermediate presets sound plausible.
- [McAdams et al. (1995), Perceptual Scaling of Synthesized Musical Timbres](https://pubmed.ncbi.nlm.nih.gov/8570786/). An example of building a timbre space from listeners' dissimilarity judgments.
