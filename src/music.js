// The score: an original benga-flavoured loop (picked guitars, kalimba, bass, shaker, and a drum part played on desks).
// Like the sound effects it is synthesised, so there are no audio files. Each layer is rendered once in the background
// to a seamless loop; the layers then play in lockstep for as long as the page is open, and the game only fades them.

const BPM = 112;
const BARS = 32; // A A B A, eight bars each
const STEP = 60 / BPM / 4; // a sixteenth note
const RATE = 32000; // plenty for a backing track, and keeps the memory small on phones
const VOLUME = 0.5; // the whole score, against the sound effects

// ---------------------------------------------------------------- the tune (MIDI notes)
const CHORDS = {
  C: [48, 52, 55], F: [53, 57, 60], G: [55, 59, 62], Am: [57, 60, 64],
};
const A = ["C", "F", "G", "C", "Am", "F", "G", "C"];
const B = ["F", "G", "C", "Am", "F", "G", "G", "G"];
const FORM = [...A, ...A, ...B, ...A];

// One line per bar: pairs of [sixteenth, note]
const TUNE_A = [
  [[0, 79], [3, 76], [6, 79], [10, 81], [12, 79]],
  [[0, 81], [3, 77], [6, 81], [10, 84], [12, 81]],
  [[0, 83], [3, 79], [6, 74], [8, 77], [10, 76], [12, 74]],
  [[0, 72], [3, 76], [6, 79]],
  [[0, 76], [2, 76], [3, 81], [6, 79], [10, 76], [12, 74], [14, 72]],
  [[0, 72], [3, 77], [6, 81], [10, 79], [12, 77]],
  [[0, 74], [2, 74], [3, 79], [6, 77], [8, 76], [10, 74], [12, 71]],
  [[0, 72], [3, 72], [6, 72]],
];
// The tiptoe section: sparse, then a creeping chromatic climb back to the tune
const TUNE_B = [
  [[2, 81], [4, 84], [10, 81], [12, 77]],
  [[2, 83], [4, 86], [10, 83], [12, 79]],
  [[0, 88], [3, 86], [6, 84], [8, 79], [11, 76]],
  [[0, 81], [3, 80], [6, 81], [10, 76]],
  [[0, 77], [3, 81], [6, 84], [10, 81], [12, 84]],
  [[0, 86], [3, 83], [6, 79], [10, 83], [12, 86]],
  [[0, 79], [2, 80], [4, 81], [6, 82], [8, 83]],
  [[0, 86], [3, 86], [6, 86], [12, 79], [14, 81], [15, 83]],
];
const TUNE = [...TUNE_A, ...TUNE_A, ...TUNE_B, ...TUNE_A];
// The second guitar answers in the gaps at the end of each phrase
const ANSWER = [[8, 84], [9, 83], [10, 81], [11, 79], [12, 76], [13, 79], [14, 76], [15, 74]];

const hz = (m) => 440 * 2 ** ((m - 69) / 12);

