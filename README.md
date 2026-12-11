# Recorded note map

**[Open the public TimbreMap app](https://random-ant.github.io/TimbreMap/)**

TimbreMap explores how the sound of an instrument changes across its range and how two instruments can sound alike on one note and quite different on another. Each dot represents a recording. Its position reflects how quickly the note starts and how its energy is distributed across frequencies. Use your ears to judge when the distance between dots matches the difference you hear.

## Try a listening experiment

1. Clear the instrument selection, check **Flute** and **Oboe**, and set the pitch to **C4**. Click each dot separately. Which note has the sharper attack? Which sounds brighter once the attack passes?
2. Choose **Chromatic from current note** and follow the two colored trails. When the dots draw closer or farther apart, stop and use **Compare sounds** at that pitch. Listen for what changed and check where the playback spectrum shows the most energy.
3. Open **Edit recording path**, choose those instruments as the endpoints, and play all ten steps. Which neighboring steps sound most different to you, even though the steps are equally spaced on the map?

## Offline access

Open **index.html** in your browser. Keep the `recorded/` and `browser/` folders alongside it for offline playback.

## How to use the map

| To | Use |
| --- | --- |
| Choose instruments | Use the checkboxes under **Instruments**. To isolate a pair, click **Clear selection**, then check the two you want. |
| Change pitch | Move the **Concert pitch** slider by semitones. With **Follow pitch** checked, the slider also plays the selected instrument. Click a piano key to jump to its pitch and hear all available checked pitched instruments together. |
| Hear one recording | Click its dot or the play button beside its name. The faint line traces that instrument across pitches. Its dot disappears wherever a recording is unavailable. |
| Compare at one pitch | **Compare sounds** plays the checked recordings in sequence and crossfades between them. The moving ring tracks the blend between consecutive instruments. |
| Compare across pitches | **Major scale from lowest note** plays the available checked pitched instruments together on each note of an ascending major scale. The lowest selected pitched recording sets the tonic. Adjacent recordings crossfade as the dots move, leaving short trails in each instrument's color. Tonics last twice as long, and the scale goes no higher than E7. |
| Ascend from the current pitch | Set the slider or click a piano key, then choose **Chromatic from current note**. It steps upward by semitones at an even pace through E7, skipping notes with no checked pitched recording. Click the active scale button to stop. |
| Inspect the map | Adjust **Map zoom** and drag the background to pan. Drag the lower-right grip to change the grid height. With the grip focused, use the up/down arrows to resize or Home to restore automatic sizing. The yellow snare at (0, 0) stays visible when checked and silent during pitch changes and scales. Click its dot to hear the hit. |
| Follow playback | Watch the **Playback spectrum** to see how estimated energy shifts between low and high frequencies. Use **Stop audio** to end playback. |

### Edit a recording path

1. Choose a pitch where at least two checked instruments have recordings. Open **Edit recording path** and pick different instruments under **From** and **To**.
2. Drag the diamond to bend the route, or focus it with Tab and use the arrow keys. **Straighten** restores the direct route between the endpoints.
3. Click a ring to audition one step, or choose **Play 10 steps** to hear the whole route. The steps are evenly spaced along the curve. Each plays a blend of up to three nearby checked recordings, with their percentages shown during playback.

## About the recordings

The grid fits one two-dimensional variational autoencoder to recordings from all 14 TinySOL instruments. One clip represents each instrument and pitch, preferring mezzo-forte, then an unretuned take within that preference. TinySOL includes some pitch-corrected or transposed source files. Each point uses the encoder mean. Instrument labels and MIDI notes select the recordings displayed and do not enter the encoder.

The 19 standardized inputs are log attack duration and two sets of spectral descriptors (first 80 ms and 80–400 ms after detected onset). Each set contains log spectral centroid, log spectral flatness, and log energy fractions in seven frequency bands. The axes have equal scale and remain fixed across pitches. Distances summarize this fitted feature space; perceptual similarity has not been evaluated. Playback uses excerpts of the actual recordings, trimmed at onset, downsampled to 22.05 kHz and faded at the end.

The browser uses the precomputed coordinates and local clips in the recorded folder. To retrain using the original metadata CSV and compressed archive from [TinySOL v5](https://zenodo.org/records/3685331), install the project's Python requirements and run:

```powershell
python recorded/train_map.py "path/to/TinySOL_metadata.csv" "path/to/TinySOL.tar.gz"
```

TinySOL was created by Carmine-Emanuele Cella, Daniele Ghisi, Vincent Lostanlen, Fabien Lévy, Joshua Fineberg and Yan Maresz. The recordings were originally made at IRCAM. The adapted previews are distributed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

### Iowa piano

The piano samples come from the University of Iowa Electronic Music Studios' Musical Instrument Samples collection, obtained via sondalex's Hugging Face mirror. [Original Iowa collection](https://theremin.music.uiowa.edu/MIS.html) and [Piano sample mirror](https://huggingface.co/datasets/sondalex/university-iowa-piano-samples)

The map uses the 86 mezzo-forte Iowa recordings (B0–C8 by source filename). Each note is projected with the saved TinySOL feature scaler and encoder. The browser loads the exported piano coordinates and previews locally. To regenerate them after retraining, put the original AIFFs in `recorded/sources/iowa-piano/mf/`, install the optional Python package `soundfile`, then run `python recorded/import_piano.py`.

### Snare drum

The snare comes from InspectorJ's *Snare Drum, Single Hit, A (H1).wav* on Freesound. The app uses a trimmed, downsampled preview of that single acoustic hit. Its fixed position at (0, 0) gives you a reference as the pitched instruments move. [Original recording by InspectorJ](https://freesound.org/people/InspectorJ/sounds/410514/)

## Reading

- [Waissbluth, Gillick, and Cella (2022), Synthesis by Layering](https://cnmat.berkeley.edu/publications/synthesis-layering-learning-variational-space-drum-sounds). A variational space for layered drum sounds.
- [Gabrielli, Cella, et al. (2018), Deep Learning for Timbre Modification and Transfer](https://iris.univpm.it/handle/11566/258785). An autoencoder study on changing timbre while preserving the pitch envelope.
- [Le Vaillant and Dutoit (2024), Latent Space Interpolation of Synthesizer Parameters Using Timbre-Regularized Auto-Encoders](https://orbi.umons.ac.be/handle/20.500.12907/49507). Directly relevant to interpolating synthesizer settings and thinking about how to make intermediate presets sound plausible.
- [McAdams et al. (1995), Perceptual Scaling of Synthesized Musical Timbres](https://pubmed.ncbi.nlm.nih.gov/8570786/). An example of building a timbre space from listeners' dissimilarity judgments.
