/* Pure analysis functions shared by the worker and deterministic tests. */
(() => {
  'use strict';
  const median = values => { const a = [...values].sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)] : null; };
  function expected(events, tempo, octave = 0) {
    const result = [], ties = new Map(), scale = 60 / tempo;
    for (const e of [...events].sort((a, b) => a.start - b.start)) {
      if (e.rest || e.grace || e.midi == null || e.duration <= 0) continue;
      const prior = ties.get(e.midi);
      if (e.tieStop && prior && Math.abs(prior.start + prior.duration - e.start * scale) < .001) {
        prior.duration += e.duration * scale;
        if (!e.tieStart) ties.delete(e.midi);
      } else {
        const n = { start: e.start * scale, duration: e.duration * scale, midi: e.midi + octave, label: e.label, measure: e.measure };
        result.push(n); if (e.tieStart) ties.set(e.midi, n); else ties.delete(e.midi);
      }
    }
    for (let i = 1; i < result.length; i++) if (result[i].start < result[i - 1].start + result[i - 1].duration - .01)
      throw new Error('Esta melodia contém notas simultâneas. Escolha uma voz com uma nota por vez.');
    if (!result.length) throw new Error('A melodia selecionada não contém notas para avaliar.');
    const origin = result[0].start;
    return result.map(n => ({ ...n, start: n.start - origin }));
  }
  // YIN difference function, cumulative mean normalization and parabolic refinement.
  function pitch(samples, rate) {
    const max = Math.min(Math.floor(rate / 65), Math.floor(samples.length / 2)), min = Math.floor(rate / 1500);
    const diff = new Float32Array(max + 1); let sum = 0;
    for (let lag = 1; lag <= max; lag++) {
      let d = 0; for (let j = 0; j < samples.length - max; j++) { const v = samples[j] - samples[j + lag]; d += v * v; }
      sum += d; diff[lag] = sum ? d * lag / sum : 1;
    }
    for (let lag = Math.max(2, min); lag < max - 1; lag++) if (diff[lag] < .2) {
      while (lag + 1 < max && diff[lag + 1] < diff[lag]) lag++;
      const a = diff[lag - 1], b = diff[lag], c = diff[lag + 1], denominator = a - 2 * b + c;
      const refined = lag + (denominator ? .5 * (a - c) / denominator : 0);
      return { midi: 69 + 12 * Math.log2(rate / refined / 440), confidence: 1 - b };
    }
    return null;
  }
  function frames(samples, rate, options = {}) {
    // Average into 12 kHz bins to reduce high-frequency aliasing and CPU cost.
    const target = 12000, size = Math.floor(samples.length * target / rate), audio = new Float32Array(size);
    for (let i = 0; i < size; i++) {
      const from = Math.floor(i * rate / target), to = Math.max(from + 1, Math.floor((i + 1) * rate / target));
      let sum = 0; for (let j = from; j < to; j++) sum += samples[j]; audio[i] = sum / (to - from);
    }
    const levels = [];
    for (let i = 0; i + 1024 <= size; i += 240) {
      let energy = 0, clipped = false;
      const frame = audio.subarray(i, i + 1024);
      for (const v of frame) { energy += v * v; if (Math.abs(v) > .98) clipped = true; }
      levels.push({ time: (i + 512) / target, rms: Math.sqrt(energy / 1024), frame, clipped });
    }
    const thresholdDb = Math.max(-72, Math.min(-30, Number(options.thresholdDb ?? -60)));
    const gate = 10 ** (thresholdDb / 20);
    return levels.map(({ frame, ...f }) => ({ ...f, ...(f.rms >= gate ? pitch(frame, target) : null) }));
  }
  function segment(frames) {
    const notes = []; let current = null, candidate = [], quiet = 0, previousRms = 0;
    function close(end) {
      if (current && end - current.start >= .08 && current.values.length >= 3)
        notes.push({ start: current.start, duration: end - current.start, midi: median(current.values) });
      current = null;
    }
    for (const f of frames) {
      if (f.midi == null) { quiet++; if (quiet >= 3) { close(f.time - .04); candidate = []; } previousRms = f.rms; continue; }
      quiet = 0;
      const same = current && Math.abs(f.midi - median(current.values.slice(-7))) < .75;
      const attack = same && f.rms > previousRms * 2.2 && previousRms > .003 && f.time - current.start > .12;
      if (same && !attack && !candidate.length) { current.values.push(f.midi); candidate = []; }
      else {
        if (candidate.length && Math.abs(f.midi - candidate[0].midi) > .75) candidate = [];
        candidate.push(f);
        if (candidate.length >= 3) {
          const start = candidate[0].time - .02; close(start);
          current = { start, values: candidate.map(x => x.midi) }; candidate = [];
        }
      }
      previousRms = f.rms;
    }
    close((frames.at(-1)?.time || 0) + .02);
    return notes;
  }
  function compare(reference, detected) {
    if (!detected.length) return { rows: [], missing: reference.length, extra: 0, matched: 0, pitch: null, rhythm: null, coverage: 0 };
    const origin = detected[0].start, notes = detected.map(n => ({ ...n, start: n.start - origin }));
    const n = reference.length, m = notes.length;
    const dp = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
    const op = Array.from({ length: n + 1 }, () => new Uint8Array(m + 1));
    for (let i = 1; i <= n; i++) { dp[i][0] = i * 2; op[i][0] = 1; }
    for (let j = 1; j <= m; j++) { dp[0][j] = j * 2; op[0][j] = 2; }
    for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
      const a = reference[i - 1], b = notes[j - 1];
      const cost = Math.min(3, Math.abs(a.midi - b.midi) / 2) + Math.min(2, Math.abs(a.start - b.start) / Math.max(.3, a.duration));
      const values = [dp[i - 1][j - 1] + cost, dp[i - 1][j] + 2, dp[i][j - 1] + 2];
      const best = values.indexOf(Math.min(...values)); dp[i][j] = values[best]; op[i][j] = best;
    }
    let i = n, j = m, extra = 0, missing = 0; const rows = [];
    while (i || j) {
      const action = op[i][j];
      if (action === 1) { missing++; rows.push({ expected: reference[--i], missing: true }); }
      else if (action === 2) { extra++; j--; }
      else { const a = reference[--i], b = notes[--j]; rows.push({ expected: a, actual: b,
        cents: (b.midi - a.midi) * 100, onset: b.start - a.start, durationError: b.duration - a.duration }); }
    }
    rows.reverse(); const matched = rows.filter(r => !r.missing);
    const pitchOK = matched.filter(r => Math.abs(r.cents) <= 50).length;
    const rhythmOK = matched.filter(r => Math.abs(r.durationError) <= Math.max(.12, r.expected.duration * .25) && Math.abs(r.onset) <= Math.max(.15, r.expected.duration * .25)).length;
    return { rows, missing, extra, matched: matched.length, pitch: matched.length ? pitchOK / matched.length : null,
      rhythm: matched.length ? rhythmOK / matched.length : null, coverage: matched.length / n };
  }
  const api = { expected, pitch, frames, segment, compare };
  if (typeof module !== 'undefined') module.exports = api;
  else globalThis.LabEvaluation = api;
})();
