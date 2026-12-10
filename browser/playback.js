"use strict";

const PLAYBACK_LEAD_SECONDS = 0.045;
const BETWEEN_CLIPS_SECONDS = 0.24;

function createPlayer({ onSound, onStatus, onPlaying }) {
  let audioContext;
  let playToken = 0;
  let sources = [];
  let timers = [];

  function stop(status = "Ready to play") {
    playToken++;
    for (const source of sources) source.stop();
    for (const timer of timers) clearTimeout(timer);
    sources = [];
    timers = [];
    onPlaying(false);
    onStatus(status);
  }

  async function play(sounds) {
    stop();
    const token = playToken;
    onSound(sounds[0]);

    try {
      audioContext ??= new AudioContext();
      await audioContext.resume();
      // Another audition or a stop can arrive while the audio context resumes.
      if (token !== playToken) return;

      onPlaying(true);
      const startTime = audioContext.currentTime + PLAYBACK_LEAD_SECONDS;
      const interval = DURATION + BETWEEN_CLIPS_SECONDS;
      sounds.forEach((sound, index) => {
        const buffer = audioContext.createBuffer(1, sound.samples.length, SAMPLE_RATE);
        buffer.copyToChannel(sound.samples, 0);

        const source = audioContext.createBufferSource();
        source.buffer = buffer;
        source.connect(audioContext.destination);
        source.start(startTime + index * interval);
        source.onended = () => source.disconnect();
        sources.push(source);

        const displayDelay = PLAYBACK_LEAD_SECONDS + index * interval;
        timers.push(setTimeout(() => {
          onSound(sound);
          onStatus(`Playing ${sound.name}`);
        }, displayDelay * 1000));
      });

      const endDelay = PLAYBACK_LEAD_SECONDS + (sounds.length - 1) * interval + DURATION;
      timers.push(setTimeout(() => stop(), endDelay * 1000));
    } catch {
      if (token === playToken) {
        stop("Audio unavailable. Try opening this file in Chrome, Edge, or Firefox.");
      }
    }
  }

  return { play, stop };
}