// ---------------------------------------------------------------- instruments
// A small seeded random source, so the score is the same every time.
function seeded(s) {
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Notes are added straight into plain sample arrays: far quicker than building thousands of audio nodes.
function band(sr, n, channels) {
  const rnd = seeded(7);
  const cache = new Map();
  const make = (key, secs, fill) => {
    if (!cache.has(key)) {
      const d = new Float32Array(Math.ceil(secs * sr));
      fill(d, sr);
      cache.set(key, d);
    }
    return cache.get(key);
  };
  const dry = Array.from({ length: channels }, () => new Float32Array(n));
  const wet = new Float32Array(n);

  const hit = (d, step, vol, { pan = 0, send = 0.3, rate = 1, dur = 0 } = {}) => {
    // Off-beat sixteenths lean back a little, and nothing lands with machine precision
    const at = Math.floor((step * STEP + (step % 2 ? STEP * 0.12 : 0) + rnd() * 0.006) * sr);
    const v = vol * (0.88 + rnd() * 0.24);
    const hold = dur ? dur * sr : Infinity;
    const release = Math.exp(-7 / (0.08 * sr));
    const count = Math.min(Math.floor((d.length - 1) / rate), hold + 0.08 * sr);
    const side = ((pan + 1) * Math.PI) / 4;
    const gain = channels > 1 ? [Math.cos(side) * Math.SQRT2, Math.sin(side) * Math.SQRT2] : [1];
    let env = v;
    for (let i = 0; i < count; i++) {
      if (i > hold) env *= release;
      const p = i * rate;
      const k = Math.floor(p);
      const x = (rate === 1 ? d[k] : d[k] + (d[k + 1] - d[k]) * (p - k)) * env;
      const j = (at + i) % n; // what rings past the end lands on the start, so the loop has no seam
      for (let c = 0; c < channels; c++) dry[c][j] += x * gain[c];
      wet[j] += x * send;
    }
  };

  // Plucked string (Karplus-Strong): a burst of noise circling in a delay line
  const string = (note, damp, secs, bright) => make(`s${note}/${damp}`, secs, (d, sr) => {
    const period = sr / hz(note) - 0.5;
    const n = Math.floor(period);
    const frac = period - n;
    let lp = 0;
    let mean = 0;
    const burst = Array.from({ length: n }, () => (lp += bright * (rnd() * 2 - 1 - lp)));
    for (const x of burst) mean += x / n;
    let peak = 0;
    for (let i = 0; i < d.length; i++) {
      if (i < n) d[i] = burst[i] - mean;
      else {
        const a = d[i - n];
        const b = i > n ? d[i - n - 1] : 0;
        const c = i > n + 1 ? d[i - n - 2] : 0;
        const x = a + (b - a) * frac;
        const y = b + (c - b) * frac;
        d[i] = damp * 0.5 * (x + y);
      }
      peak = Math.max(peak, Math.abs(d[i]));
    }
    const fade = Math.floor(sr * 0.05);
    for (let i = 0; i < d.length; i++) d[i] *= (0.8 / peak) * Math.min(1, (d.length - i) / fade);
  });

  return {
    dry,
    wet,
    guitar: (step, note, vol, o) => hit(string(note, 0.992, 1.4, 0.75), step, vol, o),
    muted: (step, note, vol, o) => hit(string(note, 0.965, 0.6, 0.5), step, vol, o),
    bass: (step, note, vol, dur) => hit(string(note, 0.996, 1.6, 0.16), step, vol, { send: 0, dur }),
    // Thumb piano: a round note with a quick metallic tick on the front
    kalimba: (step, note, vol, o) => hit(make(`k${note}`, 1.3, (d, sr) => {
      const w = (2 * Math.PI * hz(note)) / sr;
      for (let i = 0; i < d.length; i++) {
        const t = i / sr;
        d[i] = Math.min(1, t / 0.002) * (Math.sin(w * i) * Math.exp(-4.2 * t) + 0.22 * Math.sin(w * 2 * i) * Math.exp(-8 * t) +
          0.16 * Math.sin(w * 5.4 * i) * Math.exp(-38 * t)) * 0.7 * Math.min(1, (1.3 - t) / 0.1);
      }
    }), step, vol, o),
    shaker: (step, vol) => hit(make("shaker", 0.09, (d, sr) => {
      let p = 0;
      for (let i = 0; i < d.length; i++) {
        const x = rnd() * 2 - 1;
        d[i] = (x - p) * 0.5 * Math.min(1, i / (sr * 0.012)) * Math.exp(-55 * (i / sr));
        p = x;
      }
    }), step, vol, { pan: 0.35, send: 0.1 }),
    kick: (step, vol) => hit(make("kick", 0.35, (d, sr) => {
      let ph = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / sr;
        ph += (2 * Math.PI * (52 + 95 * Math.exp(-38 * t))) / sr;
        d[i] = Math.sin(ph) * Math.exp(-11 * t);
      }
    }), step, vol, { send: 0.05 }),
    // Knuckles and pencils on a wooden desk
    desk: (step, vol, pitch = 1) => hit(make("desk", 0.16, (d, sr) => {
      for (let i = 0; i < d.length; i++) {
        const t = i / sr;
        d[i] = (0.6 * Math.sin(2 * Math.PI * 410 * t) * Math.exp(-42 * t) + 0.35 * Math.sin(2 * Math.PI * 1130 * t) * Math.exp(-75 * t) +
          0.35 * (rnd() * 2 - 1) * Math.exp(-190 * t));
      }
    }), step, vol, { pan: -0.3, rate: pitch }),
    drum: (step, vol, pitch = 1) => hit(make("drum", 0.4, (d, sr) => {
      let ph = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / sr;
        ph += (2 * Math.PI * (205 + 45 * Math.exp(-45 * t))) / sr;
        d[i] = Math.sin(ph) * Math.exp(-13 * t) * 0.8 + 0.25 * (rnd() * 2 - 1) * Math.exp(-160 * t);
      }
    }), step, vol, { pan: 0.25, rate: pitch }),
    clap: (step, vol) => hit(make("clap", 0.2, (d, sr) => {
      let lp = 0;
      let slow = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / sr;
        const x = rnd() * 2 - 1;
        lp += 0.35 * (x - lp);
        slow += 0.08 * (lp - slow);
        d[i] = (lp - slow) * 1.6 * (t < 0.024 ? Math.exp(-150 * (t % 0.012)) : Math.exp(-26 * (t - 0.024)));
      }
    }), step, vol, { send: 0.5 }),
    bell: (step, vol, pitch = 1) => hit(make("bell", 0.25, (d, sr) => {
      for (let i = 0; i < d.length; i++) {
        const t = i / sr;
        d[i] = (Math.sin(2 * Math.PI * 784 * t) + 0.6 * Math.sin(2 * Math.PI * 1175 * t)) * 0.5 * Math.min(1, t / 0.001) * Math.exp(-20 * t);
      }
    }), step, vol, { pan: 0.4, rate: pitch }),
  };
}

