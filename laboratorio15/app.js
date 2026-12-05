(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  let session = null, listing = 0, points = [], frozenTime = 0, lastDraw = 0;
  const canvas = $('history'), ctx = canvas.getContext('2d');
  function status(text, error = false) { $('status').textContent = text; $('status').dataset.error = String(error); }
  function controls(active) {
    $('start').disabled = active; $('stop').disabled = !active;
    $('audioInput').disabled = active;
    $('captureBadge').dataset.active = String(active);
    $('captureBadge').textContent = active ? 'Abrindo microfone…' : 'Microfone desligado';
  }
  function clearPitch(text = 'Cante e sustente uma nota') {
    $('note').textContent = '—'; $('frequency').textContent = '— Hz'; $('cents').textContent = '— cents';
    $('verdict').textContent = text; $('noteDisplay').style.setProperty('--pitch', '#566b70');
    $('needle').hidden = true; $('tuningScale').setAttribute('aria-valuetext', 'Sem nota detectada');
    $('tuningScale').setAttribute('aria-valuenow', '0');
  }
  function showPitch(pitch) {
    const cents = Math.round(pitch.cents), sign = cents > 0 ? '+' : cents < 0 ? '−' : '';
    const text = Math.abs(pitch.cents) <= 10 ? 'Afinada' : pitch.cents < 0 ? 'Subtonada · suba um pouco' : 'Sobretonada · desça um pouco';
    $('note').textContent = pitch.name; $('frequency').textContent = `${pitch.hz.toFixed(1)} Hz`;
    $('cents').textContent = `${sign}${Math.abs(cents)} cents`; $('verdict').textContent = text;
    $('noteDisplay').style.setProperty('--pitch', VocalPitch.color(pitch.cents));
    $('needle').hidden = false; $('needle').style.left = `${Math.max(0, Math.min(100, 50 + pitch.cents))}%`;
    $('tuningScale').setAttribute('aria-valuenow', String(cents));
    $('tuningScale').setAttribute('aria-valuetext', `${pitch.name}, ${cents} cents, ${text}`);
  }
  async function devices() {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    const request = ++listing;
    try {
      const all = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput');
      if (request !== listing) return;
      const selected = $('audioInput').value, option = (value, text) => { const el = document.createElement('option'); el.value = value; el.textContent = text; return el; };
      $('audioInput').replaceChildren(option('', 'Padrão do sistema'));
      all.filter(d => d.deviceId && d.deviceId !== 'default').forEach((d, i) => $('audioInput').append(option(d.deviceId, d.label || `Entrada ${i + 1} · autorize para ver o nome`)));
      const found = all.some(d => d.deviceId === selected);
      $('audioInput').value = found ? selected : '';
      $('deviceHelp').textContent = selected && !found ? 'A entrada escolhida não está mais disponível. Pare e confira a seleção antes de iniciar novamente.' : all.some(d => d.label) ? 'Para trocar o dispositivo, pare o microfone, escolha a entrada e inicie novamente. O canal pode ser alterado durante o uso.' : 'Inicie e autorize o microfone para revelar os nomes dos dispositivos. Depois, pare e escolha a entrada desejada.';
    } catch { $('deviceHelp').textContent = 'Não foi possível listar as entradas. Confira a permissão do microfone no navegador.'; }
  }
  function channels(count) {
    const selected = $('inputChannel').value;
    const total = Math.max(2, Math.min(32, count || 2));
    if ($('inputChannel').options.length === total + 1) return;
    const options = [];
    for (let i = -1; i < total; i++) {
      const el = document.createElement('option'); el.value = i < 0 ? 'auto' : String(i);
      el.textContent = i < 0 ? 'Automático · maior sinal' : `Canal ${i + 1}${i === 0 ? ' / esquerdo' : i === 1 ? ' / direito' : ''}`; options.push(el);
    }
    $('inputChannel').replaceChildren(...options);
    $('inputChannel').value = selected === 'auto' || Number(selected) < total ? selected : 'auto';
  }
  function stop(text = 'Microfone desligado. Clique em iniciar para cantar.', error = false) {
    const s = session; session = null;
    if (s) {
      frozenTime = s.context?.currentTime || frozenTime;
      clearInterval(s.watchdog); s.pending = null;
      s.stream?.getTracks().forEach(track => track.stop());
      if (s.node) { s.node.port.onmessage = null; s.node.disconnect(); }
      s.source?.disconnect(); s.mute?.disconnect(); s.worker?.terminate();
      if (s.context) { s.context.onstatechange = null; s.context.close().catch(() => {}); }
    }
    controls(false); clearPitch('Pronto para ouvir sua voz');
    $('level').value = -90; $('levelValue').textContent = '— dBFS';
    $('signal').textContent = 'Sem sinal'; $('activeDevice').textContent = 'Nenhum dispositivo ativo.';
    status(text, error); draw();
  }
  function errorText(error) {
    const messages = {
      NotAllowedError: 'Microfone não autorizado. Libere o acesso nas permissões do navegador e tente novamente.',
      NotFoundError: 'Nenhum microfone foi encontrado. Conecte uma entrada e atualize os dispositivos.',
      OverconstrainedError: 'A entrada escolhida não está disponível. Atualize a lista e escolha outro dispositivo.',
      NotReadableError: 'Não foi possível abrir o microfone. Verifique a conexão e se outro aplicativo está usando a entrada.',
      SecurityError: 'O navegador bloqueou o microfone. Confira as permissões e abra por HTTPS ou localhost.'
    };
    return messages[error.name] || error.message || 'Não foi possível iniciar o afinador. Tente novamente.';
  }
  function send(s, frame) {
    s.busy = true;
    s.worker.postMessage({ ...frame, rate: s.context.sampleRate, options: { gainDb: Number($('inputGain').value), thresholdDb: Number($('threshold').value) } }, [frame.samples.buffer]);
  }
  function receive(s, data) {
    if (session !== s) return;
    if (data.error) { stop('A análise de altura falhou. Pare e inicie novamente.', true); return; }
    s.busy = false; s.lastResult = performance.now();
    $('level').value = data.db; $('levelValue').textContent = `${Math.round(data.db)} dBFS`;
    channels(data.channels);
    if (data.pitch) showPitch(data.pitch); else clearPitch();
    $('signal').textContent = data.clipped ? 'Sinal saturado: reduza o ganho digital ou o ganho do equipamento.' : data.channel >= data.channels ? 'O canal escolhido não existe nesta entrada. Escolha outro canal ou use Automático.' : data.db < Number($('threshold').value) ? 'Sinal abaixo do limiar. Aproxime-se do microfone ou ajuste o ganho.' : data.pitch ? 'Nota reconhecida · acompanhe o ponteiro.' : 'Som recebido. Sustente uma nota, sem fala ou acompanhamento.';
    $('activeDevice').textContent = `${s.label} · canal ${data.channel + 1} de ${data.channels} · ${s.context.sampleRate.toLocaleString('pt-BR')} Hz`;
    points.push({ time: data.time, midi: data.pitch?.midi ?? null, cents: data.pitch?.cents ?? 0 });
    if (points.length > 420) points.splice(0, points.length - 420);
    if (s.pending) { const next = s.pending; s.pending = null; send(s, next); }
  }
  async function start() {
    if (session) return;
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) { status('Abra esta página por HTTPS ou localhost para usar o microfone.', true); return; }
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext || !window.AudioWorkletNode || !window.Worker) { status('Este navegador não oferece os recursos de áudio necessários. Use uma versão atual do Chrome, Edge, Firefox ou Safari.', true); return; }
    const s = { busy: false, pending: null, lastResult: performance.now() };
    session = s; controls(true); clearPitch('Aguardando o microfone'); status('Autorize o acesso ao microfone no navegador.');
    try {
      s.context = new AudioContext({ latencyHint: 'interactive' });
      // Resume directly from the button gesture; permission may take longer.
      const resumed = s.context.resume().catch(error => { s.resumeError = error; });
      const deviceId = $('audioInput').value;
      s.stream = await navigator.mediaDevices.getUserMedia({ audio: { ...(deviceId ? { deviceId: { exact: deviceId } } : {}), channelCount: { ideal: 2 }, echoCancellation: false, noiseSuppression: false, autoGainControl: false }, video: false });
      if (session !== s) { s.stream.getTracks().forEach(track => track.stop()); return; }
      await resumed;
      if (session !== s) return;
      if (s.resumeError) throw s.resumeError;
      if (!s.context.audioWorklet) throw new Error('AudioWorklet indisponível. Abra por HTTPS em um navegador atualizado.');
      const track = s.stream.getAudioTracks()[0];
      if (!track || track.readyState === 'ended') throw new Error('A entrada foi desconectada. Conecte o microfone e tente novamente.');
      s.label = track.label || 'Microfone autorizado'; channels(track.getSettings().channelCount);
      track.addEventListener('ended', () => { if (session === s) stop('O microfone foi desconectado. Atualize os dispositivos e inicie novamente.', true); });
      track.addEventListener('mute', () => { if (session === s) { clearPitch('Entrada temporariamente sem sinal'); status('A entrada foi silenciada pelo sistema. Verifique o microfone.', true); } });
      track.addEventListener('unmute', () => { if (session === s) status('Ouvindo. Cante uma nota por vez.'); });
      await s.context.audioWorklet.addModule('capture-worklet.js');
      if (session !== s) return;
      s.worker = new Worker('pitch-worker.js');
      s.worker.onmessage = ({ data }) => receive(s, data);
      s.worker.onerror = event => { event.preventDefault(); if (session === s) stop('Não foi possível executar a análise de altura. Confira se todos os arquivos da pasta foram publicados.', true); };
      s.node = new AudioWorkletNode(s.context, 'vocal-capture', { channelCountMode: 'max', channelInterpretation: 'discrete', numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
      s.node.port.postMessage({ channel: $('inputChannel').value });
      s.node.port.onmessage = ({ data }) => {
        if (session !== s) return;
        // At most one frame in flight and one latest frame waiting: no growing queue.
        if (s.busy) s.pending = data; else send(s, data);
      };
      s.node.onprocessorerror = () => { if (session === s) stop('A captura de áudio falhou. Inicie novamente.', true); };
      s.source = s.context.createMediaStreamSource(s.stream); s.mute = s.context.createGain(); s.mute.gain.value = 0;
      s.source.connect(s.node); s.node.connect(s.mute); s.mute.connect(s.context.destination);
      points = []; frozenTime = 0; s.lastResult = performance.now();
      $('captureBadge').textContent = '● Ouvindo ao vivo'; status('Ouvindo. Cante uma nota por vez.');
      $('activeDevice').textContent = `${s.label} · aguardando sinal`;
      s.context.onstatechange = () => { if (session === s && s.context.state !== 'running') stop('O áudio foi interrompido pelo navegador ou pelo sistema. Inicie novamente.', true); };
      s.watchdog = setInterval(() => {
        if (session === s && performance.now() - s.lastResult > 3000) stop('A entrada deixou de fornecer dados. Confira o dispositivo e inicie novamente.', true);
      }, 500);
      devices();
    } catch (error) { if (session === s) stop(errorText(error), true); }
  }
  function draw() {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height || !ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) { canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, width, height);
    const end = session?.context?.currentTime || frozenTime, start = end - 12;
    points = points.filter(p => p.time >= start);
    const voiced = points.filter(p => p.midi !== null), latest = voiced.at(-1)?.midi ?? 60;
    let low = Math.floor(latest) - 3, high = low + 7;
    if (voiced.length) { low = Math.min(low, Math.floor(Math.min(...voiced.map(p => p.midi))) - 1); high = Math.max(high, Math.ceil(Math.max(...voiced.map(p => p.midi))) + 1); }
    const left = 53, right = width - 14, top = 13, bottom = height - 27;
    const x = t => left + (t - start) / 12 * (right - left), y = m => bottom - (m - low) / (high - low) * (bottom - top);
    ctx.font = '11px system-ui'; ctx.lineWidth = 1;
    for (let midi = low; midi <= high; midi++) {
      if (high - low > 18 && midi % 2) continue;
      ctx.fillStyle = '#f0f6f0'; ctx.fillRect(left, y(midi + .1), right - left, Math.max(1, y(midi - .1) - y(midi + .1)));
      ctx.strokeStyle = '#e5ebe5'; ctx.beginPath(); ctx.moveTo(left, y(midi)); ctx.lineTo(right, y(midi)); ctx.stroke();
      ctx.fillStyle = '#566b70'; ctx.textAlign = 'right'; ctx.fillText(VocalPitch.noteName(midi), left - 9, y(midi) + 4);
    }
    for (let seconds = 0; seconds <= 12; seconds += 3) {
      const xx = x(end - seconds); ctx.strokeStyle = '#eef1ed'; ctx.beginPath(); ctx.moveTo(xx, top); ctx.lineTo(xx, bottom); ctx.stroke();
      ctx.fillStyle = '#566b70'; ctx.textAlign = seconds === 0 ? 'right' : 'center'; ctx.fillText(seconds === 0 ? 'agora' : `−${seconds}s`, xx, height - 6);
    }
    ctx.save(); ctx.beginPath(); ctx.rect(left, top, right - left, bottom - top); ctx.clip();
    let previous = null;
    for (const p of points) {
      if (p.midi === null) { previous = null; continue; }
      ctx.strokeStyle = ctx.fillStyle = VocalPitch.color(p.cents); ctx.lineWidth = 2.5;
      if (previous && p.time - previous.time < .18 && Math.abs(p.midi - previous.midi) < 1.5) { ctx.beginPath(); ctx.moveTo(x(previous.time), y(previous.midi)); ctx.lineTo(x(p.time), y(p.midi)); ctx.stroke(); }
      ctx.beginPath(); ctx.arc(x(p.time), y(p.midi), 2, 0, Math.PI * 2); ctx.fill(); previous = p;
    }
    ctx.restore();
    if (!voiced.length) { ctx.fillStyle = '#566b70'; ctx.textAlign = 'center'; ctx.fillText('Suas notas aparecerão aqui', (left + right) / 2, (top + bottom) / 2); }
  }
  function animate(now) { if (now - lastDraw >= 50) { draw(); lastDraw = now; } requestAnimationFrame(animate); }
  $('start').addEventListener('click', start); $('stop').addEventListener('click', () => stop());
  $('refreshInputs').addEventListener('click', devices);
  $('inputChannel').addEventListener('change', () => { if (session?.node) { session.node.port.postMessage({ channel: $('inputChannel').value }); session.pending = null; clearPitch(); } });
  $('inputGain').addEventListener('input', () => { const value = Number($('inputGain').value); $('gainValue').textContent = `${value > 0 ? '+' : ''}${value} dB`; });
  $('threshold').addEventListener('input', () => { $('thresholdValue').textContent = `${$('threshold').value} dBFS`; });
  navigator.mediaDevices?.addEventListener?.('devicechange', devices);
  document.addEventListener('visibilitychange', () => { if (document.hidden && session) stop('Microfone desligado ao sair da página. Inicie novamente para continuar.'); });
  window.addEventListener('pagehide', () => stop()); window.addEventListener('resize', draw);
  devices(); draw(); requestAnimationFrame(animate);
})();
