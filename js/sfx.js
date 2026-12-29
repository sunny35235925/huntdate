// Synthesised sound effects for 任務清單. No audio files are downloaded: every
// sound is built from short Web Audio envelopes, so the PWA stays offline-first
// and the first gesture has zero network latency.

const STORAGE_KEY = 'huntdate:sfx:v1';
const MASTER_VOLUME = 0.42;

let audioContext = null;
let masterGain = null;
let noiseBuffer = null;
let enabled = readPreference();

function readPreference() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw !== 'off';
  } catch (error) {
    return true;
  }
}

function writePreference(value) {
  try {
    window.localStorage.setItem(STORAGE_KEY, value ? 'on' : 'off');
  } catch (error) {
    // A blocked localStorage only loses the mute preference, not the app.
  }
}

export function isSoundEnabled() {
  return enabled;
}

export function setSoundEnabled(value) {
  enabled = Boolean(value);
  writePreference(enabled);
  if (masterGain && audioContext) {
    const now = audioContext.currentTime;
    masterGain.gain.cancelScheduledValues(now);
    masterGain.gain.setTargetAtTime(enabled ? MASTER_VOLUME : 0, now, 0.02);
  }
  return enabled;
}

function getContext() {
  if (typeof window === 'undefined') return null;
  const AudioCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtor) return null;
  if (!audioContext) {
    try {
      audioContext = new AudioCtor();
      masterGain = audioContext.createGain();
      masterGain.gain.value = enabled ? MASTER_VOLUME : 0;
      const compressor = audioContext.createDynamicsCompressor();
      compressor.threshold.value = -18;
      compressor.knee.value = 18;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.2;
      masterGain.connect(compressor);
      compressor.connect(audioContext.destination);
    } catch (error) {
      audioContext = null;
      masterGain = null;
      return null;
    }
  }
  if (audioContext.state === 'suspended') {
    audioContext.resume().catch(() => {});
  }
  return audioContext;
}

/** Call from a user gesture so the audio graph is unlocked before it is needed. */
export function primeAudio() {
  if (!enabled) return;
  getContext();
}

function getNoiseBuffer(ctx) {
  if (noiseBuffer) return noiseBuffer;
  const length = Math.max(1, Math.floor(ctx.sampleRate * 1.2));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let index = 0; index < length; index += 1) {
    data[index] = Math.random() * 2 - 1;
  }
  noiseBuffer = buffer;
  return buffer;
}

function tone(ctx, options) {
  const {
    type = 'sine',
    frequency = 440,
    to = null,
    start = ctx.currentTime,
    duration = 0.2,
    volume = 0.2,
    attack = 0.005,
    detune = 0
  } = options;
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(Math.max(1, frequency), start);
  if (detune) oscillator.detune.setValueAtTime(detune, start);
  if (to) oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, to), start + duration);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), start + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(gain);
  gain.connect(masterGain);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.04);
}

function noise(ctx, options) {
  const {
    start = ctx.currentTime,
    duration = 0.15,
    volume = 0.15,
    filter = 'bandpass',
    frequency = 1600,
    to = null,
    q = 1,
    attack = 0.004
  } = options;
  const source = ctx.createBufferSource();
  source.buffer = getNoiseBuffer(ctx);
  const filterNode = ctx.createBiquadFilter();
  filterNode.type = filter;
  filterNode.frequency.setValueAtTime(Math.max(20, frequency), start);
  filterNode.Q.value = q;
  if (to) filterNode.frequency.exponentialRampToValueAtTime(Math.max(20, to), start + duration);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), start + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  source.connect(filterNode);
  filterNode.connect(gain);
  gain.connect(masterGain);
  const offset = Math.random() * 0.45;
  source.start(start, offset, duration + 0.04);
}

function perform(effect) {
  if (!enabled) return;
  try {
    const ctx = getContext();
    if (!ctx) return;
    effect(ctx, ctx.currentTime);
  } catch (error) {
    // Audio is a progressive enhancement; never let it interrupt an action.
  }
}

function arpeggio(ctx, now, notes, options = {}) {
  const { type = 'triangle', step = 0.065, duration = 0.55, volume = 0.1, attack = 0.008 } = options;
  notes.forEach((frequency, index) => {
    const start = now + index * step;
    tone(ctx, { type, frequency, start, duration, volume, attack });
    // A quiet octave sine gives the pluck a bell-like tail.
    tone(ctx, { type: 'sine', frequency: frequency * 2, start, duration: duration * 0.7, volume: volume * 0.22, attack });
  });
}