// ---------------------------------------------------------------- the layers
const LAYERS = {
  // Always there: bass, shaker and the picked rhythm guitar
  bed: { bars: BARS, channels: 1, play(b) {
    FORM.forEach((name, bar) => {
      const at = bar * 16;
      const [r, third, fifth] = CHORDS[name];
      const low = r - (r > 52 ? 24 : 12);
      const next = CHORDS[FORM[(bar + 1) % BARS]][0];
      const nextLow = next - (next > 52 ? 24 : 12);
      const tiptoe = bar >= 16 && bar < 22;
      if (tiptoe) {
        for (const [s, n] of [[0, low], [4, low + 7], [8, low], [12, low + 7]]) b.bass(at + s, n, 0.62, 0.14);
      } else {
        for (const [s, n, d] of [[0, low, 0.3], [3, low, 0.2], [6, low + 7, 0.2], [8, low + 12, 0.2], [11, low + 7, 0.2]]) b.bass(at + s, n, 0.62, d);
        b.bass(at + 14, nextLow + (nextLow > low ? -2 : 2), 0.5, 0.16);
      }
      const top = r > 54 ? 0 : 12;
      for (const [s, n] of [[0, r], [2, third], [3, fifth], [5, r + 12], [6, fifth], [8, third], [10, fifth], [11, r + 12], [13, fifth], [14, third]]) {
        if (!tiptoe || s % 4 === 2) b.muted(at + s, n + top, 0.3);
      }
      for (let s = 0; s < 16; s++) b.shaker(at + s, s % 4 === 2 ? 0.3 : s % 2 ? 0.1 : 0.17);
    });
  } },
  // The tune on kalimba, with a guitar that answers it
  tune: { bars: BARS, channels: 2, play(b) {
    TUNE.forEach((notes, bar) => {
      const at = bar * 16;
      const second = bar >= 8 && bar < 16;
      const last = bar >= 24;
      for (const [s, n] of notes) {
        b.kalimba(at + s, n, 0.42, { pan: -0.15, send: 0.5 });
        if (last) b.kalimba(at + s, n - 12, 0.2, { pan: 0.2, send: 0.4 });
        if (second) b.guitar(at + s, n - 12, 0.2, { pan: 0.35 });
      }
      if (bar % 8 === 3 || (bar % 8 === 7 && bar !== 23)) for (const [s, n] of ANSWER) b.guitar(at + s, n - (bar % 8 === 7 ? 0 : 12), 0.26, { pan: 0.35 });
    });
  } },
  // Drums on desks
  groove: { bars: 8, channels: 1, play(b) {
    for (let bar = 0; bar < 8; bar++) {
      const at = bar * 16;
      for (const s of [0, 4, 8, 12]) b.kick(at + s, 0.6);
      for (const s of [3, 6, 11]) b.desk(at + s, 0.36);
      b.desk(at + 14, 0.26, 1.35);
      if (bar % 4 < 3) { b.drum(at + 6, 0.3); b.drum(at + 7, 0.22); b.drum(at + 14, 0.34, 0.75); }
      else for (const [s, p] of [[8, 1.3], [9, 1.3], [10, 1.1], [11, 1.1], [12, 0.9], [14, 0.75], [15, 0.75]]) b.drum(at + s, 0.36, p);
    }
  } },
  // The chaos: a racing lead guitar, claps and a cowbell
  heat: { bars: BARS, channels: 1, play(b) {
    FORM.forEach((name, bar) => {
      const at = bar * 16;
      const [r, third, fifth] = CHORDS[name];
      const up = r > 54 ? 12 : 24;
      const roll = bar % 2 ? [fifth, r + 12, third + 12, r + 12] : [third + 12, r + 12, fifth, r + 12];
      for (let s = 0; s < 16; s++) if (s % 8 !== 7) b.guitar(at + s, roll[(s + (s > 7 ? 1 : 0)) % 4] + up, s % 4 === 0 ? 0.6 : 0.42, { send: 0.2 });
      for (const s of [4, 12]) b.clap(at + s, 0.75);
      for (const [s, p] of [[0, 1], [3, 1], [6, 1], [10, 1.33], [12, 1]]) b.bell(at + s, 0.2, p);
    });
  } },
};

