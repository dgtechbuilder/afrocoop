// All sound is synthesised with WebAudio, so there are no audio files to load.
import * as Music from "./music.js";

let ac = null;
let master = null;
let noiseBuf = null;
let murmur = null;
let muted = false;

export function unlock() {
  if (ac) {
    if (ac.state !== "running" && !document.hidden) ac.resume();
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ac = new AC();
  master = ac.createGain();
  master.gain.value = muted ? 0 : 0.6;
  master.connect(ac.destination);
  noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
  const d = noiseBuf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < d.length; i++) {
    // Brown-ish noise: softer than white noise
    last = (last + 0.04 * (Math.random() * 2 - 1)) / 1.04;
    d[i] = last * 3.5;
  }
  Music.attach(ac, master);
}

// The score plays from the first tap, click or key press (browsers don't allow sound before that), menus included.
for (const ev of ["pointerdown", "pointerup", "click", "touchend", "keydown"]) window.addEventListener(ev, unlock, { capture: true, passive: true });
// Nothing should keep playing from a tab or app you've left.
document.addEventListener("visibilitychange", () => {
  if (ac) document.hidden ? ac.suspend() : ac.resume();
});
export const score = Music.follow;
export const beatIn = Music.beatIn;

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.setTargetAtTime(muted ? 0 : 0.6, ac.currentTime, 0.03);
  for (const b of document.querySelectorAll(".sound-btn")) b.textContent = muted ? "Sound: off" : "Sound: on";
  return muted;
}
export const isMuted = () => muted;

function tone(freq, endFreq, dur, vol, type = "sine", when = 0) {
  if (!ac) return;
  const t = ac.currentTime + when;
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function noise(dur, vol, freq, q = 1, when = 0, type = "bandpass") {
  if (!ac) return;
  const t = ac.currentTime + when;
  const s = ac.createBufferSource();
  s.buffer = noiseBuf;
  const f = ac.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ac.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(master);
  s.start(t, Math.random());
  s.stop(t + dur + 0.05);
}

// A vowel-ish crowd "oooh" from a few detuned voices through a formant filter.
function crowd(dur, vol, base = 220, up = true) {
  if (!ac) return;
  const t = ac.currentTime;
  const f = ac.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.setValueAtTime(500, t);
  f.Q.value = 3;
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.15);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  f.connect(g).connect(master);
  for (let i = 0; i < 5; i++) {
    const o = ac.createOscillator();
    o.type = "sawtooth";
    const fr = base * (1 + (Math.random() - 0.5) * 0.12);
    o.frequency.setValueAtTime(fr, t);
    o.frequency.linearRampToValueAtTime(fr * (up ? 1.25 : 0.8), t + dur);
    o.connect(f);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
}

export function startAmbience() {
  if (!ac || murmur) return;
  const s = ac.createBufferSource();
  s.buffer = noiseBuf;
  s.loop = true;
  const f = ac.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.value = 420;
  f.Q.value = 0.8;
  const g = ac.createGain();
  g.gain.value = 0.05;
  s.connect(f).connect(g).connect(master);
  s.start();
  murmur = { s, g };
}
export function setAmbience(level) {
  if (murmur) murmur.g.gain.setTargetAtTime(0.03 + level * 0.12, ac.currentTime, 0.3);
}
export function stopAmbience() {
  if (murmur) {
    murmur.s.stop();
    murmur = null;
  }
}

export const sfx = {
  bell() {
    // A struck wheel rim: clangy partials with a slow decay, repeated
    for (let k = 0; k < 6; k++) {
      [523, 1187, 1960, 2730].forEach((f, i) => tone(f, f * 0.995, 0.9, 0.2 / (i + 1), "sine", k * 0.28));
    }
  },
  whistle() {
    if (!ac) return;
    const t = ac.currentTime;
    const o = ac.createOscillator();
    const lfo = ac.createOscillator();
    const lg = ac.createGain();
    const g = ac.createGain();
    o.frequency.value = 2600;
    lfo.frequency.value = 38;
    lg.gain.value = 180;
    lfo.connect(lg).connect(o.frequency);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.25, t + 0.03);
    g.gain.setValueAtTime(0.25, t + 0.55);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
    o.connect(g).connect(master);
    o.start(t);
    lfo.start(t);
    o.stop(t + 0.75);
    lfo.stop(t + 0.75);
  },
  throw: () => noise(0.18, 0.25, 1500, 0.6),
  hit: () => { tone(320, 160, 0.09, 0.3, "triangle"); noise(0.06, 0.3, 2500); },
  bang: () => { tone(120, 60, 0.12, 0.5, "sine"); noise(0.08, 0.35, 600, 1); },
  shove: () => noise(0.15, 0.3, 400, 0.7),
  swish: () => { noise(0.22, 0.35, 3200, 0.8); tone(660, 990, 0.12, 0.2, "triangle", 0.05); tone(990, 1320, 0.16, 0.2, "triangle", 0.14); },
  crumple: () => { for (let i = 0; i < 5; i++) noise(0.05, 0.3, 2200 + Math.random() * 2500, 1.2, i * 0.06 + Math.random() * 0.03); },
  riot: () => { crowd(1.8, 0.16, 260, true); for (let i = 0; i < 8; i++) tone(110, 55, 0.12, 0.45, "sine", i * 0.13); },
  // Your own hits land harder: a low knock under the paper or the shove
  knock: () => { tone(150, 55, 0.13, 0.45, "sine"); noise(0.05, 0.4, 1800, 0.8); },
  reach: () => { noise(0.4, 0.22, 700, 0.7); tone(300, 620, 0.35, 0.08, "triangle"); },
  pickup: () => tone(880, 1320, 0.1, 0.18, "sine"),
  // One shout from the class: higher and louder as the noise builds and more classmates join
  chant: (level, n) => { crowd(0.28, 0.04 + 0.05 * level + 0.004 * Math.min(10, n), 200 + 140 * level, true); tone(120, 60, 0.1, 0.25 + 0.2 * level, "sine"); },
  ooh: () => crowd(0.9, 0.08, 200, true),
  laugh: () => {
    for (let i = 0; i < 4; i++) tone(420 + Math.random() * 120, 380, 0.09, 0.06, "triangle", i * 0.11);
  },
  ouch: () => tone(500, 260, 0.2, 0.15, "square"),
  caught: () => { crowd(1.2, 0.1, 170, false); },
  thud: () => { tone(90, 40, 0.3, 0.6, "sine"); noise(0.2, 0.3, 300); },
  combo: (n) => tone(600 + n * 120, 900 + n * 120, 0.12, 0.15, "triangle"),
  wrong: () => { tone(300, 200, 0.25, 0.2, "sawtooth"); },
  win: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, f, 0.35, 0.2, "triangle", i * 0.12)),
  lose: () => [392, 330, 262].forEach((f, i) => tone(f, f * 0.98, 0.5, 0.2, "triangle", i * 0.25)),
};

export function play(name, ...args) {
  if (ac && sfx[name]) sfx[name](...args);
}
