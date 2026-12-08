// Sound effects made in code with Web Audio, so there are no sound files: a boom for C4, a crackle for fire
// and a hiss for steam. Every sound is filtered noise or a falling tone under a quick fade.

const MUTE_KEY = 'destruction-simulator-muted';
const BOOM_GAP = 0.12; // seconds between booms, so a chain of blasts doesn't stack into one roar
const CRACKLES_PER_SECOND = 14; // the most crackles a big fire makes
const HISS_GAP = 0.25;

/**
 * Returns the sound player. The audio starts on first use, which is always after a click or key press
 * (browsers keep pages silent until then). With no Web Audio (old browsers, tests) every sound does nothing.
 */
export function createSound({ AudioContext = globalThis.AudioContext, storage = globalThis.localStorage } = {}) {
  let audio = null;
  let noise = null; // one second of white noise, shared by every sound
  let muted = storage?.getItem(MUTE_KEY) === 'true';
  const last = { boom: -Infinity, crackle: -Infinity, hiss: -Infinity };

  const ready = (kind, gap) => {
    if (muted || !AudioContext) return null;
    audio ??= new AudioContext();
    if (audio.state === 'suspended') audio.resume();
    if (audio.currentTime - last[kind] < gap) return null;
    last[kind] = audio.currentTime;
    if (!noise) {
      noise = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    return audio.currentTime;
  };
  // A sound's volume: up to peak at once, then fading to silence over `length` seconds.
  const fade = (now, peak, length) => {
    const gain = audio.createGain();
    gain.gain.setValueAtTime(peak, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + length);
    gain.connect(audio.destination);
    return gain;
  };
  // Noise through a filter whose frequency slides from `from` to `to`.
  const noiseThrough = (now, type, from, to, length, out) => {
    const source = audio.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    const filter = audio.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(from, now);
    filter.frequency.exponentialRampToValueAtTime(to, now + length);
    source.connect(filter).connect(out);
    source.start(now, Math.random() * 0.5);
    source.stop(now + length);
  };

  return {
    get muted() { return muted; },
    toggleMute() {
      muted = !muted;
      storage?.setItem(MUTE_KEY, muted);
      return muted;
    },
    /** A C4 blast; strength 0..1 makes it louder and longer. */
    boom(strength) {
      const now = ready('boom', BOOM_GAP);
      if (now === null) return;
      const length = 0.8 + strength * 1.2;
      const out = fade(now, 0.35 + strength * 0.5, length);
      noiseThrough(now, 'lowpass', 1200, 50, length, out); // the rumble
      const thump = audio.createOscillator(); // the punch
      thump.frequency.setValueAtTime(110, now);
      thump.frequency.exponentialRampToValueAtTime(30, now + 0.4);
      thump.connect(fade(now, 0.6 + strength * 0.4, 0.5));
      thump.start(now);
      thump.stop(now + 0.5);
    },
    /** Called every frame with the fire cells burning: the bigger the fire, the more often it crackles. */
    crackle(fire) {
      if (fire === 0 || Math.random() > Math.min(1, fire / 150)) return;
      const now = ready('crackle', (1 / CRACKLES_PER_SECOND) * (0.5 + Math.random()));
      if (now === null) return;
      noiseThrough(now, 'highpass', 1500 + Math.random() * 3000, 1000, 0.04, fade(now, 0.08 + Math.random() * 0.1, 0.04));
    },
    /** Water flashing to steam, as when lava meets water. */
    hiss(steam) {
      const now = ready('hiss', HISS_GAP);
      if (now === null) return;
      noiseThrough(now, 'bandpass', 6000, 3000, 0.5, fade(now, Math.min(0.25, 0.06 + steam * 0.01), 0.5));
    },
  };
}
