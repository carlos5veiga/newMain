'use strict';
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
let Processor;
vm.runInNewContext(fs.readFileSync(require('node:path').join(__dirname, 'captura-worklet.js'), 'utf8'), {
  AudioWorkletProcessor: class { constructor() { this.messages = []; this.port = { postMessage: data => this.messages.push(data) }; } },
  registerProcessor(name, constructor) { Processor = constructor; }, Float32Array
});
const zero = new Float32Array(128), sound = Float32Array.from({ length: 128 }, (_, i) => Math.sin(i * .3) * .1);
function capture(channel, inputs, blocks = 32) {
  const p = new Processor(); p.port.onmessage({ data: { channel } });
  for (let i = 0; i < blocks; i++) p.process([inputs]);
  p.port.onmessage({ data: 'flush' });
  return p.messages.filter(m => m.chunk).flatMap(m => [...m.chunk]);
}
assert.deepEqual(capture('auto', [zero, sound]).slice(0, 128), [...sound], 'Automático captura canal 2 quando canal 1 está vazio');
assert(capture('left', [zero, sound]).every(v => v === 0));
assert.deepEqual(capture('right', [zero, sound]).slice(0, 128), [...sound]);
assert(capture('right', [sound]).every(v => v === 0), 'Canal inexistente não troca silenciosamente de entrada');
assert.deepEqual(capture('auto', [sound]).slice(0, 128), [...sound], 'Entrada mono');
assert.deepEqual(capture('auto', [sound, sound.map(v => -v)]).slice(0, 128), [...sound], 'Canais em oposição não se cancelam');
assert.equal(capture('auto', [sound], 3).length, 384, 'Flush mantém o último bloco parcial');
console.log('OK canais: mono, estéreo com canal 1 vazio, seleção explícita, canal ausente, oposição de fase e flush parcial.');
