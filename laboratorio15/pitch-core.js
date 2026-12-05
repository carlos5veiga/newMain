/* Standalone, deterministic monophonic YIN detector. Shared with the Worker and tests. */
(function (root) {
  'use strict';
  const names = ['Dó', 'Dó♯', 'Ré', 'Ré♯', 'Mi', 'Fá', 'Fá♯', 'Sol', 'Sol♯', 'Lá', 'Lá♯', 'Si'];
  const noteName = midi => names[((midi % 12) + 12) % 12] + (Math.floor(midi / 12) - 1);
  const frequency = midi => 440 * 2 ** ((midi - 69) / 12);
  function describe(hz) {
    const midi = 69 + 12 * Math.log2(hz / 440), nearest = Math.round(midi);
    return { hz, midi, nearest, name: noteName(nearest), cents: (midi - nearest) * 100 };
  }
  function color(cents) {
    // Green within ±10 cents; interpolate RGB through amber toward red at ±50.
    const t = Math.max(0, Math.min(1, (Math.abs(cents) - 10) / 40));
    const stops = [[33, 131, 77], [204, 126, 26], [213, 46, 46]], i = t < .5 ? 0 : 1, f = (t - i * .5) * 2;
    return `rgb(${stops[i].map((v, n) => Math.round(v + (stops[i + 1][n] - v) * f)).join(', ')})`;
  }
  function detect(input, sampleRate, { gainDb = 0, thresholdDb = -60 } = {}) {
    const gain = 10 ** (gainDb / 20); let energy = 0, peak = 0, mean = 0;
    for (const v of input) { energy += v * v; mean += v; peak = Math.max(peak, Math.abs(v)); }
    const rms = Math.sqrt(energy / Math.max(1, input.length)) * gain;
    const db = Math.max(-90, 20 * Math.log10(Math.max(1e-9, rms)));
    const base = { db, clipped: peak >= .98 || peak * gain >= .98, pitch: null };
    if (!input.length || sampleRate < 8000 || db < thresholdDb) return base;
    mean /= input.length;
    // Block averaging reduces cost. A full window always covers at least 80 ms.
    const factor = Math.max(1, Math.floor(sampleRate / 22050)), rate = sampleRate / factor;
    const samples = new Float32Array(Math.floor(input.length / factor));
    for (let i = 0; i < samples.length; i++) {
      let sum = 0; for (let j = 0; j < factor; j++) sum += input[i * factor + j] - mean;
      samples[i] = sum / factor;
    }
    const max = Math.min(Math.ceil(rate / 65), Math.floor(samples.length / 2));
    const min = Math.max(2, Math.floor(rate / 1500)), count = samples.length - max;
    if (max <= min + 2) return base;
    const diff = new Float32Array(max + 1); let total = 0;
    for (let lag = 1; lag <= max; lag++) {
      let d = 0; for (let j = 0; j < count; j++) { const v = samples[j] - samples[j + lag]; d += v * v; }
      total += d; diff[lag] = total > 0 ? d * lag / total : 1;
    }
    for (let lag = min; lag < max; lag++) {
      if (diff[lag] >= .15) continue;
      while (lag + 1 < max && diff[lag + 1] < diff[lag]) lag++;
      const a = diff[lag - 1], b = diff[lag], c = diff[lag + 1];
      if (c === undefined) return base;
      const denom = a - 2 * b + c, shift = denom ? Math.max(-1, Math.min(1, .5 * (a - c) / denom)) : 0;
      // Refine the selected period at the original sample rate. This avoids
      // interpolation bias on high notes after the inexpensive coarse search.
      const coarse = (lag + shift) * factor, center = Math.round(coarse);
      const from = Math.max(2, center - 2), to = Math.min(input.length - 2, center + 2);
      const length = input.length - to - 1, native = [];
      for (let period = from - 1; period <= to + 1; period++) {
        let value = 0; for (let j = 0; j < length; j++) { const v = input[j] - input[j + period]; value += v * v; }
        native[period - from + 1] = value;
      }
      let best = from;
      for (let period = from + 1; period <= to; period++) if (native[period - from + 1] < native[best - from + 1]) best = period;
      const k = best - from + 1, denominator = native[k - 1] - 2 * native[k] + native[k + 1];
      const offset = denominator ? Math.max(-1, Math.min(1, .5 * (native[k - 1] - native[k + 1]) / denominator)) : 0;
      const hz = sampleRate / (best + offset);
      if (hz < 65 || hz > 1500) return base;
      base.pitch = { ...describe(hz), confidence: 1 - b }; return base;
    }
    return base;
  }
  const api = { noteName, frequency, describe, color, detect };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.VocalPitch = api;
})(globalThis);