async function renderLayer({ bars, channels, play }) {
  const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const n = Math.round((BARS * 16 * STEP * RATE) / 4) * (bars / 8); // every layer is an exact multiple of 8 bars
  const b = band(RATE, n, channels);
  play(b);
  // A short room, like a classroom with the windows open. It runs over the end of the loop first, so its echo wraps too.
  const pre = RATE;
  const ctx = new Offline(channels, n + pre, RATE);
  const buf = (chans) => {
    const x = ctx.createBuffer(chans.length, chans[0].length, RATE);
    chans.forEach((d, c) => x.copyToChannel(d, c));
    return x;
  };
  const rnd = seeded(11);
  const room = ctx.createConvolver();
  room.buffer = buf(Array.from({ length: channels }, () => Float32Array.from({ length: Math.floor(RATE * 0.9) }, (_, i) => (rnd() * 2 - 1) * Math.exp((-6 * i) / (RATE * 0.9)))));
  const level = ctx.createGain();
  level.gain.value = 0.35;
  room.connect(level).connect(ctx.destination);
  for (const [data, to] of [[b.dry, ctx.destination], [[b.wet], room]]) {
    const s = ctx.createBufferSource();
    s.buffer = buf(data);
    s.loop = true;
    s.connect(to);
    s.start(0, (n - pre) / RATE);
  }
  const long = await ctx.startRendering();
  return buf(Array.from({ length: channels }, (_, c) => long.getChannelData(c).slice(pre)));
}

// ---------------------------------------------------------------- playback
let loops = null;
let ac = null;
let out = null;
let filter = null;
let level = null;
const gains = {};

const ready = (async () => {
  const made = {};
  for (const name in LAYERS) made[name] = await renderLayer(LAYERS[name]);
  loops = made;
  begin();
})().catch((e) => console.warn("No score:", e));

/** Give the score somewhere to play. It starts by itself as soon as it has been rendered. */
export function attach(context, destination) {
  ac = context;
  out = destination;
  begin();
}

function begin() {
  if (!ac || !loops || level) return;
  level = ac.createGain();
  level.gain.value = 0;
  filter = ac.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 14000;
  filter.connect(level).connect(out);
  const t = ac.currentTime + 0.1;
  startedAt = t;
  for (const name in loops) {
    const s = ac.createBufferSource();
    s.buffer = loops[name];
    s.loop = true;
    gains[name] = ac.createGain();
    gains[name].gain.value = 0;
    s.connect(gains[name]).connect(filter);
    s.start(t);
  }
  loops = {}; // the players hold the audio now
  mood.at = 0;
}

const mood = { at: 0, heat: 0 };

let startedAt = 0;
/** Seconds until the next beat, or null if nothing is playing. */
export function beatIn() {
  if (!level || ac.state !== "running") return null;
  const beat = STEP * 4;
  return beat - ((((ac.currentTime - startedAt) % beat) + beat) % beat);
}

/** Fade the layers to suit what's happening. Called every frame; does its work a few times a second. */
export function follow(game, period) {
  const now = performance.now();
  if (!level || now - mood.at < 200) return;
  mood.at = now;
  const playing = game.running && !game.over;
  const held = playing && !!game.playerCaughtBy;
  let heat = 0;
  if (playing) {
    const recent = game.events.filter((e) => game.now - e.t < 4).length;
    const danger = game.mode === "student" ? Math.max(0, ...game.teachers.map((t) => t.brain.detection || 0)) : game.chaos / 90;
    heat = Math.min(1, Math.max(recent / 7, danger, (game.rowdy || 0) / 100, period - game.elapsed < 45 ? 0.75 : 0));
  }
  // Quick to build, slow to settle, so it doesn't flicker
  mood.heat += (heat - mood.heat) * (heat > mood.heat ? 0.25 : 0.03);
  const h = playing ? mood.heat : (mood.heat = 0);
  const to = (param, v, secs) => param.setTargetAtTime(v, ac.currentTime, secs);
  to(gains.bed.gain, 1, 0.3);
  to(gains.tune.gain, playing ? 0.85 : 1, 0.5);
  to(gains.groove.gain, playing ? 0.55 + 0.45 * h : 0.45, 0.4);
  to(gains.heat.gain, h < 0.25 ? 0 : (h - 0.25) / 0.75, 0.5);
  // Muffled, as if from the next classroom, while paused or being carried out
  const muffled = (playing && game.paused) || held;
  to(filter.frequency, muffled ? 520 : 14000, 0.15);
  to(level.gain, VOLUME * (muffled ? 0.8 : playing ? 0.85 : 1), 0.3);
}

// For the automated test
export const status = () => ({ playing: !!level, heat: mood.heat, layers: Object.fromEntries(Object.entries(gains).map(([k, g]) => [k, g.gain.value])), cutoff: filter?.frequency.value, volume: level?.gain.value });
export { ready, renderLayer, LAYERS };
