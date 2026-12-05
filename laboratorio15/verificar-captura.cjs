'use strict';
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const core = require('./pitch-core.js');
const source = fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8');
function setup(mode = 'ok') {
  const elements = new Map(), events = {}, nodes = [], workers = [], requests = [], contexts = [];
  let stopped = 0, closed = 0, resolvePermission, deviceEvents = {};
  function el() {
    return { value: '', textContent: '', disabled: false, hidden: false, dataset: {}, children: [], handlers: {}, style: { setProperty() {} }, attributes: {},
      addEventListener(type, fn) { this.handlers[type] = fn; }, setAttribute(name, value) { this.attributes[name] = value; },
      append(...items) { this.children.push(...items); }, replaceChildren(...items) { this.children = items; }, get options() { return this.children; } };
  }
  const get = id => { if (!elements.has(id)) elements.set(id, el()); return elements.get(id); };
  get('inputChannel').value = 'auto'; get('inputChannel').children = [el(), el(), el()];
  get('inputGain').value = '0'; get('threshold').value = '-60'; get('history').clientWidth = 700; get('history').clientHeight = 255;
  const drawing = new Proxy({}, { get: (target, property) => target[property] || (() => {}) }); get('history').getContext = () => drawing;
  const track = { label: 'Interface USB', readyState: 'live', getSettings: () => ({ channelCount: 2 }), stop() { stopped++; }, addEventListener(type, fn) { deviceEvents[type] = fn; } };
  const stream = { getTracks: () => [track], getAudioTracks: () => [track] };
  class Context {
    constructor() { contexts.push(this); this.currentTime = 1; this.sampleRate = 48000; this.state = 'running'; this.audioWorklet = { addModule: async () => { if (mode === 'module-error') throw new Error('Falha ao carregar AudioWorklet'); } }; }
    async resume() { if (mode === 'resume-error') throw new Error('Não foi possível abrir áudio'); }
    async close() { this.state = 'closed'; closed++; }
    createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
    createGain() { return { gain: {}, connect() {}, disconnect() {} }; }
  }
  class Worklet {
    constructor() { nodes.push(this); this.port = { postMessage: data => { this.channel = data.channel; } }; }
    connect() {} disconnect() {}
  }
  class Worker {
    constructor(url) { this.url = url; workers.push(this); this.messages = []; }
    postMessage(data) { this.messages.push(data); }
    answer(data = this.messages.at(-1)) { this.onmessage({ data: { ...core.detect(data.samples, data.rate, data.options), time: data.time, channel: data.channel, channels: data.channels } }); }
    terminate() { this.terminated = true; }
  }
  const document = { getElementById: get, createElement: el, addEventListener(type, fn) { events[type] = fn; } };
  const window = { isSecureContext: mode !== 'insecure', AudioContext: Context, AudioWorkletNode: Worklet, Worker, addEventListener(type, fn) { events[type] = fn; } };
  const scope = { window, document, navigator: { mediaDevices: { enumerateDevices: async () => [{ kind: 'audioinput', deviceId: 'usb', label: 'Interface USB' }, { kind: 'audioinput', deviceId: 'builtin', label: 'Interno' }], addEventListener(type, fn) { events[type] = fn; }, getUserMedia: async constraints => {
    requests.push(constraints); if (mode === 'denied') { const e = new Error(); e.name = 'NotAllowedError'; throw e; }
    if (mode === 'pending') return new Promise(resolve => { resolvePermission = resolve; });
    return stream;
  } } }, AudioWorkletNode: Worklet, Worker, VocalPitch: core, performance: { now: () => 0 },
    setInterval: fn => { events.watchdog = fn; return 1; }, clearInterval() {}, requestAnimationFrame() {} };
  vm.runInNewContext(source, scope);
  return { get, events, nodes, workers, requests, contexts, deviceEvents, document,
    start: () => get('start').handlers.click(), stop: () => get('stop').handlers.click(),
    resolve: () => resolvePermission(stream), stopped: () => stopped, closed: () => closed };
}
const tick = () => new Promise(resolve => setImmediate(resolve));
function frame(hz = 440, time = 1) { return { samples: Float32Array.from({ length: 4096 }, (_, i) => .2 * Math.sin(2 * Math.PI * hz * i / 48000)), time, channel: 1, channels: 2 }; }
(async () => {
  let app = setup('insecure'); await app.start(); assert.match(app.get('status').textContent, /HTTPS/); assert.equal(app.requests.length, 0);
  app = setup('denied'); await app.start(); assert.match(app.get('status').textContent, /não autorizado/); assert.equal(app.closed(), 1); assert.equal(app.get('start').disabled, false);
  app = setup('module-error'); await app.start(); assert.equal(app.stopped(), 1); assert.equal(app.closed(), 1);
  app = setup('resume-error'); await app.start(); assert.equal(app.stopped(), 1); assert.equal(app.closed(), 1);
  app = setup('pending'); const pending = app.start(); await tick(); app.stop(); app.resolve(); await pending;
  assert(app.stopped() >= 1); assert.equal(app.nodes.length, 0); assert.equal(app.closed(), 1); assert.equal(app.get('start').disabled, false);
  app = setup(); await tick(); assert.equal(app.get('audioInput').children.length, 3);
  app.get('audioInput').value = 'usb'; app.get('inputChannel').value = '1'; await app.start();
  assert.equal(app.requests[0].audio.deviceId.exact, 'usb'); assert.equal(app.requests[0].audio.echoCancellation, false);
  assert.equal(app.nodes[0].channel, '1'); assert.equal(app.get('audioInput').disabled, true);
  assert.equal(app.get('inputChannel').disabled, false); assert.equal(app.get('stop').disabled, false);
  const port = app.nodes[0].port;
  port.onmessage({ data: frame() }); assert.equal(app.workers[0].messages.length, 1);
  for (let i = 0; i < 10; i++) port.onmessage({ data: frame(435, 1.1 + i * .035) });
  assert.equal(app.workers[0].messages.length, 1, 'Só um quadro em análise');
  app.workers[0].answer(); assert.match(app.get('note').textContent, /Lá4/); assert.match(app.get('verdict').textContent, /Afinada/);
  assert.equal(app.workers[0].messages.length, 2); assert.equal(app.workers[0].messages[1].time, 1.415, 'Somente o quadro mais recente fica pendente');
  app.workers[0].answer(); assert.match(app.get('verdict').textContent, /Subtonada/); assert.equal(app.get('needle').hidden, false);
  assert(Number(app.get('tuningScale').attributes['aria-valuenow']) < 0);
  app.get('inputGain').value = '12'; app.get('threshold').value = '-66'; port.onmessage({ data: frame(445, 1.5) });
  assert.equal(app.workers[0].messages.at(-1).options.gainDb, 12); assert.equal(app.workers[0].messages.at(-1).options.thresholdDb, -66);
  app.workers[0].answer(); assert.match(app.get('verdict').textContent, /Sobretonada/);
  port.onmessage({ data: { ...frame(), samples: new Float32Array(4096), time: 1.6 } }); app.workers[0].answer();
  assert.equal(app.get('note').textContent, '—'); assert.equal(app.get('needle').hidden, true);
  app.get('inputChannel').value = 'auto'; app.get('inputChannel').handlers.change(); assert.equal(app.nodes[0].channel, 'auto');
  app.stop(); assert.equal(app.stopped(), 1); assert.equal(app.closed(), 1); assert(app.workers[0].terminated);
  assert.equal(app.get('audioInput').disabled, false); assert.equal(app.get('start').disabled, false);
  app = setup(); await app.start(); app.document.hidden = true; app.events.visibilitychange(); assert.equal(app.stopped(), 1);
  app = setup(); await app.start(); app.deviceEvents.ended(); assert.equal(app.stopped(), 1); assert.match(app.get('status').textContent, /desconectado/);
  app = setup(); await app.start(); app.nodes[0].onprocessorerror(); assert.equal(app.stopped(), 1);
  app = setup(); await app.start(); app.workers[0].onerror({ preventDefault() {} }); assert.equal(app.stopped(), 1);
  app = setup(); await app.start(); app.contexts[0].state = 'suspended'; app.contexts[0].onstatechange(); assert.equal(app.stopped(), 1);
  console.log('OK: contexto seguro, permissões, falhas de módulo/contexto, cancelamento pendente, dispositivos/canais, fila limitada, nota/ponteiro, ganho/limiar, silêncio, desconexão e liberação da captura. APIs simuladas; microfone real ainda requer teste manual.');
})().catch(error => { console.error(error); process.exitCode = 1; });
