(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  let session = null, worker = null, url = null, busy = false, locked = [];
  const status = text => { $('recordStatus').textContent = text; };
  let deviceListRequest = 0;
  const thresholdDb = () => Number($('inputThreshold').value);
  const inputGain = () => 10 ** (Number($('inputGain').value) / 20);
  function signalStatus(text, level = '') {
    if ($('inputSignalStatus').textContent !== text) $('inputSignalStatus').textContent = text;
    $('inputSignalStatus').dataset.level = level;
  }
  async function devices() {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    const request = ++deviceListRequest;
    try {
      const list = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput');
      if (request !== deviceListRequest) return;
      const select = $('audioInput'), selected = select.value;
      select.replaceChildren();
      const option = document.createElement('option'); option.value = ''; option.textContent = 'Padrão do sistema'; select.append(option);
      list.filter(d => d.deviceId && d.deviceId !== 'default').forEach((d, i) => {
        const option = document.createElement('option'); option.value = d.deviceId; option.textContent = d.label || `Entrada ${i + 1} · nome disponível após autorização`; select.append(option);
      });
      const found = list.some(d => d.deviceId === selected);
      select.value = found ? selected : '';
      if (selected && !found) $('inputDeviceStatus').textContent = 'A entrada escolhida não está mais disponível. Confira a seleção antes de gravar.';
      else if (!session) $('inputDeviceStatus').textContent = list.some(d => d.label) ? `${list.length} entrada(s) disponível(is). Escolha uma e clique em Testar microfone.` : 'Clique em Testar microfone e autorize o acesso para revelar os dispositivos.';
    } catch { $('inputDeviceStatus').textContent = 'Não foi possível listar as entradas. Confira a permissão do microfone no navegador.'; }
  }
  function updateGain() {
    const db = Number($('inputGain').value);
    $('inputGainOut').textContent = `${db > 0 ? '+' : ''}${db} dB · ${inputGain().toFixed(1)}×`;
  }
  function updateThreshold() { $('inputThresholdOut').textContent = `${thresholdDb()} dBFS`; }
  function inspect(chunk, s) {
    let sum = 0, peak = 0;
    for (const v of chunk) { sum += v * v; peak = Math.max(peak, Math.abs(v)); }
    const rms = Math.sqrt(sum / Math.max(1, chunk.length));
    const db = Math.max(-90, 20 * Math.log10(Math.max(1e-9, rms)));
    $('micLevel').value = db; $('micLevelOut').textContent = `${db.toFixed(0)} dBFS`;
    const voiced = LabEvaluation.frames(chunk, s.context.sampleRate, { thresholdDb: thresholdDb() }).find(f => f.midi != null);
    if (voiced) {
      const midi = Math.round(voiced.midi), names = ['Dó', 'Dó♯', 'Ré', 'Ré♯', 'Mi', 'Fá', 'Fá♯', 'Sol', 'Sol♯', 'Lá', 'Lá♯', 'Si'];
      $('inputPitch').textContent = `Altura percebida: ${names[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1} · ${Math.round(440 * 2 ** ((voiced.midi - 69) / 12))} Hz`;
      s.lastPitchAt = s.count;
    } else if (s.count - (s.lastPitchAt ?? -s.context.sampleRate) > s.context.sampleRate * .5) $('inputPitch').textContent = 'Altura percebida: —';
    const text = peak >= .98 ? 'Sinal saturado: reduza o ganho do app ou da interface.' : db < thresholdDb() ? 'Sinal abaixo do limiar: cante mais perto, aumente o ganho ou reduza o limiar.' : voiced ? 'Sinal recebido · altura reconhecida.' : db < -35 ? 'Sinal baixo: aumente o ganho se a altura não aparecer.' : 'Som recebido · sustente uma nota sem acompanhamento para reconhecer a altura.';
    const level = peak >= .98 || db < thresholdDb() ? 'warning' : voiced ? 'good' : '';
    // Avoid announcing every short frame through the live region.
    if (text === s.signalText) s.signalRepeats = (s.signalRepeats || 0) + 1;
    else { s.signalText = text; s.signalRepeats = 1; }
    if (s.signalRepeats >= 3) signalStatus(text, level);
  }
  function lock(value) {
    if (value) {
      locked = [...document.querySelectorAll('#solfejo, #track, #tempo, #play, #stop, #playbackMode, #timbre, #harmonyTimbre, #harmonyVolume, #practiceOctave, #audioInput, #inputChannel, #refreshInputs')].map(el => [el, el.disabled]);
      locked.forEach(([el]) => { el.disabled = true; });
    } else { locked.forEach(([el, disabled]) => { el.disabled = disabled; }); locked = []; }
    $('recordStart').disabled = value;
  }
  function clean(s) {
    clearInterval(s.timer); clearTimeout(s.flushTimer);
    s.stream?.getTracks().forEach(track => track.stop());
    s.source?.disconnect(); s.node?.disconnect(); s.mute?.disconnect();
    s.context?.close().catch(() => {});
    $('micLevel').value = -90; $('micLevelOut').textContent = 'Entrada desligada';
    $('inputPitch').textContent = 'Altura percebida: —';
  }
  function release() {
    busy = false; lock(false); $('recordStop').disabled = true; $('recordCancel').disabled = true;
    $('testInput').disabled = false; $('testInput').textContent = 'Testar microfone / liberar dispositivos';
  }
  function discard() {
    if (session) { clean(session); session = null; }
    worker?.terminate(); worker = null;
    clearPlayback(); $('practiceResult').hidden = true;
    release(); status('Gravação descartada. Pronto para tentar novamente.');
  }
  function clearPlayback() {
    $('recordPlayback').pause(); $('recordPlayback').removeAttribute('src'); $('recordPlayback').hidden = true;
    if (url) URL.revokeObjectURL(url); url = null;
  }
  function wav(samples, rate) {
    const buffer = new ArrayBuffer(44 + samples.length * 2), view = new DataView(buffer);
    const write = (at, text) => [...text].forEach((v, i) => view.setUint8(at + i, v.charCodeAt(0)));
    write(0, 'RIFF'); view.setUint32(4, buffer.byteLength - 8, true); write(8, 'WAVE'); write(12, 'fmt ');
    view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
    view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
    write(36, 'data'); view.setUint32(40, samples.length * 2, true);
    samples.forEach((v, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 32767, true));
    return new Blob([buffer], { type: 'audio/wav' });
  }
  function paragraph(parent, text) { const p = document.createElement('p'); p.textContent = text; parent.append(p); }
  function show(data, snapshot) {
    const root = $('practiceResult'); root.replaceChildren(); root.hidden = false;
    const r = data.report, percent = n => `${Math.round(n * 100)}%`;
    const heading = document.createElement('h3'); heading.textContent = `${snapshot.title} · ${snapshot.tempo} BPM`; root.append(heading);
    const signal = data.signal;
    if (signal) paragraph(root, `Diagnóstico da captura: ${data.detected} som(ns) com altura detectada; nível máximo médio ${signal.peakRms > 0 ? (20 * Math.log10(signal.peakRms)).toFixed(0) : '−∞'} dBFS. Limiar utilizado: ${snapshot.thresholdDb} dBFS.`);
    if (data.clipped > .02) paragraph(root, 'O sinal pode estar saturado. Reduza o ganho e tente novamente.');
    if (!r.matched) {
      paragraph(root, signal?.peakRms < 10 ** (snapshot.thresholdDb / 20)
        ? 'O áudio ficou abaixo do limiar de detecção. Teste outro dispositivo ou canal, aumente o ganho e confirme se o medidor reage ao seu canto antes de gravar.'
        : data.detected > 0 ? 'Foram detectadas alturas, mas não houve correspondência suficiente com a partitura. Confira o solfejo, o registro e o andamento escolhidos.'
        : 'Houve sinal de áudio, mas não foi possível reconhecer notas estáveis. Ouça a gravação, confira o dispositivo e sustente uma nota durante o teste de microfone.');
      return;
    }
    paragraph(root, `Notas relacionadas à partitura: ${r.matched} de ${r.rows.length}. Sem correspondência: ${r.missing} esperadas e ${r.extra} detectadas.`);
    if (r.coverage < .5) paragraph(root, 'Poucas notas puderam ser relacionadas. O sinal ou a execução não permitem uma conclusão geral; os números abaixo descrevem apenas as notas relacionadas.');
    paragraph(root, `Afinação: ${percent(r.pitch)} das notas relacionadas ficaram a até 50 cents da altura esperada. Ritmo: ${percent(r.rhythm)} ficaram dentro da tolerância de entrada e duração.`);
    paragraph(root, 'Tolerâncias experimentais: duração ±25% (mínimo 120 ms); entrada ±25% da duração (mínimo 150 ms). O início é alinhado ao primeiro som; pausas entre notas contam. Não há nota geral de desempenho.');
    const matches = r.rows.filter(row => !row.missing);
    const cents = matches.reduce((sum, row) => sum + row.cents, 0) / matches.length;
    if (r.pitch < .7) paragraph(root, Math.abs(cents) > 40 ? `As alturas tenderam a ficar ${cents > 0 ? 'acima' : 'abaixo'} da referência. Ouça a melodia e confira o registro escolhido.` : 'As alturas variaram em relação à referência. Pratique pequenos trechos ouvindo cada nota.');
    if (r.rhythm < .7) paragraph(root, 'Repita mais devagar, sustentando cada figura e respeitando as pausas. A duração detectada é a duração sonora; articulação e reverberação podem alterar a medida.');
    const wrap = document.createElement('div'); wrap.className = 'tablewrap';
    const table = document.createElement('table'), caption = document.createElement('caption'); caption.textContent = 'Comparação por nota · valores aproximados'; table.append(caption);
    const head = document.createElement('thead'), hr = document.createElement('tr');
    for (const title of ['Compasso / nota', 'Afinação', 'Duração ouvida / esperada', 'Entrada']) { const th = document.createElement('th'); th.scope = 'col'; th.textContent = title; hr.append(th); } head.append(hr); table.append(head);
    const body = document.createElement('tbody');
    for (const row of r.rows) {
      const tr = document.createElement('tr'), e = row.expected;
      const values = [`${e.measure} · ${e.label}`, row.missing ? 'Não relacionada' : `${Math.round(row.cents)} cents`, row.missing ? '—' : `${row.actual.duration.toFixed(2)} s / ${e.duration.toFixed(2)} s`, row.missing ? '—' : `${row.onset >= 0 ? '+' : ''}${row.onset.toFixed(2)} s`];
      for (const value of values) { const td = document.createElement('td'); td.textContent = value; tr.append(td); } body.append(tr);
    }
    table.append(body); wrap.append(table); root.append(wrap);
  }
  function analyze(s) {
    if (session !== s) return;
    const samples = new Float32Array(s.count); let offset = 0;
    for (const chunk of s.chunks) { samples.set(chunk, offset); offset += chunk.length; }
    s.snapshot.thresholdDb = thresholdDb();
    const rate = s.context.sampleRate; clean(s); session = null;
    $('recordStop').disabled = true; status('Analisando afinação e duração…');
    url = URL.createObjectURL(wav(samples, rate)); $('recordPlayback').src = url; $('recordPlayback').hidden = false;
    try {
      worker = new Worker('avaliacao-worker.js');
      const fail = message => { worker?.terminate(); worker = null; release(); status(message); };
      worker.onerror = () => fail('Não foi possível concluir a análise. Recarregue a página e tente novamente.');
      worker.onmessage = ({ data }) => {
        if (data.error) return fail(`Não foi possível analisar: ${data.error}`);
        show(data, s.snapshot); worker.terminate(); worker = null; release(); status('Avaliação concluída. Ouça sua gravação e confira os detalhes abaixo.');
      };
      worker.postMessage({ samples, sampleRate: rate, expected: s.expected, thresholdDb: s.snapshot.thresholdDb }, [samples.buffer]);
    } catch (error) { release(); status(`Não foi possível iniciar a análise: ${error.message}`); }
  }
  function stop() {
    const s = session; if (!s?.node || s.stopping) return;
    s.stopping = true; clearInterval(s.timer); $('recordStop').disabled = true;
    status('Finalizando gravação…'); s.node.port.postMessage('flush');
    s.flushTimer = setTimeout(() => { if (session === s) { discard(); status('A captura foi interrompida. Grave novamente mantendo a página visível.'); } }, 3000);
  }
  async function start(testing = false) {
    if (busy) return;
    const s = { chunks: [], count: 0, testing }; busy = true;
    try {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) throw new Error('Abra por HTTPS ou localhost para usar o microfone.');
      if (!window.AudioWorkletNode) throw new Error('Este navegador não oferece a captura necessária. Tente uma versão atual do Chrome, Edge, Firefox ou Safari.');
      if (!testing) {
        s.snapshot = window.LabPractice.snapshot();
        s.expected = LabEvaluation.expected(s.snapshot.events, s.snapshot.tempo, Number($('practiceOctave').value));
        clearPlayback(); $('practiceResult').hidden = true;
      } else $('recordPlayback').pause();
      window.LabPractice.stop(); lock(true);
      $('testInput').disabled = !testing; $('testInput').textContent = testing ? 'Encerrar teste do microfone' : 'Teste indisponível durante gravação';
      session = s; $('recordCancel').disabled = false; status('Autorize o microfone no navegador…');
      s.context = new (window.AudioContext || window.webkitAudioContext)();
      await s.context.resume();
      const deviceId = $('audioInput').value;
      s.stream = await navigator.mediaDevices.getUserMedia({ audio: { ...(deviceId ? { deviceId: { exact: deviceId } } : {}), channelCount: { ideal: 2 }, echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      if (session !== s) { clean(s); return; }
      const track = s.stream.getAudioTracks?.()[0] || s.stream.getTracks()[0];
      const settings = track.getSettings?.() || {};
      $('inputDeviceStatus').textContent = `Entrada ativa: ${track.label || 'microfone autorizado'}${settings.channelCount ? ` · ${settings.channelCount} canal(is)` : ''}.`;
      await devices();
      if (session !== s) { clean(s); return; }
      await s.context.audioWorklet.addModule('captura-worklet.js');
      if (session !== s) { clean(s); return; }
      s.source = s.context.createMediaStreamSource(s.stream); s.node = new AudioWorkletNode(s.context, 'lab-capture', { channelCountMode: 'max', channelInterpretation: 'discrete' });
      s.node.port.postMessage({ channel: $('inputChannel').value });
      s.node.onprocessorerror = () => { if (session === s) { discard(); status('A captura de áudio falhou. Encerre outros aplicativos de áudio e teste a entrada novamente.'); } };
      s.mute = s.context.createGain(); s.mute.gain.value = 0;
      s.node.port.onmessage = ({ data }) => {
        if (session !== s) return;
        if (data.done) { if (!s.testing) analyze(s); return; }
        if (data.chunk) {
          const remaining = Math.max(0, Math.floor(s.context.sampleRate * 180) - s.count);
          const chunk = data.chunk.subarray(0, remaining), gain = inputGain();
          for (let i = 0; i < chunk.length; i++) chunk[i] *= gain;
          if (!s.testing) s.chunks.push(chunk);
          s.count += chunk.length; inspect(chunk, s);
          if (s.count >= s.context.sampleRate * 180) {
            if (s.testing) endTest(); else stop();
          }
        }
      };
      s.stream.getTracks().forEach(track => track.addEventListener('ended', () => { if (session === s && !s.stopping) { discard(); status('O microfone foi desconectado. Conecte novamente e repita a gravação.'); } }));
      s.source.connect(s.node); s.node.connect(s.mute); s.mute.connect(s.context.destination);
      if (s.context.state === 'suspended') await s.context.resume();
      if (session !== s) { clean(s); return; }
      $('recordStop').disabled = testing;
      signalStatus('Microfone aberto. Cante uma nota sustentada para conferir o sinal.');
      status(testing ? 'Teste de entrada · ajuste ganho e limiar. O teste não guarda áudio.' : 'Gravando · cante ou toque quando quiser. Encerre após a última nota.');
      s.timer = setInterval(() => {
        if (s.context.state === 'suspended' || s.context.state === 'interrupted') signalStatus('A captura está suspensa pelo navegador. Encerre e inicie o teste novamente.', 'warning');
        else if (!s.count) signalStatus('Nenhum áudio chegou da entrada. Confira o dispositivo, a conexão e as permissões.', 'warning');
        status(testing ? `Testando entrada · ${Math.floor(s.count / s.context.sampleRate)} s. Ajuste ganho e limiar; encerre o teste para gravar.` : `Gravando · ${Math.floor(s.count / s.context.sampleRate)} s de 180 s. Encerre após a última nota.`);
      }, 1000);
    } catch (error) {
      clean(s);
      if (session === s || !session) { session = null; release(); status(error.name === 'NotAllowedError' ? 'Microfone não autorizado. Permita o acesso nas configurações do navegador e tente novamente.' : error.name === 'OverconstrainedError' ? 'A entrada selecionada não está disponível. Atualize os dispositivos e escolha outro microfone.' : error.name === 'NotFoundError' ? 'Nenhum microfone foi encontrado. Conecte um microfone e tente novamente.' : error.name === 'NotReadableError' ? 'Não foi possível abrir a entrada. Confira a conexão e se outro aplicativo está usando o dispositivo.' : error.message); }
    }
  }
  function endTest() {
    if (!session?.testing) return;
    clean(session); session = null; release(); signalStatus('Teste encerrado. Confira a entrada escolhida e clique em Gravar e avaliar.');
    status('Pronto para gravar com a entrada e os ajustes escolhidos.');
  }
  $('recordStart').addEventListener('click', () => start()); $('recordStop').addEventListener('click', stop); $('recordCancel').addEventListener('click', discard);
  $('testInput').addEventListener('click', () => session?.testing ? endTest() : start(true));
  $('refreshInputs').addEventListener('click', devices);
  $('inputGain').addEventListener('input', updateGain); $('inputThreshold').addEventListener('input', updateThreshold);
  $('audioInput').addEventListener('change', () => { $('inputDeviceStatus').textContent = 'Entrada alterada. Clique em Testar microfone para conferir o sinal antes de gravar.'; });
  navigator.mediaDevices?.addEventListener?.('devicechange', devices);
  updateGain(); updateThreshold(); devices();
  document.addEventListener('visibilitychange', () => { if (document.hidden && session) { discard(); status('Gravação descartada porque a página ficou em segundo plano. Mantenha-a visível ao gravar.'); } });
  window.addEventListener('pagehide', () => { if (session || worker) discard(); clearPlayback(); });
})();
