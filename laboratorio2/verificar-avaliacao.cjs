'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const core = require('./avaliacao-core.js');
function signal(notes, rate = 48000, length = 4) {
  const samples = new Float32Array(rate * length);
  for (const n of notes) for (let i = Math.floor(n.start * rate); i < Math.min(samples.length, (n.start + n.duration) * rate); i++) {
    const t = i / rate - n.start, envelope = Math.min(1, t / .015, (n.duration - t) / .015);
    const phase = 2 * Math.PI * 440 * 2 ** ((n.midi - 69) / 12) * t;
    samples[i] = .2 * envelope * (Math.sin(phase) + .25 * Math.sin(phase * 2));
  }
  return samples;
}
const reference = [60, 62, 64].map((midi, i) => ({ midi, start: i * .8, duration: .6, label: String(midi), measure: 1 }));
for (const rate of [44100, 48000]) {
  const notes = core.segment(core.frames(signal(reference.map(n => ({ ...n, start: n.start + .4 })), rate), rate));
  assert.equal(notes.length, 3, `Três notas detectadas a ${rate} Hz`);
  notes.forEach((n, i) => { assert(Math.abs(n.midi - reference[i].midi) < .1); assert(Math.abs(n.duration - .6) < .12); });
  const result = core.compare(reference, notes);
  assert.equal(result.pitch, 1); assert.equal(result.rhythm, 1); assert.equal(result.coverage, 1);
}
assert.equal(core.segment(core.frames(new Float32Array(48000), 48000)).length, 0);
// Regression: the original minimum of .006 discarded quiet but periodic singing.
const quiet = signal(reference.map(n => ({ ...n, start: n.start + .4 })));
for (let i = 0; i < quiet.length; i++) quiet[i] *= .02;
assert.equal(core.segment(core.frames(quiet, 48000)).length, 3, 'Notas fracas reconhecidas pelo limiar padrão');
assert.equal(core.segment(core.frames(quiet, 48000, { thresholdDb: -30 })).length, 0, 'Limiar configurado chega à análise');
const whisper = quiet.map(v => v * .15);
assert.equal(core.segment(core.frames(whisper, 48000, { thresholdDb: -72 })).length, 3);
let seed = 42;
const breathy = signal(reference.map(n => ({ ...n, start: n.start + .4 })));
for (let i = 0; i < breathy.length; i++) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  if (breathy[i]) breathy[i] += (seed / 4294967296 - .5) * .08;
}
assert.equal(core.segment(core.frames(breathy, 48000)).length, 3, 'Tons com ruído de sopro mantêm detecção');
assert.equal(core.compare(reference, []).pitch, null);
const wrong = core.compare(reference, reference.map(n => ({ ...n, midi: n.midi + 1 })));
assert.equal(wrong.pitch, 0);
const slow = core.compare(reference, reference.map(n => ({ ...n, start: n.start * 1.5, duration: n.duration * 1.5 })));
assert(slow.rhythm < .5);
const missing = core.compare(reference, [reference[0], reference[2]]);
assert.equal(missing.missing, 1); assert.equal(missing.matched, 2);
const extra = core.compare(reference, [...reference, { start: 3, duration: .2, midi: 80 }]);
assert.equal(extra.extra, 1);
const tied = core.expected([{ start: 0, duration: 1, midi: 60, tieStart: true }, { start: 1, duration: 1, midi: 60, tieStop: true }, { start: 2, duration: 1, rest: true }, { start: 3, duration: 1, midi: 62 }], 120, -12);
assert.equal(tied.length, 2); assert.equal(tied[0].duration, 1); assert.equal(tied[0].midi, 48); assert.equal(tied[1].start, 1.5);
assert.throws(() => core.expected([{ start: 0, duration: 2, midi: 60 }, { start: 1, duration: 2, midi: 64 }], 120), /simultâneas/);
assert.throws(() => core.expected([], 120), /não contém/);
// Range extremes and octave errors must remain audible differences.
for (const midi of [36, 48, 69, 84]) {
  const found = core.pitch(signal([{ midi, start: 0, duration: .2 }], 12000, .2).subarray(300, 1324), 12000);
  assert(found && Math.abs(found.midi - midi) < .15, `Altura ${midi}`);
}
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
for (const m of html.matchAll(/(?:src|href)="([^"]+)"/g)) assert(fs.existsSync(path.join(__dirname, m[1])), `Recurso ausente: ${m[1]}`);
assert(!html.includes('offline.js'), 'Cache experimental independente');
const catalogue = JSON.parse(fs.readFileSync(path.join(__dirname, 'solfejos/catalogo.json')));
assert.equal(catalogue.solfejos.length, 70);
for (const item of catalogue.solfejos) assert(fs.existsSync(path.join(__dirname, 'solfejos', item.arquivo)));
console.log('OK: sinais sintéticos a 44,1/48 kHz, sinais fracos, limiar configurável, sopro simulado, alturas graves/agudas, silêncio, afinação/ritmo incorretos, omissões/extras, ligaduras, pausas, oitavas e 70 solfejos.');
