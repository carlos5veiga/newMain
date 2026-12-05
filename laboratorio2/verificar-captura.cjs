'use strict';
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const core = require('./avaliacao-core.js');
const source = fs.readFileSync(require('node:path').join(__dirname, 'pratica.js'), 'utf8');
function setup(mode = 'ok') {
  const elements = new Map(), events = {}, nodes = [], requests = [], workers = []; let stopped = 0, closed = 0, pending;
  function element() { return { value: '0', dataset: {}, disabled: false, hidden: false, children: [], textContent: '', handlers: {}, addEventListener(type, fn) { this.handlers[type] = fn; }, append(x) { this.children.push(x); }, replaceChildren() { this.children = []; }, removeAttribute() {}, pause() {} }; }
  const get = id => { if (!elements.has(id)) elements.set(id, element()); return elements.get(id); };
  get('recordStop').disabled = true;
  get('inputThreshold').value = '-60'; get('audioInput').value = ''; get('inputChannel').value = 'auto';
  class Context {
    constructor() { this.sampleRate = 48000; this.audioWorklet = { addModule: async () => {} }; }
    async resume() {} async close() { closed++; }
    createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
    createGain() { return { gain: {}, connect() {}, disconnect() {} }; }
  }
  class Node {
    constructor() { nodes.push(this); this.port = { postMessage: data => { if (data === 'flush') this.port.onmessage({ data: { done: true } }); else this.channel = data.channel; } }; }
    connect() {} disconnect() {}
  }
  const stream = { getTracks: () => [{ label: 'Interface USB', getSettings: () => ({ channelCount: 2 }), stop() { stopped++; }, addEventListener() {} }] };
  const doc = { getElementById: get, createElement: element, querySelectorAll: () => [get('play'), get('tempo'), get('audioInput'), get('inputChannel')], addEventListener(type, fn) { events[type] = fn; } };
  const win = { isSecureContext: mode !== 'insecure', AudioWorkletNode: Node, AudioContext: Context,
    LabPractice: { snapshot: () => ({ title: 'Teste', tempo: 120, events: [{ start: 0, duration: 1, midi: 60 }] }), stop() {} }, addEventListener(type, fn) { events[type] = fn; } };
  const context = { window: win, document: doc, navigator: { mediaDevices: { enumerateDevices: async () => [{ kind: 'audioinput', deviceId: 'usb', label: 'Interface USB' }, { kind: 'audioinput', deviceId: 'built-in', label: 'Microfone interno' }], getUserMedia: async options => {
    requests.push(options);
    if (mode === 'denied') { const e = new Error(); e.name = 'NotAllowedError'; throw e; }
    if (mode === 'pending') return new Promise(resolve => { pending = resolve; });
    return stream;
  } } }, AudioWorkletNode: Node, LabEvaluation: core, Blob, URL: { createObjectURL: () => 'blob:test', revokeObjectURL() {} },
    Float32Array, ArrayBuffer, DataView, setInterval: () => 1, clearInterval() {}, setTimeout: () => 1, clearTimeout() {},
    Worker: class { terminate() {} postMessage(data) { workers.push(data); this.onmessage({ data: { detected: 0, signal: { peakRms: 0 }, report: core.compare([{ midi: 60, start: 0, duration: .5 }], []) } }); } } };
  vm.runInNewContext(source, context);
  return { get, events, nodes, requests, workers, doc, start: () => get('recordStart').handlers.click(), test: () => get('testInput').handlers.click(), stop: () => get('recordStop').handlers.click(), cancel: () => get('recordCancel').handlers.click(), stopped: () => stopped, closed: () => closed, resolve: () => pending(stream) };
}
(async () => {
  let app = setup('insecure'); await app.start(); assert.match(app.get('recordStatus').textContent, /HTTPS/); assert.equal(app.get('recordStart').disabled, false);
  app = setup('denied'); await app.start(); assert.match(app.get('recordStatus').textContent, /não autorizado/); assert.equal(app.closed(), 1); assert.equal(app.get('play').disabled, false);
  app = setup(); await app.start(); assert.equal(app.get('recordStop').disabled, false); assert.equal(app.get('play').disabled, true);
  app.nodes[0].port.onmessage({ data: { chunk: new Float32Array(4096) } }); app.stop();
  assert.equal(app.stopped(), 1); assert.equal(app.closed(), 1); assert.equal(app.get('recordPlayback').hidden, false); assert.equal(app.get('practiceResult').hidden, false); assert.equal(app.get('play').disabled, false);
  app.cancel(); assert.equal(app.get('recordPlayback').hidden, true);
  app = setup(); await app.start(); app.doc.hidden = true; app.events.visibilitychange(); assert.equal(app.stopped(), 1); assert.equal(app.get('recordStart').disabled, false);
  app = setup('pending'); const start = app.start(); await new Promise(resolve => setImmediate(resolve)); app.cancel(); app.resolve(); await start; assert(app.stopped() >= 1); assert.equal(app.nodes.length, 0);
  app = setup(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(app.get('audioInput').children.length, 3);
  app.get('audioInput').value = 'usb'; app.get('inputChannel').value = 'right'; app.get('inputGain').value = '20';
  await app.test(); assert.equal(app.nodes[0].channel, 'right'); assert.equal(app.requests[0].audio.deviceId.exact, 'usb');
  assert.equal(app.get('recordStop').disabled, true); assert.equal(app.get('audioInput').disabled, true);
  const sound = new Float32Array(4096); for (let i = 0; i < sound.length; i++) sound[i] = .001 * Math.sin(2 * Math.PI * 440 * i / 48000);
  for (let i = 0; i < 4; i++) app.nodes[0].port.onmessage({ data: { chunk: sound.slice() } });
  assert.match(app.get('inputPitch').textContent, /Lá4/); assert.match(app.get('inputSignalStatus').textContent, /altura reconhecida/);
  await app.test(); assert.equal(app.workers.length, 0, 'Pré-teste não analisa nem armazena gravação'); assert.equal(app.get('recordStart').disabled, false);
  await app.start(); app.get('inputThreshold').value = '-66';
  app.nodes[1].port.onmessage({ data: { chunk: sound.slice() } }); app.stop();
  assert.equal(app.workers[0].thresholdDb, -66); assert(Math.abs(app.workers[0].samples[6] / sound[6] - 10) < .01, 'Ganho aplicado ao áudio avaliado');
  app = setup(); await app.test();
  for (let i = 0; i < 4; i++) app.nodes[0].port.onmessage({ data: { chunk: new Float32Array(4096) } });
  assert.match(app.get('inputSignalStatus').textContent, /abaixo do limiar/); app.cancel();
  app = setup(); await app.test();
  for (let i = 0; i < 4; i++) app.nodes[0].port.onmessage({ data: { chunk: new Float32Array(4096).fill(1) } });
  assert.match(app.get('inputSignalStatus').textContent, /saturado/); app.cancel();
  app = setup(); await app.test(); app.nodes[0].onprocessorerror();
  assert.match(app.get('recordStatus').textContent, /captura de áudio falhou/); assert.equal(app.get('recordStart').disabled, false);
  console.log('OK captura: permissões, cancelamento, listagem e escolha de dispositivo/canal, pré-teste sem gravação, ganho aplicado, altura ao vivo, silêncio/saturação, limiar enviado ao Worker, erros e liberação da entrada.');
})().catch(e => { console.error(e); process.exitCode = 1; });