export const sfx = {
  /** Tiny click for selects, filters and toggles. */
  tick() {
    perform((ctx, now) => {
      tone(ctx, { type: 'triangle', frequency: 560, to: 430, start: now, duration: 0.055, volume: 0.1, attack: 0.002 });
    });
  },

  /**
   * Optional, very soft low "tap" for hover. Automatic card-hover playback was
   * removed in v0.5.1 because the old high 1320Hz sine + high-pass noise was
   * harsh and the trigger was throttled/re-render dependent. Kept for anyone
   * who explicitly wants to wire a subtle hover sound.
   */
  hover() {
    perform((ctx, now) => {
      noise(ctx, { start: now, duration: 0.028, volume: 0.018, filter: 'bandpass', frequency: 700, q: 0.8 });
      tone(ctx, { type: 'sine', frequency: 380, to: 300, start: now, duration: 0.035, volume: 0.022, attack: 0.003 });
    });
  },

  /** Paper being picked up / a page being turned. */
  paper() {
    perform((ctx, now) => {
      noise(ctx, { start: now, duration: 0.14, volume: 0.13, filter: 'bandpass', frequency: 900, to: 2600, q: 0.9 });
      noise(ctx, { start: now + 0.07, duration: 0.1, volume: 0.07, filter: 'highpass', frequency: 1500, q: 0.7 });
    });
  },

  /** Accepting / publishing a contract: paper flip plus a small unlock chime. */
  unlock() {
    perform((ctx, now) => {
      noise(ctx, { start: now, duration: 0.16, volume: 0.12, filter: 'bandpass', frequency: 700, to: 2500, q: 0.8 });
      tone(ctx, { type: 'sine', frequency: 523.25, start: now + 0.1, duration: 0.35, volume: 0.1 });
      tone(ctx, { type: 'sine', frequency: 783.99, start: now + 0.17, duration: 0.4, volume: 0.09 });
      tone(ctx, { type: 'triangle', frequency: 1046.5, start: now + 0.24, duration: 0.35, volume: 0.05 });
    });
  },

  /** The heavy thud of a red seal hitting parchment. */
  stamp() {
    perform((ctx, now) => {
      tone(ctx, { type: 'sine', frequency: 128, to: 42, start: now, duration: 0.19, volume: 0.55, attack: 0.003 });
      tone(ctx, { type: 'triangle', frequency: 70, to: 38, start: now + 0.01, duration: 0.14, volume: 0.22, attack: 0.002 });
      noise(ctx, { start: now, duration: 0.1, volume: 0.3, filter: 'lowpass', frequency: 900, to: 220, q: 0.8 });
      noise(ctx, { start: now + 0.04, duration: 0.075, volume: 0.07, filter: 'bandpass', frequency: 2400, q: 0.9 });
    });
  },

  /** Warm D-major chord after a quest is cleared. */
  chord() {
    perform((ctx, now) => {
      arpeggio(ctx, now + 0.16, [293.66, 369.99, 440, 587.33], { step: 0.07, duration: 0.95, volume: 0.085 });
      tone(ctx, { type: 'sine', frequency: 1174.66, start: now + 0.42, duration: 0.6, volume: 0.03 });
    });
  },

  /** A short lift when the daily combo climbs. */
  combo() {
    perform((ctx, now) => {
      tone(ctx, { type: 'triangle', frequency: 659.25, start: now, duration: 0.14, volume: 0.07 });
      tone(ctx, { type: 'triangle', frequency: 987.77, start: now + 0.07, duration: 0.22, volume: 0.07 });
    });
  },

  /** LEVEL UP fanfare. */
  levelUp() {
    perform((ctx, now) => {
      arpeggio(ctx, now, [523.25, 659.25, 783.99, 1046.5, 1318.5], { step: 0.085, duration: 0.7, volume: 0.1 });
      noise(ctx, { start: now + 0.05, duration: 0.4, volume: 0.035, filter: 'highpass', frequency: 5200, q: 0.5, attack: 0.15 });
    });
  },

  /** Undo / reopen: a soft descending paper flick. */
  undo() {
    perform((ctx, now) => {
      noise(ctx, { start: now, duration: 0.12, volume: 0.09, filter: 'bandpass', frequency: 2000, to: 700, q: 0.9 });
      tone(ctx, { type: 'triangle', frequency: 440, to: 330, start: now + 0.04, duration: 0.16, volume: 0.06 });
    });
  },

  /** Torn paper for deleting a quest. */
  delete() {
    perform((ctx, now) => {
      noise(ctx, { start: now, duration: 0.09, volume: 0.14, filter: 'highpass', frequency: 1800, q: 0.6 });
      noise(ctx, { start: now + 0.07, duration: 0.13, volume: 0.11, filter: 'bandpass', frequency: 1400, to: 420, q: 1.1 });
      tone(ctx, { type: 'sine', frequency: 150, to: 80, start: now + 0.16, duration: 0.12, volume: 0.08 });
    });
  },

  /** Old-phone style short vibrato buzz. */
  vibrate() {
    perform((ctx, now) => {
      for (let pulse = 0; pulse < 2; pulse += 1) {
        const start = now + pulse * 0.11;
        const oscillator = ctx.createOscillator();
        const gain = ctx.createGain();
        oscillator.type = 'sawtooth';
        oscillator.frequency.setValueAtTime(96, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.05, start + 0.01);
        gain.gain.setValueAtTime(0.05, start + 0.055);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.075);
        oscillator.connect(gain);
        gain.connect(masterGain);
        oscillator.start(start);
        oscillator.stop(start + 0.09);
      }
    });
  }
};
