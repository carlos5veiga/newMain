'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const core = require('./pitch-core.js');
const read = name => fs.readFileSync(path.join(__dirname, name), 'utf8');
function tone(hz, rate, amplitude = .2, harmonics = false) {
  const size = 2 ** Math.ceil(Math.log2(rate * .08));
  return Float32Array.from({ length: size }, (_, i) => {
    const phase = 2 * Math.PI * hz * i / rate;
    return amplitude * (Math.sin(phase) + (harmonics ? 1.3 * Math.sin(2 * phase) + .5 * Math.sin(3 * phase) : 0));
  });
}
let cases = 0, maxError = 0;
for (const rate of [44100, 48000, 96000]) {
  for (const midi of [36, 43, 48, 57, 60, 69, 76, 84, 89]) {
    for (const cents of [-40, -18, 0, 8, 25, 45]) {
      // The documented range begins at 65 Hz.
      const hz = core.frequency(midi + cents / 100); if (hz < 65 || hz > 1500) continue;
      for (const harmonics of [false, true]) {
        const result = core.detect(tone(hz, rate, .1, harmonics), rate);
        assert(result.pitch, `Nota ausente: ${midi}, ${cents}, ${rate}`);
        const error = Math.abs(1200 * Math.log2(result.pitch.hz / hz)); maxError = Math.max(maxError, error);
        assert(error < 4, `Erro ${error.toFixed(2)} cents: ${midi}, ${cents}, ${rate}, harmônicos ${harmonics}`);
        assert.equal(result.pitch.nearest, midi); cases++;
      }
    }
  }
}
assert.equal(core.describe(440).name, 'Lá4'); assert.equal(core.describe(core.frequency(60)).name, 'Dó4');
assert(core.describe(435).cents < 0); assert(core.describe(445).cents > 0);
assert.equal(core.color(0), core.color(10)); assert.equal(core.color(25), core.color(-25)); assert.notEqual(core.color(10), core.color(40));
assert.equal(core.detect(new Float32Array(4096), 48000).pitch, null);
assert.equal(core.detect(new Float32Array(4096).fill(.4), 48000).pitch, null, 'DC não é uma nota');
let seed = 7;
const noise = Float32Array.from({ length: 4096 }, () => { seed = (1664525 * seed + 1013904223) >>> 0; return (seed / 2 ** 32 - .5) * .2; });
assert.equal(core.detect(noise, 48000).pitch, null, 'Ruído não deve parecer uma nota');
assert.equal(core.detect(tone(440, 48000, .0001), 48000).pitch, null);
assert(core.detect(tone(440, 48000, .0001), 48000, { gainDb: 24 }).pitch, 'Ganho permite sinal fraco');
assert(core.detect(tone(440, 48000, 1), 48000).clipped);
assert(core.detect(tone(440, 48000, .2), 48000, { gainDb: 20 }).clipped);
// AudioWorklet runs as shipped, including automatic selection and ring chronology.
let Processor;
vm.runInNewContext(read('capture-worklet.js'), { Float32Array, sampleRate: 48000, currentTime: 0,
  AudioWorkletProcessor: class { constructor() { this.frames = []; this.port = { postMessage: data => this.frames.push(data) }; } },
  registerProcessor(name, value) { assert.equal(name, 'vocal-capture'); Processor = value; }
});
function feed(processor, channelMode = 'right', blocks = 80) {
  for (let b = 0; b < blocks; b++) {
    const sound = Float32Array.from({ length: 128 }, (_, i) => .2 * Math.sin(2 * Math.PI * 440 * (b * 128 + i) / 48000));
    processor.process([[channelMode === 'mono' ? sound : new Float32Array(128), sound]]);
  }
}
let processor = new Processor(); feed(processor);
assert(processor.frames.length > 2); assert.equal(processor.frames[0].channel, 1);
assert(Math.abs(core.detect(processor.frames[0].samples, 48000).pitch.hz - 440) < 1);
processor = new Processor(); processor.port.onmessage({ data: { channel: '0' } }); feed(processor);
assert(processor.frames.every(f => f.samples.every(v => v === 0)), 'Canal 1 vazio não é misturado com canal 2');
processor = new Processor(); processor.port.onmessage({ data: { channel: '1' } }); feed(processor);
assert(processor.frames[0].samples.some(v => v !== 0));
processor = new Processor();
for (let b = 0; b < 80; b++) processor.process([[new Float32Array(128).fill(.2), new Float32Array(128).fill(-.2)]]);
assert(processor.frames[0].samples.every(v => v === Math.fround(.2)), 'Automático não cancela canais em oposição de fase');
// Worker smooths while preserving sign, drops silence and reacts to a new note.
let workerResult; const workerScope = { VocalPitch: core, importScripts() {}, self: { postMessage(data) { workerResult = data; } } };
vm.runInNewContext(read('pitch-worker.js'), workerScope);
function analyze(hz, time, amplitude = .2) { workerScope.self.onmessage({ data: { samples: tone(hz, 48000, amplitude), rate: 48000, time, channel: 0, channels: 1, options: {} } }); return workerResult; }
assert(analyze(core.frequency(69 - .25), .1).pitch.cents < -20);
assert(analyze(core.frequency(69 + .25), .2).pitch.cents > 20);
assert.equal(analyze(440, .3, 0).pitch, null);
assert.equal(analyze(core.frequency(60), .4).pitch.name, 'Dó4');
// Local resources, labels and publication completeness.
const html = read('index.html'), ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
assert.equal(new Set(ids).size, ids.length);
for (const m of html.matchAll(/(?:src|href)="([^"]+)"/g)) if (!m[1].startsWith('#')) assert(fs.existsSync(path.resolve(__dirname, m[1])), `Recurso inexistente: ${m[1]}`);
for (const m of read('app.js').matchAll(/\$\('([^']+)'\)/g)) assert(ids.includes(m[1]), `Elemento ausente: ${m[1]}`);
console.log(`OK: ${cases} sinais a 44,1/48/96 kHz; erro máximo ${maxError.toFixed(2)} cents. Silêncio, DC, ruído, ganho, saturação, canais, ring buffer, Worker e recursos locais verificados.`);
